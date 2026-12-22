// @vitest-environment node
// Forma del GTFS del bus urbano: capturas mínimas en memoria armadas con el mismo
// contrato que el ZIP recortado de testdata/, todas a través de las herramientas MCP.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAlicanteMcp } from './index';
import type { ParadaBus } from './index';
import {
  MENSAJE_CAMBIADO_GTFS,
  activarTokenPrueba,
  crearZip,
  cuerpoLlegadasBus,
  cuerpoParadasBus,
  cuerpoRutaBus,
  errorDe,
  llamar,
  restaurarEntorno,
  servidorBus,
} from './ciudad-fixtures';

const CABECERAS = {
  routes: 'route_id,route_short_name,route_long_name,route_type',
  stops: 'stop_id,stop_name,stop_lat,stop_lon,zone_id',
  trips: 'route_id,service_id,trip_id,trip_headsign',
  stopTimes: 'trip_id,arrival_time,departure_time,stop_id,stop_sequence',
  calendarDates: 'service_id,date,exception_type',
  calendar:
    'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date',
} as const;

function csv(...lineas: string[]): string {
  return `${lineas.join('\n')}\n`;
}

function archivosBase(): Record<string, string> {
  return {
    'routes.txt': csv(CABECERAS.routes, 'R1,1,Uno,3', 'R2,2,Dos,3'),
    'stops.txt': csv(CABECERAS.stops, 'S1,Parada Uno,38.3,-0.4,A', 'S2,Parada Dos,38.31,-0.41,'),
    'trips.txt': csv(CABECERAS.trips, 'R1,S1,T1,Casa'),
    'stop_times.txt': csv(
      CABECERAS.stopTimes,
      'T1,06:00:05,06:00:05,S1,1',
      'T1,06:10:00,06:10:00,S2,2',
    ),
    'calendar_dates.txt': csv(CABECERAS.calendarDates, 'S1,20261213,1'),
  };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-13T05:00:00Z'));
  activarTokenPrueba();
});

afterEach(() => {
  vi.useRealTimers();
  restaurarEntorno();
});

async function errorCambiado(archivos: Record<string, string>): Promise<string> {
  const { fetchImpl } = servidorBus({ zip: crearZip(archivos) });
  const resultado = await llamar(createAlicanteMcp(fetchImpl), 'bus_stops', {});
  return errorDe(resultado);
}

describe('captura mínima válida', () => {
  it('sirve la zona publicada, deja null la ausente y no inventa colores', async () => {
    const { fetchImpl } = servidorBus({ zip: crearZip(archivosBase()) });
    const parsed = cuerpoParadasBus(await llamar(createAlicanteMcp(fetchImpl), 'bus_stops', {}));
    expect(parsed.paradas).toEqual<ParadaBus[]>([
      {
        id: 'S2',
        nombre: 'Parada Dos',
        latitud: 38.31,
        longitud: -0.41,
        zona: null,
        rutas: [
          {
            id: 'R1',
            nombre_corto: '1',
            nombre_largo: 'Uno',
            color: null,
            color_texto: null,
          },
        ],
      },
      {
        id: 'S1',
        nombre: 'Parada Uno',
        latitud: 38.3,
        longitud: -0.4,
        zona: 'A',
        rutas: [
          {
            id: 'R1',
            nombre_corto: '1',
            nombre_largo: 'Uno',
            color: null,
            color_texto: null,
          },
        ],
      },
    ]);
    expect(parsed.meta.total).toBe(2);
  });

  it('lee calendar.txt sin calendar_dates y respeta la excepción que quita el día', async () => {
    const archivos = archivosBase();
    delete archivos['calendar_dates.txt'];
    archivos['calendar.txt'] = csv(CABECERAS.calendar, 'S1,1,0,0,0,0,0,0,20261201,20261231');
    const lunes = new Date('2026-12-14T05:00:00Z');
    vi.setSystemTime(lunes);
    const conCalendario = servidorBus({ zip: crearZip(archivos) });
    const parsed = cuerpoLlegadasBus(
      await llamar(createAlicanteMcp(conCalendario.fetchImpl), 'bus_arrivals', {
        stop: 'S1',
        at: '06:00',
      }),
    );
    expect(parsed.llegadas).toHaveLength(1);
    expect(parsed.llegadas[0]?.hora_salida).toBe('06:00');

    archivos['calendar_dates.txt'] = csv(CABECERAS.calendarDates, 'S1,20261214,2');
    const conExcepcion = servidorBus({ zip: crearZip(archivos) });
    const quitado = cuerpoLlegadasBus(
      await llamar(createAlicanteMcp(conExcepcion.fetchImpl), 'bus_arrivals', {
        stop: 'S1',
        at: '06:00',
      }),
    );
    expect(quitado.llegadas).toEqual([]);
    expect(quitado.meta.aviso).toContain('Hoy no hay servicio según el calendario del horario.');
  });

  it('nombra las rutas candidatas cuando el nombre corto es ambiguo', async () => {
    const archivos = archivosBase();
    archivos['routes.txt'] = csv(CABECERAS.routes, 'R1,C6,Uno,3', 'R2,C6,Dos,3');
    archivos['trips.txt'] = csv(CABECERAS.trips, 'R1,S1,T1,Casa', 'R2,S1,T2,Playa');
    archivos['stop_times.txt'] = csv(
      CABECERAS.stopTimes,
      'T1,06:00:00,06:00:00,S1,1',
      'T2,07:00:00,07:00:00,S1,1',
    );
    const { fetchImpl } = servidorBus({ zip: crearZip(archivos) });
    const servidor = createAlicanteMcp(fetchImpl);
    expect(errorDe(await llamar(servidor, 'bus_route', { route: 'C6' }))).toBe(
      'El nombre corto «C6» casa con 2 rutas del horario (R1, R2): indica el código de ruta exacto.',
    );
    const porId = cuerpoRutaBus(await llamar(servidor, 'bus_route', { route: 'R1' }));
    expect(porId.paradas.map((p) => p.id)).toEqual(['S1']);
  });
});

describe('forma cambiada del GTFS', () => {
  it('rechaza bytes que no son un ZIP y un ZIP truncado', async () => {
    const noZip = servidorBus({ zip: new TextEncoder().encode('no es un zip') });
    expect(errorDe(await llamar(createAlicanteMcp(noZip.fetchImpl), 'bus_stops', {}))).toBe(
      MENSAJE_CAMBIADO_GTFS,
    );

    const base = crearZip(archivosBase());
    const truncado = servidorBus({ zip: base.slice(0, base.length - 10) });
    expect(errorDe(await llamar(createAlicanteMcp(truncado.fetchImpl), 'bus_stops', {}))).toBe(
      MENSAJE_CAMBIADO_GTFS,
    );
  });

  it('rechaza un ZIP al que le falta un fichero obligatorio o el calendario', async () => {
    const sinParadas = archivosBase();
    delete sinParadas['stops.txt'];
    expect(await errorCambiado(sinParadas)).toBe(MENSAJE_CAMBIADO_GTFS);

    const sinCalendario = archivosBase();
    delete sinCalendario['calendar_dates.txt'];
    expect(await errorCambiado(sinCalendario)).toBe(MENSAJE_CAMBIADO_GTFS);
  });

  it('rechaza columnas obligatorias ausentes y filas con otra forma', async () => {
    const sinColumna = archivosBase();
    sinColumna['stops.txt'] = csv('stop_id,stop_name,stop_lon,zone_id', 'S1,Parada,-0.4,A');
    expect(await errorCambiado(sinColumna)).toBe(MENSAJE_CAMBIADO_GTFS);

    const filaRota = archivosBase();
    filaRota['stops.txt'] = `${filaRota['stops.txt']}rota\n`;
    expect(await errorCambiado(filaRota)).toBe(MENSAJE_CAMBIADO_GTFS);

    const comillasSinCerrar = archivosBase();
    comillasSinCerrar['stops.txt'] = csv(CABECERAS.stops, 'S1,"Parada sin cerrar,38.3,-0.4,A');
    expect(await errorCambiado(comillasSinCerrar)).toBe(MENSAJE_CAMBIADO_GTFS);
  });

  it('rechaza horas ilegibles, pasadas colgadas y coordenadas inválidas', async () => {
    const horaMala = archivosBase();
    horaMala['stop_times.txt'] = csv(CABECERAS.stopTimes, 'T1,06:00:00,madrugada,S1,1');
    expect(await errorCambiado(horaMala)).toBe(MENSAJE_CAMBIADO_GTFS);

    const viajeFantasma = archivosBase();
    viajeFantasma['stop_times.txt'] = csv(
      CABECERAS.stopTimes,
      'T1,06:00:00,06:00:00,S1,1',
      'FANTASMA,06:10:00,06:10:00,S1,2',
    );
    expect(await errorCambiado(viajeFantasma)).toBe(MENSAJE_CAMBIADO_GTFS);

    const paradaFantasma = archivosBase();
    paradaFantasma['stop_times.txt'] = csv(
      CABECERAS.stopTimes,
      'T1,06:00:00,06:00:00,S1,1',
      'T1,06:10:00,06:10:00,SIN_PARADA,2',
    );
    expect(await errorCambiado(paradaFantasma)).toBe(MENSAJE_CAMBIADO_GTFS);

    const coordenadaMala = archivosBase();
    coordenadaMala['stops.txt'] = csv(CABECERAS.stops, 'S1,Parada,no-es-numero,-0.4,A');
    expect(await errorCambiado(coordenadaMala)).toBe(MENSAJE_CAMBIADO_GTFS);
  });

  it('rechaza identificadores repetidos y tipos de ruta ilegibles', async () => {
    const rutaRepetida = archivosBase();
    rutaRepetida['routes.txt'] = csv(CABECERAS.routes, 'R1,1,Uno,3', 'R1,1,Otra,3');
    expect(await errorCambiado(rutaRepetida)).toBe(MENSAJE_CAMBIADO_GTFS);

    const paradaRepetida = archivosBase();
    paradaRepetida['stops.txt'] = csv(
      CABECERAS.stops,
      'S1,Parada Uno,38.3,-0.4,A',
      'S1,Parada Dos,38.31,-0.41,',
    );
    expect(await errorCambiado(paradaRepetida)).toBe(MENSAJE_CAMBIADO_GTFS);

    const viajeRepetido = archivosBase();
    viajeRepetido['trips.txt'] = csv(CABECERAS.trips, 'R1,S1,T1,Casa', 'R1,S1,T1,Playa');
    expect(await errorCambiado(viajeRepetido)).toBe(MENSAJE_CAMBIADO_GTFS);

    const tipoRutaMalo = archivosBase();
    tipoRutaMalo['routes.txt'] = csv(CABECERAS.routes, 'R1,1,Uno,bus');
    expect(await errorCambiado(tipoRutaMalo)).toBe(MENSAJE_CAMBIADO_GTFS);
  });

  it('rechaza fechas, banderas y excepciones de calendario que no encajan', async () => {
    const fechaMala = archivosBase();
    fechaMala['calendar_dates.txt'] = csv(CABECERAS.calendarDates, 'S1,20261299,1');
    expect(await errorCambiado(fechaMala)).toBe(MENSAJE_CAMBIADO_GTFS);

    const excepcionMala = archivosBase();
    excepcionMala['calendar_dates.txt'] = csv(CABECERAS.calendarDates, 'S1,20261213,3');
    expect(await errorCambiado(excepcionMala)).toBe(MENSAJE_CAMBIADO_GTFS);

    const conCalendario = archivosBase();
    delete conCalendario['calendar_dates.txt'];
    conCalendario['calendar.txt'] = csv(CABECERAS.calendar, 'S1,x,0,0,0,0,0,0,20261201,20261231');
    expect(await errorCambiado(conCalendario)).toBe(MENSAJE_CAMBIADO_GTFS);

    const rangoInvertido = archivosBase();
    delete rangoInvertido['calendar_dates.txt'];
    rangoInvertido['calendar.txt'] = csv(CABECERAS.calendar, 'S1,1,0,0,0,0,0,0,20261231,20261201');
    expect(await errorCambiado(rangoInvertido)).toBe(MENSAJE_CAMBIADO_GTFS);
  });
});
