// @vitest-environment node
// Bus urbano de Alicante sin red: el GTFS recortado de testdata/ y el sobre del NAP con
// el fetch mockeado, para bus_stops, bus_arrivals y bus_route, su caché y sus errores.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAlicanteMcp } from './index';
import type { ParadaBus } from './index';
import {
  AVISO_HORARIO,
  AVISO_LICENCIA,
  BUS_API_URL,
  BUS_DATASET_URL,
  BUS_DOWNLOAD_URL,
  MENSAJE_CAMBIADO_NAP,
  MENSAJE_CREDENCIAL_RECHAZADA,
  MENSAJE_LIMITE,
  MENSAJE_SIN_CACHE,
  MENSAJE_SIN_CREDENCIAL,
  TOKEN_BUS,
  activarTokenPrueba,
  crearZip,
  cuerpoLlegadasBus,
  cuerpoParadasBus,
  cuerpoRutaBus,
  descargaJson,
  errorDe,
  llamar,
  restaurarEntorno,
  servidorBus,
  textoDe,
} from './ciudad-fixtures';

const MADRID_09_01 = new Date('2026-12-13T08:01:00Z');
const MADRID_07_00 = new Date('2026-12-13T06:00:00Z');
const MADRID_23_00 = new Date('2026-12-13T22:00:00Z');
const MADRID_23_50 = new Date('2026-12-13T22:50:00Z');
const MADRID_SIN_SERVICIO = new Date('2026-12-15T06:00:00Z');

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(MADRID_09_01);
  activarTokenPrueba();
});

afterEach(() => {
  vi.useRealTimers();
  restaurarEntorno();
});

function parada(paradas: ParadaBus[], id: string): ParadaBus {
  const encontrada = paradas.find((p) => p.id === id);
  if (encontrada === undefined) throw new Error(`No está la parada ${id}.`);
  return encontrada;
}

describe('bus_stops', () => {
  it('lista las paradas con sus líneas, la atribución del NAP y el aviso de horario', async () => {
    const { fetchImpl, llamadas } = servidorBus();
    const respuesta = await llamar(createAlicanteMcp(fetchImpl), 'bus_stops', {});
    const parsed = cuerpoParadasBus(respuesta);

    expect(parsed.schema_version).toBe(1);
    expect(parsed.consulta).toEqual({ grep: null, limit: 0 });
    expect(parsed.paradas).toHaveLength(146);
    expect(parsed.meta).toMatchObject({
      consultado: '2026-12-13T08:01:00.000Z',
      edad_segundos: 0,
      desde_cache: false,
      total: 146,
    });
    expect(parsed.meta.aviso).toContain(AVISO_HORARIO);
    expect(parsed.meta.aviso).toContain(AVISO_LICENCIA);
    expect(parsed.atribucion).toEqual({
      fuente: 'Horario del bus urbano: conjunto 1392 del NAP, publicado por Vectalia / UTE MIA',
      licencia:
        'Reutilización con la atribución «Powered by MITRAMS» y enlace al conjunto (https://nap.transportes.gob.es/ConjuntoDato/Detail/1392); las condiciones propias del operador no están publicadas',
      url: BUS_DATASET_URL,
      consultado: '2026-12-13T08:01:00.000Z',
    });

    const nombres = parsed.paradas.map((p) => p.nombre.toLowerCase());
    expect(nombres).toEqual([...nombres].sort());
    const cavanilles = parada(parsed.paradas, '3123');
    expect(cavanilles).toEqual({
      id: '3123',
      nombre: 'IES CAVANILLES',
      latitud: 38.339,
      longitud: -0.506901,
      zona: null,
      rutas: [
        {
          id: '001',
          nombre_corto: '01',
          nombre_largo: 'SAN GABRIEL - CIUDAD ELEGIDA',
          color: '5494CF',
          color_texto: 'FFFFFF',
        },
        {
          id: '002',
          nombre_corto: '02',
          nombre_largo: 'LA FLORIDA - SAGRADA FAMILIA',
          color: 'ED4236',
          color_texto: 'FFFFFF',
        },
        {
          id: '027',
          nombre_corto: '27',
          nombre_largo: 'LUCEROS - URBANOVA',
          color: '10998F',
          color_texto: 'FFFFFF',
        },
      ],
    });
    expect(cavanilles).not.toHaveProperty('source');
    expect(cavanilles).not.toHaveProperty('retrieved_at');
    expect(parada(parsed.paradas, '3900').rutas.map((r) => r.nombre_corto)).toEqual(['01']);

    expect(llamadas).toEqual([
      { url: BUS_API_URL, apiKey: TOKEN_BUS, accept: 'application/json' },
      { url: BUS_DOWNLOAD_URL, apiKey: null, accept: 'application/zip, application/octet-stream' },
    ]);
    expect(respuesta.content.map((bloque) => bloque.text).join('\n')).not.toContain(TOKEN_BUS);
  });

  it('filtra por grep en texto plano, corta con limit y rechaza negativos', async () => {
    const { fetchImpl } = servidorBus();
    const servidor = createAlicanteMcp(fetchImpl);

    const filtrado = cuerpoParadasBus(
      await llamar(servidor, 'bus_stops', { grep: 'iglesia de santiago' }),
    );
    expect(filtrado.paradas.map((p) => p.id)).toEqual(['2700']);
    expect(filtrado.meta.total).toBe(1);
    expect(filtrado.meta.aviso).toContain(
      'Filtro aplicado sobre lo leído: texto «iglesia de santiago» en el nombre de la parada.',
    );

    const vacio = cuerpoParadasBus(await llamar(servidor, 'bus_stops', { grep: 'puerto viejo' }));
    expect(vacio.paradas).toEqual([]);
    expect(vacio.meta.total).toBe(0);
    expect(vacio.meta.aviso).toContain('Ninguna parada del horario casa con «puerto viejo».');

    const limitado = cuerpoParadasBus(await llamar(servidor, 'bus_stops', { limit: 2 }));
    expect(limitado.paradas).toHaveLength(2);
    expect(limitado.meta.total).toBe(146);
    expect(limitado.meta.aviso).toContain(
      'El límite pedido se alcanzó (limit 2): la lectura se paró ahí.',
    );

    const negativo = errorDe(await llamar(servidor, 'bus_stops', { limit: -1 }));
    expect(negativo).toBe(MENSAJE_LIMITE);
  });

  it('cachea la descarga, refresca con refresh y sirve sin red con offline', async () => {
    const { fetchImpl, llamadas } = servidorBus();
    const servidor = createAlicanteMcp(fetchImpl);

    const primera = cuerpoParadasBus(await llamar(servidor, 'bus_stops', {}));
    expect(primera.meta.desde_cache).toBe(false);
    expect(llamadas).toHaveLength(2);

    vi.setSystemTime(new Date('2026-12-13T08:05:00Z'));
    const cacheada = cuerpoParadasBus(await llamar(servidor, 'bus_stops', {}));
    expect(cacheada.meta.desde_cache).toBe(true);
    expect(cacheada.meta.consultado).toBe('2026-12-13T08:01:00.000Z');
    expect(llamadas).toHaveLength(2);

    const refrescada = cuerpoParadasBus(await llamar(servidor, 'bus_stops', { refresh: true }));
    expect(refrescada.meta.desde_cache).toBe(false);
    expect(refrescada.meta.consultado).toBe('2026-12-13T08:05:00.000Z');
    expect(llamadas).toHaveLength(4);

    vi.setSystemTime(new Date('2026-12-21T08:05:00Z'));
    const offline = cuerpoParadasBus(await llamar(servidor, 'bus_stops', { offline: true }));
    expect(offline.meta.desde_cache).toBe(true);
    expect(offline.meta.consultado).toBe('2026-12-13T08:05:00.000Z');
    expect(llamadas).toHaveLength(4);

    const caducada = cuerpoParadasBus(await llamar(servidor, 'bus_stops', {}));
    expect(caducada.meta.desde_cache).toBe(false);
    expect(llamadas).toHaveLength(6);
  });

  it('sin red y sin caché falla sin tocar el servidor', async () => {
    const { fetchImpl, llamadas } = servidorBus();
    const error = errorDe(
      await llamar(createAlicanteMcp(fetchImpl), 'bus_stops', { offline: true }),
    );
    expect(error).toBe(MENSAJE_SIN_CACHE);
    expect(llamadas).toEqual([]);
  });
});

describe('bus_arrivals', () => {
  it('sirve las salidas programadas del día de servicio en orden, con la parada por identificador', async () => {
    vi.setSystemTime(MADRID_07_00);
    const { fetchImpl } = servidorBus();
    const parsed = cuerpoLlegadasBus(
      await llamar(createAlicanteMcp(fetchImpl), 'bus_arrivals', {
        stop: '3123',
        at: '07:00',
      }),
    );

    expect(parsed.consulta).toEqual({ stop: '3123', at: '07:00', limit: 0 });
    expect(parsed.llegadas).toEqual([
      {
        id: '633631@3123@7',
        parada_id: '3123',
        parada_nombre: 'IES CAVANILLES',
        viaje_id: '633631',
        linea: '02',
        destino: 'SAGRADA FAMILIA',
        hora_llegada: '07:05',
        hora_salida: '07:05',
      },
      {
        id: '626887@3123@15',
        parada_id: '3123',
        parada_nombre: 'IES CAVANILLES',
        viaje_id: '626887',
        linea: '01',
        destino: 'CIUDAD ELEGIDA',
        hora_llegada: '07:12',
        hora_salida: '07:12',
      },
      {
        id: '628004@3123@10',
        parada_id: '3123',
        parada_nombre: 'IES CAVANILLES',
        viaje_id: '628004',
        linea: '27',
        destino: 'PLAZA LUCEROS A Directo',
        hora_llegada: '08:15',
        hora_salida: '08:15',
      },
    ]);
    expect(parsed.meta.total).toBe(3);
    expect(parsed.meta.aviso).toContain('La hora de referencia es 07:00 (la pedida con at).');
    expect(parsed.meta.aviso).toContain(
      'El día de servicio es 2026-12-13, según el calendario del propio horario.',
    );
  });

  it('excluye los viajes cuyo servicio no corre ese día y resuelve por texto único', async () => {
    vi.setSystemTime(MADRID_07_00);
    const { fetchImpl } = servidorBus();
    const servidor = createAlicanteMcp(fetchImpl);

    const porTexto = cuerpoLlegadasBus(
      await llamar(servidor, 'bus_arrivals', {
        stop: 'san gabriel-plaza botella',
        at: '06:30',
        limit: 1,
      }),
    );
    expect(porTexto.llegadas).toHaveLength(1);
    expect(porTexto.llegadas[0]?.linea).toBe('01');
    expect(porTexto.meta.total).toBe(2);
    expect(porTexto.meta.aviso).toContain(
      'El límite pedido se alcanzó (limit): la lectura se paró ahí.',
    );

    const sanGabriel = cuerpoLlegadasBus(
      await llamar(servidor, 'bus_arrivals', { stop: '3900', at: '06:30' }),
    );
    expect(sanGabriel.llegadas.map((l) => l.hora_salida)).toEqual(['07:00', '08:33']);
    expect(sanGabriel.llegadas.map((l) => l.viaje_id)).toEqual(['626887', '626888']);
  });

  it('usa la hora de Madrid del reloj cuando no se pasa at y normaliza HH:MM:SS', async () => {
    vi.setSystemTime(MADRID_23_50);
    const { fetchImpl } = servidorBus();
    const servidor = createAlicanteMcp(fetchImpl);

    const medianoche = cuerpoLlegadasBus(await llamar(servidor, 'bus_arrivals', { stop: '2700' }));
    expect(medianoche.consulta.at).toBeNull();
    expect(medianoche.llegadas).toEqual([
      {
        id: '483725@2700@5',
        parada_id: '2700',
        parada_nombre: 'IGLESIA DE SANTIAGO',
        viaje_id: '483725',
        linea: '22N',
        destino: 'PLAYA SAN JUAN',
        hora_llegada: '24:47',
        hora_salida: '24:47',
      },
    ]);
    expect(medianoche.meta.aviso).toContain('La hora de referencia es 23:50 (la del reloj).');

    vi.setSystemTime(MADRID_07_00);
    const conSegundos = cuerpoLlegadasBus(
      await llamar(servidor, 'bus_arrivals', { stop: '3123', at: '07:00:45' }),
    );
    expect(conSegundos.consulta.at).toBe('07:00');
    expect(conSegundos.llegadas).toHaveLength(3);
  });

  it('dice por qué una respuesta vacía no es un horario terminado', async () => {
    vi.setSystemTime(MADRID_23_00);
    const { fetchImpl } = servidorBus();
    const servidor = createAlicanteMcp(fetchImpl);

    const pasadas = cuerpoLlegadasBus(
      await llamar(servidor, 'bus_arrivals', { stop: '3123', at: '23:00' }),
    );
    expect(pasadas.llegadas).toEqual([]);
    expect(pasadas.meta.total).toBe(0);
    expect(pasadas.meta.aviso).toContain(
      'Todas las salidas de hoy en la parada quedan detrás de la hora de referencia.',
    );

    vi.setSystemTime(MADRID_SIN_SERVICIO);
    const sinServicio = cuerpoLlegadasBus(
      await llamar(servidor, 'bus_arrivals', { stop: '3123', at: '07:00' }),
    );
    expect(sinServicio.llegadas).toEqual([]);
    expect(sinServicio.meta.aviso).toContain(
      'Hoy no hay servicio según el calendario del horario.',
    );
    expect(sinServicio.meta.aviso).toContain('El día de servicio es 2026-12-15');
  });

  it('rechaza parada vacía, desconocida o ambigua y una hora inválida', async () => {
    const tempranos = servidorBus();
    const servidor = createAlicanteMcp(tempranos.fetchImpl);
    expect(errorDe(await llamar(servidor, 'bus_arrivals', { stop: '  ' }))).toBe(
      'Indica la parada: el argumento «stop» (el identificador que lista bus_stops).',
    );
    expect(errorDe(await llamar(servidor, 'bus_arrivals', { stop: '3123', at: '25:00' }))).toBe(
      'El argumento «at» "25:00" no es una hora válida: usa el formato HH:MM.',
    );
    expect(errorDe(await llamar(servidor, 'bus_arrivals', { stop: '3123', limit: -2 }))).toBe(
      MENSAJE_LIMITE,
    );
    expect(tempranos.llamadas).toEqual([]);

    const desconocidas = servidorBus();
    const otro = createAlicanteMcp(desconocidas.fetchImpl);
    expect(errorDe(await llamar(otro, 'bus_arrivals', { stop: 'no existe' }))).toBe(
      'Ninguna parada del horario del bus casa con «no existe»: mira los identificadores en bus_stops.',
    );
    expect(errorDe(await llamar(otro, 'bus_arrivals', { stop: 'CARRATALÁ' }))).toBe(
      'El texto «CARRATALÁ» casa con 4 paradas del horario: indica el identificador exacto de bus_stops.',
    );
  });
});

describe('bus_route', () => {
  it('sirve las paradas de una línea en el orden del horario y con todas sus líneas', async () => {
    const { fetchImpl } = servidorBus();
    const servidor = createAlicanteMcp(fetchImpl);

    const parsed = cuerpoRutaBus(await llamar(servidor, 'bus_route', { route: '27' }));
    expect(parsed.consulta).toEqual({ route: '27', limit: 0 });
    expect(parsed.paradas).toHaveLength(15);
    expect(parsed.paradas[0]).toBeDefined();
    expect(parsed.paradas[0]?.id).toBe('3115');
    expect(parsed.paradas[14]?.id).toBe('3101');
    expect(parada(parsed.paradas, '3123').rutas.map((r) => r.nombre_corto)).toEqual([
      '01',
      '02',
      '27',
    ]);
    expect(parsed.meta.total).toBe(15);
    expect(parsed.meta.aviso).toContain('Línea servida: 27 (LUCEROS - URBANOVA).');

    const porId = cuerpoRutaBus(await llamar(servidor, 'bus_route', { route: '027', limit: 3 }));
    expect(porId.paradas.map((p) => p.id)).toEqual(['3115', '3116', '3117']);
    expect(porId.meta.total).toBe(15);
    expect(porId.meta.aviso).toContain(
      'El límite pedido se alcanzó (limit): la lectura se paró ahí.',
    );
  });

  it('rechaza línea vacía, desconocida y límite negativo', async () => {
    const tempranos = servidorBus();
    const servidor = createAlicanteMcp(tempranos.fetchImpl);
    expect(errorDe(await llamar(servidor, 'bus_route', { route: ' ' }))).toBe(
      'Indica la línea: el argumento «route» (el nombre corto de la línea, o el código de ruta del horario).',
    );
    expect(errorDe(await llamar(servidor, 'bus_route', { route: '27', limit: -1 }))).toBe(
      MENSAJE_LIMITE,
    );
    expect(tempranos.llamadas).toEqual([]);

    const { fetchImpl } = servidorBus();
    expect(errorDe(await llamar(createAlicanteMcp(fetchImpl), 'bus_route', { route: 'C99' }))).toBe(
      'El código «C99» no casa con ninguna línea del horario del bus: mira los códigos en bus_stops.',
    );
  });
});

describe('credencial y errores del NAP', () => {
  it('falta ALICANTE_NAP_TOKEN: error claro y ninguna petición', async () => {
    delete process.env.ALICANTE_NAP_TOKEN;
    const { fetchImpl, llamadas } = servidorBus();
    const resultado = await llamar(createAlicanteMcp(fetchImpl), 'bus_stops', {});
    expect(errorDe(resultado)).toBe(MENSAJE_SIN_CREDENCIAL);
    expect(llamadas).toEqual([]);
  });

  it('un 401 del NAP es credencial rechazada, no host bloqueado, y no viaja la clave', async () => {
    const { fetchImpl, llamadas } = servidorBus({ estadoDescarga: 401 });
    const resultado = await llamar(createAlicanteMcp(fetchImpl), 'bus_stops', {});
    expect(errorDe(resultado)).toBe(MENSAJE_CREDENCIAL_RECHAZADA);
    expect(textoDe(resultado)).not.toContain(TOKEN_BUS);
    expect(llamadas).toHaveLength(1);
  });

  it('una respuesta del NAP con otra forma es un cambio de fuente, no datos parciales', async () => {
    const casos: { nombre: string; respuestas: Parameters<typeof servidorBus>[0] }[] = [
      { nombre: '404', respuestas: { estadoDescarga: 404 } },
      {
        nombre: 'success=false',
        respuestas: { descarga: JSON.stringify({ success: false, data: {} }) },
      },
      {
        nombre: 'enlace vacío',
        respuestas: { descarga: JSON.stringify({ success: true, data: { enlaceDescarga: '' } }) },
      },
      { nombre: 'HTML', respuestas: { descarga: '<html>portal</html>' } },
      { nombre: 'JSON truncado', respuestas: { descarga: '{"success":true' } },
    ];
    for (const caso of casos) {
      const { fetchImpl, llamadas } = servidorBus(caso.respuestas);
      const resultado = await llamar(createAlicanteMcp(fetchImpl), 'bus_stops', {});
      expect(errorDe(resultado), caso.nombre).toBe(MENSAJE_CAMBIADO_NAP);
      expect(llamadas, caso.nombre).toHaveLength(1);
    }
  });

  it('una URL de descarga ilegible o redirigida a otro host se rechaza sin pedirla', async () => {
    const { fetchImpl, llamadas } = servidorBus({
      descarga: JSON.stringify({
        success: true,
        data: { enlaceDescarga: 'ftp://example.org/vectalia.zip' },
      }),
    });
    expect(errorDe(await llamar(createAlicanteMcp(fetchImpl), 'bus_stops', {}))).toBe(
      MENSAJE_CAMBIADO_NAP,
    );
    expect(llamadas).toHaveLength(1);

    const otroHost = 'https://otro.example/gtfs.zip';
    const redirigido = servidorBus({
      descarga: JSON.stringify({
        success: true,
        data: { enlaceDescarga: otroHost },
      }),
      extra: {
        [otroHost]: () =>
          new Response('', {
            status: 302,
            headers: { location: 'https://ajeno.example/gtfs.zip' },
          }),
      },
    });
    expect(errorDe(await llamar(createAlicanteMcp(redirigido.fetchImpl), 'bus_stops', {}))).toBe(
      'La URL de descarga que el NAP nombra apunta a otro host: no se sigue.',
    );
  });

  it('clasifica los estados y la red como el resto del paquete', async () => {
    const casos: { respuestas: Parameters<typeof servidorBus>[0]; mensaje: string }[] = [
      {
        respuestas: { red: true },
        mensaje: 'No hay conexión con el servidor de la consulta ahora mismo.',
      },
      {
        respuestas: { estadoDescarga: 403 },
        mensaje: 'El servidor de la consulta bloqueó la petición del horario del bus urbano.',
      },
      {
        respuestas: { estadoDescarga: 429 },
        mensaje:
          'El servidor de la consulta pide esperar: la del horario del bus recibió demasiadas peticiones.',
      },
      {
        respuestas: { estadoDescarga: 503 },
        mensaje: 'El servidor de la consulta no responde bien ahora mismo.',
      },
    ];
    for (const caso of casos) {
      const { fetchImpl } = servidorBus(caso.respuestas);
      const resultado = await llamar(createAlicanteMcp(fetchImpl), 'bus_stops', {});
      expect(errorDe(resultado)).toBe(caso.mensaje);
    }
  });
});

describe('conserva el contrato del sobre', () => {
  it('sirve el mismo GTFS sin el campo de color cuando la columna no está', async () => {
    const { fetchImpl } = servidorBus({
      descarga: descargaJson,
      zip: zipSinColor(),
    });
    const parsed = cuerpoParadasBus(await llamar(createAlicanteMcp(fetchImpl), 'bus_stops', {}));
    expect(parsed.paradas).toHaveLength(1);
    expect(parsed.paradas[0]?.rutas[0]?.color).toBeNull();
    expect(parsed.paradas[0]?.rutas[0]?.color_texto).toBeNull();
  });
});

function zipSinColor(): Uint8Array {
  return crearZip({
    'routes.txt': 'route_id,route_short_name,route_long_name,route_type\nR1,1,Uno,3\n',
    'stops.txt': 'stop_id,stop_name,stop_lat,stop_lon\nS1,Parada,38.3,-0.4\n',
    'trips.txt': 'route_id,service_id,trip_id,trip_headsign\nR1,S1,T1,Casa\n',
    'stop_times.txt':
      'trip_id,arrival_time,departure_time,stop_id,stop_sequence\nT1,06:00:00,06:00:00,S1,1\n',
    'calendar_dates.txt': 'service_id,date,exception_type\nS1,20261213,1\n',
  });
}
