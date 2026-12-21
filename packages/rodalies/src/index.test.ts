// @vitest-environment node
// El servidor MCP de Rodalies sin red: un horario sintético de tres estaciones (lunes 7 y martes 8 de diciembre de
// 2026) y un directo falso. La lógica de las herramientas se prueba en @rodalies-radar/core; aquí, lo que añade este
// paquete: registrar las herramientas, cargar el horario una vez y qué se responde cuando falla una fuente.
import {
  FeedUnavailableError,
  createTimetableBuilder,
  type Alert,
  type Snapshot,
  type Timetable,
} from '@rodalies-radar/core';
import { describe, expect, it, vi } from 'vitest';
import type { Cargadores } from './datos';
import { createRodaliesMcp } from './index';

function horarioSintetico(): Timetable {
  const b = createTimetableBuilder();
  b.routes('route_id\n51T0007R2S\n');
  b.calendar('service_id,start_date,end_date\n5140L,20261207,20261207\n5141M,20261208,20261208');
  b.stops(
    'stop_id,stop_name,stop_lat,stop_lon\n71705,Castelldefels,0,0\n71706,Gavà,0,0\n71801,Barcelona-Sants,0,0\n',
  );
  b.trips(
    'route_id,service_id,trip_id\n51T0007R2S,5140L,5140L28015R2S\n51T0007R2S,5141M,5141M28015R2S',
  );
  b.stopTimeLine('trip_id,arrival_time,departure_time,stop_id,stop_sequence');
  for (const servicio of ['5140L', '5141M']) {
    b.stopTimeLine(`${servicio}28015R2S,07:32:00,07:32:00,71705,1`);
    b.stopTimeLine(`${servicio}28015R2S,07:42:00,07:42:00,71706,2`);
    b.stopTimeLine(`${servicio}28015R2S,07:55:00,07:55:00,71801,3`);
  }
  return b.build();
}

const AHORA = new Date('2026-12-07T07:25:00+01:00');
const segundos = (fecha: Date) => fecha.getTime() / 1000;

const aviso = (texto: string): Alert => ({
  id: 'INC',
  version: 'v',
  text: texto,
  lines: ['R2S'],
  routeIds: [],
  stopIds: [],
  taggedAllLines: false,
  start: segundos(AHORA) - 600,
  end: null,
});

/** Un directo con el tren 28015 retrasado 8 minutos y un incidente en Gavà. */
function directoSintetico(fecha: Date): Snapshot {
  return {
    feedTimestamp: segundos(fecha) - 20,
    alertsTimestamp: segundos(fecha) - 20,
    alerts: new Map([['INC', aviso('Retrasos por una avería en Gavà.')]]),
    trains: new Map([
      [
        '5140L28015R2S',
        {
          tripId: '5140L28015R2S',
          trainNumber: '28015',
          line: 'R2S',
          delaySec: 8 * 60,
          cancelled: false,
          nextStopId: '71705',
          nextStopTime: null,
        },
      ],
    ]),
  };
}

function montar(over: Partial<Cargadores> = {}) {
  const reloj = { ahora: AHORA };
  const cargadores: Cargadores = {
    horario: vi.fn(async () => horarioSintetico()),
    directo: vi.fn(async () => directoSintetico(reloj.ahora)),
    ahora: () => reloj.ahora,
    ...over,
  };
  const mcp = createRodaliesMcp(cargadores);
  const rpc = async (method: string, params?: Record<string, unknown>) => {
    const response = await mcp.fetch(
      new Request('http://localhost/mcp/rodalies', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
          'mcp-protocol-version': '2025-06-18',
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
      }),
    );
    const data = (await response.text()).match(/^data: (.*)$/m)?.[1];
    return JSON.parse(data ?? 'null').result;
  };
  /** La herramienta llamada: si falló y su JSON. */
  const llamar = async (name: string, args: Record<string, unknown>) => {
    const result = await rpc('tools/call', { name, arguments: args });
    return { isError: result.isError === true, json: JSON.parse(result.content[0].text) };
  };
  return { cargadores, reloj, rpc, llamar };
}

const salidas = { from: 'Castelldefels', to: 'Sants' };

describe('servidor MCP de Rodalies', () => {
  it('lists the five read-only tools with core’s JSON Schemas', async () => {
    const { rpc } = montar();
    const { tools } = await rpc('tools/list');
    expect(tools.map((t: { name: string }) => t.name)).toEqual([
      'find_station',
      'departures',
      'plan_journey',
      'line_status',
      'line_alerts',
    ]);
    const departures = tools.find((t: { name: string }) => t.name === 'departures');
    expect(departures.title).toBe('Salidas de una estación');
    // Descripciones y ayuda de parámetros en castellano, como en el resto de servidores.
    expect(departures.description).toMatch(/^Salidas de una estación en un día de servicio/);
    expect(departures.inputSchema.properties.from.description).toMatch(/^Estación de origen/);
    expect(departures.annotations.readOnlyHint).toBe(true);
    expect(departures.inputSchema.required).toEqual(['from']);
    expect(departures.inputSchema.properties.pick.enum).toEqual(['next', 'first', 'last', 'all']);
  });

  it('answers departures with the live delay, and loads the timetable only once', async () => {
    const { cargadores, llamar } = montar();
    const { isError, json } = await llamar('departures', salidas);
    expect(isError).toBe(false);
    expect(json.trains[0]).toMatchObject({ line: 'R2S', train: '28015', live: '+8 min' });
    expect(json.feed).toMatchObject({ live_data: 'ok' });
    await llamar('departures', salidas);
    expect(cargadores.horario).toHaveBeenCalledTimes(1);
  });

  it('shares one timetable load between concurrent calls, and one feed request per 30 s', async () => {
    const { cargadores, reloj, llamar } = montar();
    await Promise.all([
      llamar('line_status', { line: 'R2S' }),
      llamar('line_alerts', { line: 'R2S' }),
      llamar('departures', salidas),
    ]);
    expect(cargadores.horario).toHaveBeenCalledTimes(1);
    expect(cargadores.directo).toHaveBeenCalledTimes(1);
    reloj.ahora = new Date(AHORA.getTime() + 31_000);
    await llamar('line_status', { line: 'R2S' });
    expect(cargadores.directo).toHaveBeenCalledTimes(2);
  });

  it('find_station needs no real-time data', async () => {
    const { cargadores, llamar } = montar();
    const { json } = await llamar('find_station', { query: 'sants' });
    expect(json.stations[0]).toMatchObject({ name: 'Barcelona-Sants', lines: ['R2S'] });
    expect(cargadores.directo).not.toHaveBeenCalled();
  });

  it('line_alerts splits live incidents from the rest and filters by section', async () => {
    const { llamar } = montar();
    const { json } = await llamar('line_alerts', { from: 'Castelldefels', to: 'Gavà' });
    expect(json.live.map((a: { text: string }) => a.text)).toEqual([
      'Retrasos por una avería en Gavà.',
    ]);
    expect(json.planned_total).toBe(0);
  });

  it('with the feed down says so and since when, and does not ask Renfe again for 30 s', async () => {
    const directo = vi.fn(async () => {
      throw new FeedUnavailableError('alerts', 'HTTP 503');
    });
    const { llamar, reloj } = montar({ directo });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const first = await llamar('line_alerts', { line: 'R2S' });
    expect(first.isError).toBe(false);
    expect(first.json.feed).toEqual(
      expect.objectContaining({ live_data: 'unavailable', since: '07:25' }),
    );
    expect(first.json).not.toHaveProperty('live');
    reloj.ahora = new Date(AHORA.getTime() + 10_000);
    const salida = await llamar('departures', salidas);
    expect(salida.json.feed).toMatchObject({ live_data: 'unavailable', since: '07:25' });
    expect(salida.json.alerts).toMatch(/^unknown/);
    expect(directo).toHaveBeenCalledTimes(1);
  });

  it('if Renfe blocks or rate-limits, waits 10 minutes before asking again', async () => {
    const directo = vi.fn(async () => {
      throw new FeedUnavailableError('alerts', 'HTTP 429');
    });
    const { llamar, reloj } = montar({ directo });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await llamar('line_status', { line: 'R2S' });
    reloj.ahora = new Date(AHORA.getTime() + 5 * 60_000);
    const { json } = await llamar('line_status', { line: 'R2S' });
    expect(json.feed).toMatchObject({ live_data: 'unavailable', since: '07:25' });
    expect(directo).toHaveBeenCalledTimes(1);
    reloj.ahora = new Date(AHORA.getTime() + 11 * 60_000);
    await llamar('line_status', { line: 'R2S' });
    expect(directo).toHaveBeenCalledTimes(2);
  });

  it('every answer ends with the source and its licence, as the other servers do', async () => {
    const { rpc } = montar();
    const result = await rpc('tools/call', { name: 'find_station', arguments: { query: 'sants' } });
    expect(result.content).toHaveLength(2);
    expect(result.content[1].text).toMatch(/^Fuente: Renfe.*CC BY 4\.0/);
  });

  it('a feed that stopped updating is unavailable since its last update, not current', async () => {
    const viejo = new Date(AHORA.getTime() - 10 * 60_000);
    const { llamar } = montar({ directo: async () => directoSintetico(viejo) });
    const { json } = await llamar('line_status', { line: 'R2S' });
    expect(json.feed).toMatchObject({ live_data: 'unavailable', since: '07:14' });
    expect(json).not.toHaveProperty('alerts');
  });

  it('a cached feed that grows older than 3 minutes is no longer served as current', async () => {
    const leido = new Date(AHORA.getTime() - 150_000); // 170 s de antigüedad al leerlo
    const { llamar, reloj, cargadores } = montar({
      directo: vi.fn(async () => directoSintetico(leido)),
    });
    expect((await llamar('line_status', { line: 'R2S' })).json.feed).toMatchObject({
      live_data: 'ok',
    });
    reloj.ahora = new Date(AHORA.getTime() + 20_000); // aún en caché, pero ya con 190 s
    const { json } = await llamar('line_status', { line: 'R2S' });
    expect(json.feed).toMatchObject({ live_data: 'unavailable', since: '07:22' });
    expect(cargadores.directo).toHaveBeenCalledTimes(1);
  });

  it('an alerts feed without its timestamp is unavailable, never read as no incidents', async () => {
    const { llamar } = montar({
      directo: async () => ({ ...directoSintetico(AHORA), alertsTimestamp: null }),
    });
    const { json } = await llamar('line_alerts', { line: 'R2S' });
    expect(json.feed).toMatchObject({ live_data: 'unavailable', since: '07:25' });
    expect(json).not.toHaveProperty('live');
  });

  it('plan_journey answers with the timetable, and says so for a day it does not cover', async () => {
    const { llamar } = montar();
    const hoy = await llamar('plan_journey', { from: 'Castelldefels', to: 'Sants', time: '07:30' });
    expect(hoy.isError).toBe(false);
    expect(JSON.stringify(hoy.json)).toContain('28015');
    const fuera = await llamar('plan_journey', {
      from: 'Castelldefels',
      to: 'Sants',
      date: '2027-01-15',
    });
    expect(fuera.isError).toBe(true);
    expect(fuera.json.error).toMatch(/^timetable not loaded for 2027-01-15/);
  });

  it('turns bad input into an error result, not an empty answer', async () => {
    const { llamar } = montar();
    const { isError, json } = await llamar('line_alerts', { from: 'Gavà' });
    expect(isError).toBe(true);
    expect(json.error).toContain('from and to go together');
    expect((await llamar('line_status', { line: 'R99' })).isError).toBe(true);
  });

  it('a first timetable load that fails is an explicit error, retried only after 5 minutes', async () => {
    const horario = vi
      .fn<Cargadores['horario']>()
      .mockRejectedValueOnce(new Error('HTTP 503 secret-host'))
      .mockImplementation(async () => horarioSintetico());
    const { llamar, reloj } = montar({ horario });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const failed = await llamar('find_station', { query: 'sants' });
    expect(failed.isError).toBe(true);
    expect(failed.json.type).toBe('timetable_unavailable');
    expect(JSON.stringify(failed.json)).not.toContain('secret-host');
    expect((await llamar('find_station', { query: 'sants' })).isError).toBe(true);
    expect(horario).toHaveBeenCalledTimes(1);
    reloj.ahora = new Date(AHORA.getTime() + 6 * 60_000);
    expect((await llamar('find_station', { query: 'sants' })).isError).toBe(false);
    expect(horario).toHaveBeenCalledTimes(2);
  });

  it('reloads the timetable after the next 05:15 and keeps the old copy if that fails', async () => {
    const horario = vi
      .fn<Cargadores['horario']>()
      .mockImplementationOnce(async () => horarioSintetico())
      .mockRejectedValueOnce(new Error('down'))
      .mockImplementation(async () => horarioSintetico());
    const { llamar, reloj } = montar({ horario });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await llamar('find_station', { query: 'sants' });
    reloj.ahora = new Date('2026-12-07T06:00:00+01:00'); // aún antes de las 05:15 del día siguiente
    await llamar('find_station', { query: 'sants' });
    expect(horario).toHaveBeenCalledTimes(1);
    reloj.ahora = new Date('2026-12-08T05:20:00+01:00');
    const kept = await llamar('find_station', { query: 'sants' });
    expect(kept.isError).toBe(false);
    // La copia de ayer se sirve diciendo que lo es, nunca como si fuera la de hoy.
    expect(kept.json.timetable_warning).toContain('downloaded on 2026-12-07');
    expect(horario).toHaveBeenCalledTimes(2);
    reloj.ahora = new Date('2026-12-08T05:23:00+01:00'); // dentro de la espera de reintento
    await llamar('find_station', { query: 'sants' });
    expect(horario).toHaveBeenCalledTimes(2);
    reloj.ahora = new Date('2026-12-08T05:30:00+01:00');
    const fresh = await llamar('find_station', { query: 'sants' });
    expect(horario).toHaveBeenCalledTimes(3);
    expect(fresh.json).not.toHaveProperty('timetable_warning');
  });

  it('renews at 05:15 Madrid time also across a clock change', async () => {
    const { cargadores, llamar, reloj } = montar();
    reloj.ahora = new Date('2027-03-27T10:00:00+01:00'); // sábado; el domingo 28 se adelanta la hora
    await llamar('find_station', { query: 'sants' });
    reloj.ahora = new Date('2027-03-28T05:10:00+02:00');
    await llamar('find_station', { query: 'sants' });
    expect(cargadores.horario).toHaveBeenCalledTimes(1);
    reloj.ahora = new Date('2027-03-28T05:20:00+02:00');
    await llamar('find_station', { query: 'sants' });
    expect(cargadores.horario).toHaveBeenCalledTimes(2);
  });

  it('waits 5 minutes from the failure, not from the start of a slow download', async () => {
    const reloj = { ahora: AHORA };
    const horario = vi
      .fn<Cargadores['horario']>()
      .mockImplementationOnce(async () => {
        reloj.ahora = new Date(AHORA.getTime() + 2 * 60_000); // la descarga caduca a los 2 min
        throw new Error('timeout');
      })
      .mockImplementation(async () => horarioSintetico());
    const { llamar } = montar({ horario, ahora: () => reloj.ahora });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect((await llamar('find_station', { query: 'sants' })).isError).toBe(true);
    reloj.ahora = new Date(AHORA.getTime() + 6 * 60_000); // 4 min después del fallo
    expect((await llamar('find_station', { query: 'sants' })).isError).toBe(true);
    expect(horario).toHaveBeenCalledTimes(1);
    reloj.ahora = new Date(AHORA.getTime() + 8 * 60_000);
    expect((await llamar('find_station', { query: 'sants' })).isError).toBe(false);
  });

  it('a timetable without Rodalies trains is unavailable, never an empty station list', async () => {
    const vacio = createTimetableBuilder().build();
    const { llamar } = montar({ horario: async () => vacio });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { isError, json } = await llamar('find_station', { query: 'sants' });
    expect(isError).toBe(true);
    expect(json.type).toBe('timetable_unavailable');
  });

  it('an unexpected error reports only its type, never its message', async () => {
    const directo = vi.fn(async () => {
      throw new TypeError('token=abc123 in https://internal.example');
    });
    const { llamar } = montar({ directo });
    const { isError, json } = await llamar('line_status', { line: 'R2S' });
    expect(isError).toBe(true);
    expect(json).toEqual({
      type: 'internal',
      message: 'unexpected internal error: TypeError',
    });
  });
});
