// @vitest-environment node
// Dinero público del Ayuntamiento de Alicante sin red: las capturas recortadas de testdata/
// con el fetch mockeado, para budget_show, taxes_calendar y holidays, su caché en memoria y
// los errores de la fuente.
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createAlicanteMcp,
  type RespuestaInhabiles,
  type RespuestaPresupuesto,
  type RespuestaTributos,
} from './index';

const fixtureTexto = (nombre: string) =>
  readFileSync(new URL(`../testdata/${nombre}`, import.meta.url), 'utf8');

const tributos = fixtureTexto('dinero-tributos.html');
const inhabiles = fixtureTexto('dinero-inhabiles.html');
const listado = fixtureTexto('dinero-presupuestos.html');
const ejercicio = fixtureTexto('dinero-presupuesto-2025.html');
const modificaciones = fixtureTexto('dinero-modificaciones.html');

const TRIBUTOS_URL = 'https://www.alicante.es/es/contenidos/calendario-del-contribuyente';
const INHABILES_URL = 'https://sedeelectronica.alicante.es/inhabiles.php';
const PRESUPUESTOS_URL =
  'https://www.alicante.es/es/gobierno-abierto/transparencia/presupuestos-y-rendici%C3%B3n-de-cuentas/presupuestos-con-descripci%C3%B3n-de-las-principales-partidas-presupuestarias';
const MODIFICACIONES_URL =
  'https://www.alicante.es/es/gobierno-abierto/transparencia/presupuestos-y-rendici%C3%B3n-de-cuentas/modificaciones-presupuestarias';
const EJERCICIO_URL =
  'https://www.alicante.es/es/contenidos/presupuesto-general-ayuntamiento-alicante-2025';
const INGRESOS_PDF =
  'https://www.alicante.es/sites/default/files/documentos/202504/01-ingresos-resumen-capitulos_0.pdf';
const GASTOS_PDF =
  'https://www.alicante.es/sites/default/files/documentos/202504/03-gastos-resumen-capitulos.pdf';

const MENSAJE_CAMBIADO_TRANSPARENCIA =
  'La web del Ayuntamiento ha cambiado: el portal de gobierno abierto ya no responde como antes.';
const MENSAJE_CAMBIADO_TRIBUTOS =
  'La web del Ayuntamiento ha cambiado: la página «Calendario del contribuyente» ya no responde como antes.';
const MENSAJE_CAMBIADO_HABILES =
  'La web del Ayuntamiento ha cambiado: el calendario de días inhábiles ya no responde como antes.';
const MENSAJE_LIMITE =
  'El argumento «limit» no admite números negativos: usa un número de resultados positivo, o cero para no limitar.';
const MENSAJE_FUERA_PRESUPUESTO =
  'La consulta del presupuesto lleva a un servidor ajeno al portal: se ha detenido antes de salir.';
const AVISO_PRESUPUESTO =
  'La herramienta sirve la documentación del ejercicio y las modificaciones de crédito tal como las publica el portal, cada una con su enlace. Los importes por capítulos se leen en el PDF enlazado de cada resumen: este servidor no los extrae. No se calcula nada: ni desviaciones, ni porcentajes de ejecución.';
const REGLA_TRIBUTOS =
  'Cuando coincida el último día del período voluntario o la fecha de cargo del recibo domiciliado con día festivo o inhábil a nivel nacional o de la Comunidad Valenciana, se trasladará al día hábil posterior.';
const AVISO_TRIBUTOS = `El calendario se publica recurrente («de cada año»): las fechas se sirven con el año 2026. Regla publicada por la fuente: ${REGLA_TRIBUTOS} Esta herramienta no computa vencimientos ni traslada fechas por festivos; eso lo hace \`deadline_compute\` (PLZ-01).`;

type Resultado = { isError?: boolean; content: { text: string }[] };

async function llamar(
  servidor: ReturnType<typeof createAlicanteMcp>,
  nombre: string,
  args: Record<string, unknown>,
): Promise<Resultado> {
  const response = await servidor.fetch(
    new Request('http://localhost/mcp', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name: nombre, arguments: args },
      }),
    }),
  );
  const texto = await response.text();
  const match = /^data: (.*)$/m.exec(texto);
  const body = JSON.parse(match?.[1] ?? texto) as { result: Resultado };
  return body.result;
}

function textoDe(resultado: Resultado, indice = 0): string {
  const bloque = resultado.content[indice];
  if (bloque === undefined) throw new Error(`La respuesta no trae el bloque ${indice}.`);
  return bloque.text;
}

function textoCuerpo(resultado: Resultado): string {
  expect(resultado.isError).toBeFalsy();
  expect(textoDe(resultado, 1)).toContain('Fuente: Ayuntamiento de Alicante');
  return textoDe(resultado);
}

function cuerpoPresupuesto(resultado: Resultado): RespuestaPresupuesto {
  return JSON.parse(textoCuerpo(resultado)) as RespuestaPresupuesto;
}

function cuerpoTributos(resultado: Resultado): RespuestaTributos {
  return JSON.parse(textoCuerpo(resultado)) as RespuestaTributos;
}

function cuerpoInhabiles(resultado: Resultado): RespuestaInhabiles {
  return JSON.parse(textoCuerpo(resultado)) as RespuestaInhabiles;
}

function errorDe(resultado: Resultado): string {
  expect(resultado.isError).toBe(true);
  return textoDe(resultado);
}

type Respuestas = {
  tributos?: string;
  inhabiles?: string;
  listado?: string;
  ejercicio?: string;
  modificaciones?: string;
  estado?: number;
  red?: boolean;
  redireccion?: string;
};

function servidorMock(respuestas: Respuestas = {}) {
  const llamadas: string[] = [];
  const fetchImpl = vi.fn<typeof fetch>(async (input) => {
    if (typeof input !== 'string') throw new Error('La fuente debe recibir una URL de texto.');
    llamadas.push(input);
    if (respuestas.red === true) throw new Error('sin red');
    if (respuestas.redireccion !== undefined) {
      return new Response('', { status: 302, headers: { location: respuestas.redireccion } });
    }
    if (respuestas.estado !== undefined) {
      return new Response('x', { status: respuestas.estado });
    }
    if (input === TRIBUTOS_URL)
      return new Response(respuestas.tributos ?? tributos, { status: 200 });
    if (input === INHABILES_URL) {
      return new Response(respuestas.inhabiles ?? inhabiles, { status: 200 });
    }
    if (input === PRESUPUESTOS_URL) {
      return new Response(respuestas.listado ?? listado, { status: 200 });
    }
    if (input === EJERCICIO_URL) {
      return new Response(respuestas.ejercicio ?? ejercicio, { status: 200 });
    }
    if (input === MODIFICACIONES_URL) {
      return new Response(respuestas.modificaciones ?? modificaciones, { status: 200 });
    }
    return new Response('no encontrado', { status: 404 });
  });
  return { fetchImpl, llamadas };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('budget_show', () => {
  it('sirve el presupuesto con los resúmenes como documentos enlazados y las modificaciones', async () => {
    const { fetchImpl, llamadas } = servidorMock();
    const respuesta = await llamar(createAlicanteMcp(fetchImpl), 'budget_show', { year: 2025 });
    const parsed = cuerpoPresupuesto(respuesta);

    expect(parsed.schema_version).toBe(1);
    expect(parsed.consulta).toEqual({ year: 2025, grep: null, limit: 0 });
    expect(parsed.documentos).toHaveLength(7);
    expect(parsed.documentos[0]).toEqual({
      id: 'budget-2025-presupuesto-general-del-ayuntamiento-de-alicante-2025-ingresos-resumen-por-capitulos',
      tipo: 'presupuesto',
      anio: 2025,
      organismo: 'Presupuesto General del Ayuntamiento de Alicante 2025',
      titulo: 'Ingresos resumen por capítulos',
      url: INGRESOS_PDF,
      aprobado_en: '2025-04-08',
      publicado_en: '2025-04-09',
    });
    expect(parsed.documentos[1]).toEqual({
      id: 'budget-2025-presupuesto-general-del-ayuntamiento-de-alicante-2025-gastos-resumen-por-capitulos',
      tipo: 'presupuesto',
      anio: 2025,
      organismo: 'Presupuesto General del Ayuntamiento de Alicante 2025',
      titulo: 'Gastos resumen por capítulos',
      url: GASTOS_PDF,
      aprobado_en: '2025-04-08',
      publicado_en: '2025-04-09',
    });
    for (const documento of parsed.documentos) {
      expect(documento).not.toHaveProperty('moneda');
      expect(documento).not.toHaveProperty('capitulos');
      expect(documento).not.toHaveProperty('total');
    }
    const liquidacion = parsed.documentos[2];
    expect(liquidacion).toMatchObject({
      tipo: 'liquidacion',
      titulo: 'Liquidación ejercicio anterior',
      aprobado_en: '2025-04-08',
      publicado_en: '2025-04-09',
    });
    expect(parsed.documentos[3]).toMatchObject({
      titulo: 'Presupuesto ingresos. Clasificación económica',
    });
    expect(parsed.documentos[4]).toMatchObject({
      organismo: 'Agencia Local de Desarrollo Económico y Social 2025',
      titulo: 'Ingresos. Resumen capítulos',
      aprobado_en: null,
      publicado_en: null,
    });
    expect(parsed.documentos[5]).toMatchObject({
      tipo: 'modificacion',
      organismo: '',
      titulo: 'Quinto expediente de modificación de créditos de 2025 (Exposición Pública)',
      publicado_en: null,
    });
    expect(parsed.documentos[6]).toMatchObject({
      tipo: 'modificacion',
      titulo: 'Publicación BOP 20/11/2025 (Aprobación Inicial)',
      publicado_en: '2025-11-20',
    });
    expect(parsed.meta).toMatchObject({
      desde_cache: false,
      total: 7,
      aviso: AVISO_PRESUPUESTO,
      publicado_en: '2026-02-02T00:00:00+01:00',
    });
    expect(parsed.meta.aviso).toContain('se leen en el PDF enlazado');
    expect(parsed.meta.aviso).toContain('este servidor no los extrae');
    expect(parsed.atribucion).toMatchObject({
      fuente: 'Ayuntamiento de Alicante',
      url: PRESUPUESTOS_URL,
    });
    expect(llamadas).toEqual([PRESUPUESTOS_URL, EJERCICIO_URL, MODIFICACIONES_URL]);
  });

  it('sin year sirve el más reciente y un ejercicio no publicado es una lista vacía', async () => {
    const porDefecto = cuerpoPresupuesto(
      await llamar(createAlicanteMcp(servidorMock().fetchImpl), 'budget_show', {}),
    );
    expect(porDefecto.consulta.year).toBeNull();
    expect(porDefecto.meta.aviso).toBe(
      `Sin year se sirve el ejercicio 2025, el más reciente que el portal publica. ${AVISO_PRESUPUESTO}`,
    );
    expect(porDefecto.documentos).toHaveLength(7);

    const { fetchImpl, llamadas } = servidorMock();
    const vacio = cuerpoPresupuesto(
      await llamar(createAlicanteMcp(fetchImpl), 'budget_show', { year: 2027 }),
    );
    expect(vacio.documentos).toEqual([]);
    expect(vacio.meta.total).toBe(0);
    expect(vacio.meta.aviso).toBe(AVISO_PRESUPUESTO);
    expect(vacio.meta.publicado_en).toBeUndefined();
    expect(llamadas).toEqual([PRESUPUESTOS_URL]);
  });

  it('filtra por grep y limit y valida sus argumentos', async () => {
    const filtrado = cuerpoPresupuesto(
      await llamar(createAlicanteMcp(servidorMock().fetchImpl), 'budget_show', {
        year: 2025,
        grep: 'resumen por capítulos',
        limit: 1,
      }),
    );
    expect(filtrado.consulta).toEqual({
      year: 2025,
      grep: 'resumen por capítulos',
      limit: 1,
    });
    expect(filtrado.meta.total).toBe(2);
    expect(filtrado.documentos).toHaveLength(1);
    expect(filtrado.documentos[0]?.titulo).toBe('Ingresos resumen por capítulos');

    const anio = errorDe(
      await llamar(createAlicanteMcp(servidorMock().fetchImpl), 'budget_show', { year: 3000 }),
    );
    expect(anio).toBe('El argumento «year» espera un año de cuatro cifras (AAAA): 3000 no lo es.');
    const { fetchImpl, llamadas } = servidorMock();
    const limite = errorDe(
      await llamar(createAlicanteMcp(fetchImpl), 'budget_show', { limit: -1 }),
    );
    expect(limite).toBe(
      'El argumento «limit» no admite números negativos: usa un número de resultados positivo, o cero para no limitar.',
    );
    expect(llamadas).toEqual([]);
  });

  it('sirve de la caché en memoria y respeta refresh y offline', async () => {
    const { fetchImpl, llamadas } = servidorMock();
    const servidor = createAlicanteMcp(fetchImpl);
    const primera = cuerpoPresupuesto(await llamar(servidor, 'budget_show', { year: 2025 }));
    const segunda = cuerpoPresupuesto(await llamar(servidor, 'budget_show', { year: 2025 }));
    expect(primera.meta.desde_cache).toBe(false);
    expect(segunda.meta.desde_cache).toBe(true);
    expect(llamadas).toHaveLength(3);

    const refresco = cuerpoPresupuesto(
      await llamar(servidor, 'budget_show', { year: 2025, refresh: true }),
    );
    expect(refresco.meta.desde_cache).toBe(false);
    expect(llamadas).toHaveLength(6);

    const offline = cuerpoPresupuesto(
      await llamar(servidor, 'budget_show', { year: 2025, offline: true }),
    );
    expect(offline.meta.desde_cache).toBe(true);
    expect(
      errorDe(
        await llamar(createAlicanteMcp(servidorMock().fetchImpl), 'budget_show', {
          year: 2025,
          offline: true,
        }),
      ),
    ).toBe('El modo sin red no tiene datos del presupuesto en caché.');
  });

  it('convierte una forma cambiada o truncada en web cambiada', async () => {
    const truncado = errorDe(
      await llamar(
        createAlicanteMcp(servidorMock({ listado: listado.slice(0, -20) }).fetchImpl),
        'budget_show',
        { year: 2025 },
      ),
    );
    expect(truncado).toBe(MENSAJE_CAMBIADO_TRANSPARENCIA);
    const sinFilas = errorDe(
      await llamar(
        createAlicanteMcp(
          servidorMock({ listado: '<html><body><p>otra cosa</p></body></html>' }).fetchImpl,
        ),
        'budget_show',
        { year: 2025 },
      ),
    );
    expect(sinFilas).toBe(MENSAJE_CAMBIADO_TRANSPARENCIA);
  });

  it('rechaza un enlace a un host ajeno con el mensaje fuera sin pedirlo', async () => {
    const ajeno = 'https://evil.example/fuera.pdf';
    const ejercicioAjeno = ejercicio.replace(INGRESOS_PDF, ajeno);
    const { fetchImpl, llamadas } = servidorMock({ ejercicio: ejercicioAjeno });
    const error = errorDe(
      await llamar(createAlicanteMcp(fetchImpl), 'budget_show', { year: 2025 }),
    );
    expect(error).toBe(MENSAJE_FUERA_PRESUPUESTO);
    expect(llamadas).not.toContain(ajeno);
    expect(llamadas).toEqual([PRESUPUESTOS_URL, EJERCICIO_URL]);
  });

  it('valida limit antes que year, como el handler de Go', async () => {
    const { fetchImpl, llamadas } = servidorMock();
    const servidor = createAlicanteMcp(fetchImpl);
    expect(errorDe(await llamar(servidor, 'budget_show', { year: 3000, limit: -1 }))).toBe(
      MENSAJE_LIMITE,
    );
    expect(errorDe(await llamar(servidor, 'taxes_calendar', { year: 3000, limit: -1 }))).toBe(
      MENSAJE_LIMITE,
    );
    expect(llamadas).toEqual([]);
  });

  it('clasifica los errores de estado, red y redirección', async () => {
    expect(
      errorDe(
        await llamar(createAlicanteMcp(servidorMock({ estado: 500 }).fetchImpl), 'budget_show', {
          year: 2025,
        }),
      ),
    ).toBe('El Ayuntamiento no responde bien ahora mismo.');
    expect(
      errorDe(
        await llamar(
          createAlicanteMcp(servidorMock({ redireccion: 'https://evil.example/x' }).fetchImpl),
          'budget_show',
          { year: 2025 },
        ),
      ),
    ).toBe(
      'La consulta del presupuesto lleva a un servidor ajeno al portal: se ha detenido antes de salir.',
    );
    expect(
      errorDe(
        await llamar(createAlicanteMcp(servidorMock({ estado: 403 }).fetchImpl), 'budget_show', {
          year: 2025,
        }),
      ),
    ).toBe('El Ayuntamiento bloqueó la consulta del portal de gobierno abierto.');
    expect(
      errorDe(
        await llamar(createAlicanteMcp(servidorMock({ red: true }).fetchImpl), 'budget_show', {
          year: 2025,
        }),
      ),
    ).toBe('No hay conexión con el Ayuntamiento ahora mismo.');
  });
});

describe('taxes_calendar', () => {
  it('sirve los periodos con el año pedido y la regla publicada', async () => {
    const parsed = cuerpoTributos(
      await llamar(createAlicanteMcp(servidorMock().fetchImpl), 'taxes_calendar', { year: 2026 }),
    );
    expect(parsed.consulta).toEqual({ year: 2026, grep: null, limit: 0 });
    expect(parsed.periodos).toHaveLength(9);
    expect(parsed.periodos[0]).toEqual({
      id: 'tributos-padron-de-vados-2026',
      tributo: 'Padrón de Vados',
      desde: '2026-03-01',
      hasta: '2026-04-30',
      fecha_cargo: '2026-04-03',
      nota_regla: null,
    });
    expect(parsed.periodos[1]).toMatchObject({
      id: 'tributos-padron-de-impuesto-sobre-bienes-inmuebles-urbanos-i-b-i-2026',
      tributo: 'Padrón de Impuesto sobre Bienes Inmuebles Urbanos (I.B.I.)',
    });
    expect(parsed.periodos[6]).toEqual({
      id: 'tributos-sistemas-especiales-de-pago-para-el-impuesto-sobre-bienes-inmuebles-fraccionamiento-abril-2026',
      tributo:
        'Sistemas especiales de pago para el impuesto sobre bienes inmuebles (fraccionamiento, abril)',
      desde: null,
      hasta: null,
      fecha_cargo: '2026-04-03',
      nota_regla: null,
    });
    expect(parsed.meta).toMatchObject({
      total: 9,
      aviso: AVISO_TRIBUTOS,
      publicado_en: '2021-03-09T00:00:00+01:00',
      desde_cache: false,
    });
    expect(parsed.atribucion).toMatchObject({ url: TRIBUTOS_URL });

    const otroAnio = cuerpoTributos(
      await llamar(createAlicanteMcp(servidorMock().fetchImpl), 'taxes_calendar', {
        year: 2029,
      }),
    );
    expect(otroAnio.periodos[0]?.desde).toBe('2029-03-01');
    expect(otroAnio.periodos[0]?.id).toContain('-2029');
  });

  it('sin year sirve el año de la consulta', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-12T09:00:46Z'));
    const parsed = cuerpoTributos(
      await llamar(createAlicanteMcp(servidorMock().fetchImpl), 'taxes_calendar', {}),
    );
    expect(parsed.consulta.year).toBeNull();
    expect(parsed.meta.aviso).toContain('las fechas se sirven con el año 2026');
    expect(parsed.periodos[0]?.desde).toBe('2026-03-01');
  });

  it('filtra por grep y limit, una búsqueda vacía es éxito y valida argumentos', async () => {
    const vados = cuerpoTributos(
      await llamar(createAlicanteMcp(servidorMock().fetchImpl), 'taxes_calendar', {
        grep: 'vados',
      }),
    );
    expect(vados.periodos).toHaveLength(1);
    expect(vados.periodos[0]?.tributo).toBe('Padrón de Vados');
    const ninguno = cuerpoTributos(
      await llamar(createAlicanteMcp(servidorMock().fetchImpl), 'taxes_calendar', {
        year: 2026,
        grep: 'no-existe',
      }),
    );
    expect(ninguno.periodos).toEqual([]);
    expect(ninguno.meta.total).toBe(0);
    expect(ninguno.meta.aviso).toContain('Regla publicada por la fuente:');
    const limitado = cuerpoTributos(
      await llamar(createAlicanteMcp(servidorMock().fetchImpl), 'taxes_calendar', {
        year: 2026,
        limit: 2,
      }),
    );
    expect(limitado.periodos).toHaveLength(2);
    expect(limitado.meta.total).toBe(9);
    expect(
      errorDe(
        await llamar(createAlicanteMcp(servidorMock().fetchImpl), 'taxes_calendar', {
          year: -1,
        }),
      ),
    ).toBe('El argumento «year» espera un año de cuatro cifras (AAAA): -1 no lo es.');
    expect(
      errorDe(
        await llamar(createAlicanteMcp(servidorMock().fetchImpl), 'taxes_calendar', {
          limit: -2,
        }),
      ),
    ).toBe(
      'El argumento «limit» no admite números negativos: usa un número de resultados positivo, o cero para no limitar.',
    );
  });

  it('sirve las mismas fechas cuando el mes llega capitalizado', async () => {
    const capitalizado = tributos
      .replaceAll('de marzo', 'de Marzo')
      .replaceAll('de abril', 'de Abril')
      .replaceAll('de mayo', 'de Mayo')
      .replaceAll('de junio', 'de Junio')
      .replaceAll('de septiembre', 'de Septiembre')
      .replaceAll('de octubre', 'de Octubre');
    const normal = cuerpoTributos(
      await llamar(createAlicanteMcp(servidorMock().fetchImpl), 'taxes_calendar', { year: 2026 }),
    );
    const mayusculas = cuerpoTributos(
      await llamar(
        createAlicanteMcp(servidorMock({ tributos: capitalizado }).fetchImpl),
        'taxes_calendar',
        { year: 2026 },
      ),
    );
    expect(mayusculas.periodos).toEqual(normal.periodos);
  });

  it('una página cambiada o truncada es web cambiada', async () => {
    expect(
      errorDe(
        await llamar(
          createAlicanteMcp(servidorMock({ tributos: tributos.slice(0, -20) }).fetchImpl),
          'taxes_calendar',
          { year: 2026 },
        ),
      ),
    ).toBe(MENSAJE_CAMBIADO_TRIBUTOS);
    expect(
      errorDe(
        await llamar(
          createAlicanteMcp(
            servidorMock({
              tributos: tributos.replace('summary="Calendario tributario"', 'summary="otra"'),
            }).fetchImpl,
          ),
          'taxes_calendar',
          { year: 2026 },
        ),
      ),
    ).toBe(MENSAJE_CAMBIADO_TRIBUTOS);
    expect(
      errorDe(
        await llamar(
          createAlicanteMcp(
            servidorMock({
              tributos: tributos.replace(
                '<p>Del 1 de marzo al 30 de abril de cada año.</p><p>Recibos domiciliados, la fecha de cargo será el 3 de abril de cada año.</p>',
                '<p>Se anuncia próximamente.</p>',
              ),
            }).fetchImpl,
          ),
          'taxes_calendar',
          { year: 2026 },
        ),
      ),
    ).toBe(MENSAJE_CAMBIADO_TRIBUTOS);
    expect(
      errorDe(
        await llamar(createAlicanteMcp(servidorMock({ estado: 429 }).fetchImpl), 'taxes_calendar', {
          year: 2026,
        }),
      ),
    ).toBe('El Ayuntamiento pide esperar: la página del calendario recibió demasiadas peticiones.');
  });
});

describe('holidays', () => {
  it('sirve los días inhábiles con su ámbito solo cuando la página lo marca', async () => {
    const parsed = cuerpoInhabiles(
      await llamar(createAlicanteMcp(servidorMock().fetchImpl), 'holidays', {}),
    );
    expect(parsed.consulta).toEqual({ year: null, grep: null, limit: 0 });
    expect(parsed.dias).toHaveLength(12);
    expect(parsed.dias[0]).toEqual({
      id: 'inhabil-2026-01-01',
      fecha: '2026-01-01',
      ambito: null,
      nombre: 'AÑO NUEVO',
    });
    expect(parsed.dias.find((dia) => dia.fecha === '2026-03-19')).toEqual({
      id: 'inhabil-2026-03-19',
      fecha: '2026-03-19',
      ambito: 'autonomico',
      nombre: 'SAN JOSÉ (Fiesta Comunidad)',
    });
    expect(parsed.dias.find((dia) => dia.fecha === '2026-06-24')?.ambito).toBe('local');
    expect(parsed.dias.find((dia) => dia.fecha === '2026-05-01')?.ambito).toBeNull();
    expect(parsed.dias.map((dia) => dia.fecha)).toEqual(
      [...parsed.dias.map((dia) => dia.fecha)].sort(),
    );
    expect(parsed.meta).toMatchObject({
      total: 12,
      aviso: 'años publicados: 2026',
      desde_cache: false,
    });
    expect(parsed.meta.publicado_en).toBeUndefined();
    expect(parsed.atribucion).toMatchObject({ url: INHABILES_URL });
  });

  it('filtra por año, grep y limit; un año no publicado es error con la cobertura', async () => {
    const local = cuerpoInhabiles(
      await llamar(createAlicanteMcp(servidorMock().fetchImpl), 'holidays', {
        year: 2026,
        grep: 'fiesta local',
      }),
    );
    expect(local.dias).toHaveLength(1);
    expect(local.dias[0]?.fecha).toBe('2026-06-24');
    const limitado = cuerpoInhabiles(
      await llamar(createAlicanteMcp(servidorMock().fetchImpl), 'holidays', {
        year: 2026,
        limit: 2,
      }),
    );
    expect(limitado.dias).toHaveLength(2);
    expect(limitado.meta.total).toBe(12);
    expect(
      errorDe(
        await llamar(createAlicanteMcp(servidorMock().fetchImpl), 'holidays', { year: 2027 }),
      ),
    ).toBe(
      'El calendario de días inhábiles publicado no incluye el año 2027: solo tiene publicado el calendario de 2026. No se puede decir si una fecha de ese año es hábil.',
    );
    expect(
      errorDe(await llamar(createAlicanteMcp(servidorMock().fetchImpl), 'holidays', { limit: -1 })),
    ).toBe(
      'El argumento «limit» no admite números negativos: usa un número de resultados positivo, o cero para no limitar.',
    );
  });

  it('usa la caché, falla offline sin datos y rechaza formas cambiadas o truncadas', async () => {
    const { fetchImpl, llamadas } = servidorMock();
    const servidor = createAlicanteMcp(fetchImpl);
    const primera = cuerpoInhabiles(await llamar(servidor, 'holidays', {}));
    const segunda = cuerpoInhabiles(await llamar(servidor, 'holidays', {}));
    expect(primera.meta.desde_cache).toBe(false);
    expect(segunda.meta.desde_cache).toBe(true);
    expect(llamadas).toEqual([INHABILES_URL]);
    expect(
      errorDe(
        await llamar(createAlicanteMcp(servidorMock().fetchImpl), 'holidays', { offline: true }),
      ),
    ).toBe('El modo sin red no tiene datos del calendario de días inhábiles en caché.');

    expect(
      errorDe(
        await llamar(
          createAlicanteMcp(servidorMock({ inhabiles: inhabiles.slice(0, -20) }).fetchImpl),
          'holidays',
          {},
        ),
      ),
    ).toBe(MENSAJE_CAMBIADO_HABILES);
    const sinDosPuntos = inhabiles.replace(
      '<strong>1 de enero de 2026</strong>: AÑO NUEVO',
      '<strong>1 de enero de 2026</strong> AÑO NUEVO',
    );
    expect(
      errorDe(
        await llamar(
          createAlicanteMcp(servidorMock({ inhabiles: sinDosPuntos }).fetchImpl),
          'holidays',
          {},
        ),
      ),
    ).toBe(MENSAJE_CAMBIADO_HABILES);
    const fechaImposible = inhabiles.replace(
      '<strong>1 de enero de 2026</strong>',
      '<strong>30 de febrero de 2026</strong>',
    );
    expect(
      errorDe(
        await llamar(
          createAlicanteMcp(servidorMock({ inhabiles: fechaImposible }).fetchImpl),
          'holidays',
          {},
        ),
      ),
    ).toBe(MENSAJE_CAMBIADO_HABILES);
    const sinAnio = inhabiles.replace('<h3>Año 2026</h3>', '<h3>Otro asunto</h3>');
    expect(
      errorDe(
        await llamar(
          createAlicanteMcp(servidorMock({ inhabiles: sinAnio }).fetchImpl),
          'holidays',
          {},
        ),
      ),
    ).toBe(MENSAJE_CAMBIADO_HABILES);
  });

  it('clasifica los errores de la Sede', async () => {
    expect(
      errorDe(
        await llamar(createAlicanteMcp(servidorMock({ estado: 500 }).fetchImpl), 'holidays', {}),
      ),
    ).toBe('La Sede Electrónica no responde bien ahora mismo.');
    expect(
      errorDe(
        await llamar(
          createAlicanteMcp(servidorMock({ redireccion: 'https://evil.example/x' }).fetchImpl),
          'holidays',
          {},
        ),
      ),
    ).toBe('La consulta se detuvo: la Sede redirigió a un host que este programa no consulta.');
  });
});
