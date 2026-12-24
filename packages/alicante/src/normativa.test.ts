// @vitest-environment node
// Normativa y normativa urbanística del Ayuntamiento de Alicante sin red: las capturas
// recortadas de testdata/ con el fetch mockeado, para regs_list, regs_drafts y
// urban_regs_search, su caché en memoria y los errores de la fuente.
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import {
  createAlicanteMcp,
  type RespuestaNormas,
  type RespuestaProyectos,
  type RespuestaUrbanismo,
} from './index';
import { parsearUrbanismo } from './normativa-parse';

const fixture = (nombre: string) =>
  readFileSync(new URL(`../testdata/${nombre}`, import.meta.url), 'utf8');

const listado = fixture('normativa-listado.html');
const areaHacienda = fixture('normativa-area-hacienda.html');
const iniciativas = fixture('normativa-iniciativas.html');
const urbanismo = fixture('normativa-urbanismo.html');

const LISTADO_URL = 'https://www.alicante.es/es/normativa';
const HACIENDA_URL = 'https://www.alicante.es/es/normativa/hacienda';
const DRAFTS_URL = 'https://w3.alicante.es/ayuntamiento/iniciativas-normativas/';
const URBANISMO_URL = 'https://www.alicante.es/es/contenidos/normativa-urbanistica-municipal';

const AVISO_NORMATIVA =
  'La referencia de publicación (BOP) todavía no se verifica desde el listado: la versión oficial de cada norma es la publicada en el boletín.';
const AVISO_ANIO =
  'El listado del portal no lleva la fecha de publicación de las normas, así que year todavía no puede filtrar: la referencia del BOP llega con el PDF.';
const AVISO_DRAFTS =
  'La fecha que acompaña a la exposición pública es la del anuncio en el BOP, no el fin del periodo de alegaciones, que el listado no publica; las fechas se reproducen tal cual, sin corregir las incoherencias de la fuente, y la versión oficial de cada norma es la publicada en el boletín.';
const AVISO_URBANISMO =
  'La referencia de publicación (BOP) no sale del listado ni de la ficha urbanística: la versión oficial de cada norma es la publicada en el boletín.';
const MENSAJE_CAMBIADO_NORMATIVA =
  'La web del Ayuntamiento ha cambiado: el listado de normativa ya no responde como antes.';
const MENSAJE_CAMBIADO_TIPO =
  'La web del Ayuntamiento ha cambiado: el listado de normativa trae un tipo de norma que esta versión no conoce.';
const MENSAJE_CAMBIADO_DRAFTS =
  'La web del Ayuntamiento ha cambiado: el listado de iniciativas ya no responde como antes.';
const MENSAJE_CAMBIADO_URBANISMO =
  'La web del Ayuntamiento ha cambiado: el listado de normativa urbanística ya no responde como antes.';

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

type Respuestas = {
  listado?: string;
  hacienda?: string;
  drafts?: string;
  urbanismo?: string;
  estado?: number;
};

function servidorMock(respuestas: Respuestas = {}) {
  const llamadas: string[] = [];
  const fetchImpl = vi.fn<typeof fetch>(async (input) => {
    if (typeof input !== 'string') throw new Error('La fuente debe recibir una URL de texto.');
    llamadas.push(input);
    if (respuestas.estado !== undefined) {
      return new Response('x', { status: respuestas.estado });
    }
    if (input === LISTADO_URL) return new Response(respuestas.listado ?? listado, { status: 200 });
    if (input === HACIENDA_URL) {
      return new Response(respuestas.hacienda ?? areaHacienda, { status: 200 });
    }
    if (input === DRAFTS_URL) {
      return new Response(respuestas.drafts ?? iniciativas, { status: 200 });
    }
    if (input === URBANISMO_URL) {
      return new Response(respuestas.urbanismo ?? urbanismo, { status: 200 });
    }
    return new Response('no encontrado', { status: 404 });
  });
  return { fetchImpl, llamadas };
}

function textoCuerpo(resultado: Resultado): string {
  expect(resultado.isError).toBeFalsy();
  expect(textoDe(resultado, 1)).toContain('Fuente: Ayuntamiento de Alicante');
  return textoDe(resultado);
}

function cuerpoNormas(resultado: Resultado): RespuestaNormas {
  return JSON.parse(textoCuerpo(resultado)) as RespuestaNormas;
}

function cuerpoProyectos(resultado: Resultado): RespuestaProyectos {
  return JSON.parse(textoCuerpo(resultado)) as RespuestaProyectos;
}

function cuerpoUrbanismo(resultado: Resultado): RespuestaUrbanismo {
  return JSON.parse(textoCuerpo(resultado)) as RespuestaUrbanismo;
}

describe('Normativa y normativa urbanística de Alicante', () => {
  it('regs_list devuelve el listado con su tipo en dos niveles y los campos ausentes nulos', async () => {
    const { fetchImpl, llamadas } = servidorMock();
    const servidor = createAlicanteMcp(fetchImpl);
    const respuesta = await llamar(servidor, 'regs_list', {});
    const parsed = cuerpoNormas(respuesta);

    expect(parsed.schema_version).toBe(1);
    expect(parsed.consulta).toEqual({ area: null, kind: null, year: null, grep: null, limit: 0 });
    expect(parsed.normas).toHaveLength(4);
    expect(parsed.normas[0]).toEqual({
      id: 'normativa-92',
      url: null,
      titulo: 'Impuesto sobre actividades económicas',
      tipo: 'ordenanza_fiscal',
      subtipo: 'impuesto',
      area: null,
      aprobado_por: null,
      aprobado_en: null,
      boletin: null,
      en_vigor_desde: null,
      pdf_url: null,
      sha256: null,
      articulos: null,
      publicacion_sin_verificar: true,
    });
    expect(parsed.normas[1]).toMatchObject({
      id: 'normativa-90',
      titulo: 'Impuesto sobre bienes inmuebles',
      tipo: 'ordenanza_fiscal',
      subtipo: 'impuesto',
      area: null,
    });
    expect(parsed.normas[2]).toMatchObject({
      id: 'normativa-72',
      tipo: 'ordenanza',
      subtipo: null,
      area: null,
    });
    expect(parsed.normas[3]).toMatchObject({
      id: 'normativa-80',
      tipo: 'reglamento',
      subtipo: null,
      area: null,
    });
    expect(parsed.meta).toMatchObject({
      desde_cache: false,
      total: 4,
      aviso: AVISO_NORMATIVA,
    });
    expect(parsed.atribucion).toMatchObject({
      fuente: 'Ayuntamiento de Alicante',
      url: LISTADO_URL,
    });
    expect(llamadas).toEqual([LISTADO_URL]);
  });

  it('regs_list aplica area, kind, grep, year y limit sobre el orden de la página', async () => {
    const area = cuerpoNormas(
      await llamar(createAlicanteMcp(servidorMock().fetchImpl), 'regs_list', { area: 'hacienda' }),
    );
    expect(area.normas).toHaveLength(2);
    expect(area.normas.every((norma) => norma.area === 'hacienda')).toBe(true);
    expect(area.normas[0]).toMatchObject({
      id: 'normativa-92',
      tipo: 'ordenanza_fiscal',
      subtipo: 'impuesto',
    });
    expect(area.meta.total).toBe(2);
    expect(area.atribucion.url).toBe(HACIENDA_URL);
    expect(area.consulta).toEqual({
      area: 'hacienda',
      kind: null,
      year: null,
      grep: null,
      limit: 0,
    });

    const soloFiscales = cuerpoNormas(
      await llamar(createAlicanteMcp(servidorMock().fetchImpl), 'regs_list', {
        kind: 'ordenanza_fiscal',
      }),
    );
    expect(soloFiscales.normas.map((norma) => norma.id)).toEqual(['normativa-92', 'normativa-90']);

    const soloReglamento = cuerpoNormas(
      await llamar(createAlicanteMcp(servidorMock().fetchImpl), 'regs_list', {
        kind: 'reglamento',
      }),
    );
    expect(soloReglamento.normas.map((norma) => norma.id)).toEqual(['normativa-80']);

    const grep = cuerpoNormas(
      await llamar(createAlicanteMcp(servidorMock().fetchImpl), 'regs_list', { grep: 'BIENES' }),
    );
    expect(grep.normas.map((norma) => norma.id)).toEqual(['normativa-90']);

    const sinRegex = cuerpoNormas(
      await llamar(createAlicanteMcp(servidorMock().fetchImpl), 'regs_list', { grep: 'imp.*s' }),
    );
    expect(sinRegex.normas).toEqual([]);
    expect(sinRegex.meta.total).toBe(0);

    const limitado = cuerpoNormas(
      await llamar(createAlicanteMcp(servidorMock().fetchImpl), 'regs_list', { limit: 1 }),
    );
    expect(limitado.normas).toHaveLength(1);
    expect(limitado.meta.total).toBe(4);

    const anio = cuerpoNormas(
      await llamar(createAlicanteMcp(servidorMock().fetchImpl), 'regs_list', { year: 2025 }),
    );
    expect(anio.normas).toEqual([]);
    expect(anio.meta.total).toBe(0);
    expect(anio.meta.aviso).toBe(`${AVISO_NORMATIVA} ${AVISO_ANIO}`);
  });

  it('regs_list rechaza áreas y tipos desconocidos, números inválidos y argumentos no declarados', async () => {
    const mock = servidorMock();
    const servidor = createAlicanteMcp(mock.fetchImpl);

    const area = await llamar(servidor, 'regs_list', { area: 'no-existe' });
    expect(area.isError).toBe(true);
    expect(textoDe(area)).toContain('no-existe');
    expect(textoDe(area)).toContain('hacienda');
    expect(textoDe(area)).toContain('urbanismo-y-vivienda');

    const kind = await llamar(servidor, 'regs_list', { kind: 'decreto_ley' });
    expect(kind.isError).toBe(true);
    expect(textoDe(kind)).toContain('decreto_ley');
    expect(textoDe(kind)).toContain('ordenanza_fiscal');
    expect(textoDe(kind)).toContain('criterio_urbanistico');
    expect(textoDe(kind)).toContain('otra');

    const anio = await llamar(servidor, 'regs_list', { year: -1 });
    expect(anio.isError).toBe(true);
    expect(textoDe(anio)).toContain('year');

    const limit = await llamar(servidor, 'regs_list', { limit: -2 });
    expect(limit.isError).toBe(true);
    expect(textoDe(limit)).toContain('limit');

    const desconocido = await llamar(servidor, 'regs_list', { tipo: 'ordenanza' });
    expect(desconocido.isError).toBe(true);
    expect(textoDe(desconocido)).toContain('tipo');

    const tipoInvalido = await llamar(servidor, 'regs_list', { year: '2025' });
    expect(tipoInvalido.isError).toBe(true);

    const flotante = await llamar(servidor, 'regs_list', { limit: 1.5 });
    expect(flotante.isError).toBe(true);

    expect(mock.llamadas).toEqual([]);
  });

  it('regs_list avisa de que la web cambió ante un tipo, forma o estado inesperado', async () => {
    const subtipoRaro = listado.replace(
      '<span class="lineage-item lineage-item-level-1">Impuestos</span>',
      '<span class="lineage-item lineage-item-level-1">Desconocido</span>',
    );
    const tipo = await llamar(
      createAlicanteMcp(servidorMock({ listado: subtipoRaro }).fetchImpl),
      'regs_list',
      {},
    );
    expect(tipo.isError).toBe(true);
    expect(textoDe(tipo)).toBe(MENSAJE_CAMBIADO_TIPO);

    const roto = await llamar(
      createAlicanteMcp(servidorMock({ listado: '<html><body>otra cosa</body></html>' }).fetchImpl),
      'regs_list',
      {},
    );
    expect(roto.isError).toBe(true);
    expect(textoDe(roto)).toBe(MENSAJE_CAMBIADO_NORMATIVA);

    const casos: [number, string][] = [
      [403, 'El portal bloqueó la consulta del listado de normativa.'],
      [429, 'El portal pide esperar: el listado de normativa recibió demasiadas peticiones.'],
      [503, 'El portal no responde bien ahora mismo.'],
      [404, MENSAJE_CAMBIADO_NORMATIVA],
    ];
    for (const [estado, mensaje] of casos) {
      const respuesta = await llamar(
        createAlicanteMcp(servidorMock({ estado }).fetchImpl),
        'regs_list',
        {},
      );
      expect(respuesta.isError).toBe(true);
      expect(textoDe(respuesta)).toBe(mensaje);
    }

    const sinRed = vi.fn<typeof fetch>(async () => {
      throw new Error('sin red');
    });
    const red = await llamar(createAlicanteMcp(sinRed), 'regs_list', {});
    expect(red.isError).toBe(true);
    expect(textoDe(red)).toBe('No hay conexión con el portal del Ayuntamiento ahora mismo.');
  });

  it('regs_list cachea por página, refresca y falla honestamente sin caché en modo offline', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-12-10T09:00:00Z'));
      const { fetchImpl, llamadas } = servidorMock();
      const servidor = createAlicanteMcp(fetchImpl);

      const primera = cuerpoNormas(await llamar(servidor, 'regs_list', {}));
      expect(primera.meta).toMatchObject({ desde_cache: false, edad_segundos: 0 });
      vi.setSystemTime(new Date('2026-12-10T09:00:30Z'));
      const segunda = cuerpoNormas(await llamar(servidor, 'regs_list', { kind: 'reglamento' }));
      expect(segunda.meta).toMatchObject({ desde_cache: true, edad_segundos: 30 });
      expect(llamadas.filter((url) => url === LISTADO_URL)).toHaveLength(1);

      const offline = cuerpoNormas(
        await llamar(servidor, 'regs_list', { offline: true, kind: 'reglamento' }),
      );
      expect(offline.meta.desde_cache).toBe(true);
      expect(offline.normas.map((norma) => norma.id)).toEqual(['normativa-80']);
      expect(llamadas.filter((url) => url === LISTADO_URL)).toHaveLength(1);

      const area = cuerpoNormas(await llamar(servidor, 'regs_list', { area: 'hacienda' }));
      expect(area.meta.desde_cache).toBe(false);
      expect(llamadas).toContain(HACIENDA_URL);

      const refrescada = cuerpoNormas(await llamar(servidor, 'regs_list', { refresh: true }));
      expect(refrescada.meta.desde_cache).toBe(false);
      expect(llamadas.filter((url) => url === LISTADO_URL)).toHaveLength(2);

      const sinCache = await llamar(createAlicanteMcp(servidorMock().fetchImpl), 'regs_list', {
        offline: true,
      });
      expect(sinCache.isError).toBe(true);
      expect(textoDe(sinCache)).toBe(
        'El modo sin red no tiene datos del listado de normativa en caché.',
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it('regs_drafts mapea fases, plazo, enlace y el id estable de las iniciativas', async () => {
    const { fetchImpl, llamadas } = servidorMock();
    const parsed = cuerpoProyectos(await llamar(createAlicanteMcp(fetchImpl), 'regs_drafts', {}));

    expect(parsed.schema_version).toBe(1);
    expect(parsed.consulta).toEqual({ refresh: false, offline: false });
    expect(parsed.proyectos).toHaveLength(4);
    expect(parsed.proyectos[0]).toEqual({
      id: 'proyecto-modificacion-del-reglamento-organico-por-el-que-se-regula-el-tribunal-economico-administrativo-municipal-asi-como-el-procedimiento-para-la-resolucion-de-las-reclamaciones-economico-administrativas-2019-10-31',
      titulo:
        'Modificación del Reglamento Orgánico por el que se regula el Tribunal Económico Administrativo Municipal, así como el procedimiento para la resolución de las reclamaciones económico administrativas',
      fase: 'aprobacion_definitiva',
      plazo: '2019-11-05',
      url: 'http://www.dip-alicante.es/bop2/pdftotal/2019/12/24_244/2019_013679.pdf',
    });
    expect(parsed.proyectos[1]).toMatchObject({
      titulo:
        'Quinta modificación de la Ordenanza reguladora del Procedimiento para el otorgamiento de Licencias Urbanísticas y Ambientales y figuras afines',
      fase: 'aprobacion_definitiva',
      plazo: null,
      url: 'http://www.dip-alicante.es/bop2/pdftotal/2020/08/07_149/2020_006820.pdf',
    });
    expect(parsed.proyectos[1]?.id.endsWith('-2020-04-30')).toBe(true);
    expect(parsed.proyectos[2]).toMatchObject({
      titulo:
        'Reglamento de Organización y Funcionamiento del Consejo Local de Protección Animal de Alicante',
      fase: 'exposicion_publica',
      plazo: '2018-08-13',
      url: 'http://www.dip-alicante.es/bop2/pdftotal/2018/08/13_154/2018_008252.pdf',
    });
    expect(parsed.proyectos[2]?.id.endsWith('-2018-07-26')).toBe(true);
    expect(parsed.proyectos[3]).toMatchObject({
      titulo:
        'Modificación de los Estatutos de la Agencia Local de Desarrollo Económico y Social de Alicante',
      fase: 'aprobacion_definitiva',
      plazo: '2026-04-10',
      url: 'http://www.dip-alicante.es/bop2/pdftotal/2026/04/10_67/2026_002378.pdf',
    });
    expect(parsed.proyectos[3]?.id.endsWith('-2026-03-26')).toBe(true);
    expect(parsed.meta).toMatchObject({
      desde_cache: false,
      total: 4,
      aviso: AVISO_DRAFTS,
    });
    expect(parsed.atribucion.url).toBe(DRAFTS_URL);
    expect(llamadas).toEqual([DRAFTS_URL]);
  });

  it('regs_drafts cuenta las iniciativas sin fases y avisa sin inventar un proyecto', async () => {
    const sinFases = iniciativas.replace(/<p\s+class="[\s\S]*?<\/p>/g, '');
    const parsed = cuerpoProyectos(
      await llamar(
        createAlicanteMcp(servidorMock({ drafts: sinFases }).fetchImpl),
        'regs_drafts',
        {},
      ),
    );
    expect(parsed.proyectos).toEqual([]);
    expect(parsed.meta.total).toBe(0);
    expect(parsed.meta.aviso).toBe(
      `${AVISO_DRAFTS} 4 iniciativas del listado no publican ninguna fase todavía, así que no se muestran.`,
    );
  });

  it('regs_drafts reporta como web cambiada las fases desconocidas, ids repetidos y enlaces ausentes', async () => {
    const faseRara = iniciativas.replace(
      'class="aprobacion_inicial col-12 col-md-6"',
      'class="consulta_publica col-12 col-md-6"',
    );
    const fase = await llamar(
      createAlicanteMcp(servidorMock({ drafts: faseRara }).fetchImpl),
      'regs_drafts',
      {},
    );
    expect(fase.isError).toBe(true);
    expect(textoDe(fase)).toBe(MENSAJE_CAMBIADO_DRAFTS);

    const fila = /<li\b[^>]*>[\s\S]*?<\/li>/.exec(iniciativas)?.[0] ?? '';
    const duplicada = iniciativas.replace(fila, `${fila}\n${fila}`);
    const repetida = await llamar(
      createAlicanteMcp(servidorMock({ drafts: duplicada }).fetchImpl),
      'regs_drafts',
      {},
    );
    expect(repetida.isError).toBe(true);
    expect(textoDe(repetida)).toBe(MENSAJE_CAMBIADO_DRAFTS);

    const sinEnlaces = iniciativas.replaceAll('href="', 'data-url="');
    const enlace = await llamar(
      createAlicanteMcp(servidorMock({ drafts: sinEnlaces }).fetchImpl),
      'regs_drafts',
      {},
    );
    expect(enlace.isError).toBe(true);
    expect(textoDe(enlace)).toBe(MENSAJE_CAMBIADO_DRAFTS);

    const roto = await llamar(
      createAlicanteMcp(servidorMock({ drafts: '<html><body>otra cosa</body></html>' }).fetchImpl),
      'regs_drafts',
      {},
    );
    expect(roto.isError).toBe(true);
    expect(textoDe(roto)).toBe(MENSAJE_CAMBIADO_DRAFTS);

    const bloqueado = await llamar(
      createAlicanteMcp(servidorMock({ estado: 429 }).fetchImpl),
      'regs_drafts',
      {},
    );
    expect(bloqueado.isError).toBe(true);
    expect(textoDe(bloqueado)).toBe(
      'El portal pide esperar: el listado de iniciativas recibió demasiadas peticiones.',
    );
  });

  it('regs_drafts usa la caché en memoria de una hora y el modo offline sin red', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-12-10T09:00:00Z'));
      const { fetchImpl, llamadas } = servidorMock();
      const servidor = createAlicanteMcp(fetchImpl);
      const primera = cuerpoProyectos(await llamar(servidor, 'regs_drafts', {}));
      expect(primera.meta).toMatchObject({ desde_cache: false, edad_segundos: 0 });
      vi.setSystemTime(new Date('2026-12-10T09:30:00Z'));
      const segunda = cuerpoProyectos(await llamar(servidor, 'regs_drafts', {}));
      expect(segunda.meta).toMatchObject({ desde_cache: true, edad_segundos: 1800 });
      expect(llamadas.filter((url) => url === DRAFTS_URL)).toHaveLength(1);

      vi.setSystemTime(new Date('2026-12-10T10:30:00Z'));
      const offline = cuerpoProyectos(await llamar(servidor, 'regs_drafts', { offline: true }));
      expect(offline.meta).toMatchObject({ desde_cache: true, edad_segundos: 5400 });
      expect(llamadas.filter((url) => url === DRAFTS_URL)).toHaveLength(1);

      const refrescada = cuerpoProyectos(await llamar(servidor, 'regs_drafts', { refresh: true }));
      expect(refrescada.meta.desde_cache).toBe(false);
      expect(llamadas.filter((url) => url === DRAFTS_URL)).toHaveLength(2);

      const sinCache = await llamar(createAlicanteMcp(servidorMock().fetchImpl), 'regs_drafts', {
        offline: true,
      });
      expect(sinCache.isError).toBe(true);
      expect(textoDe(sinCache)).toBe(
        'El modo sin red no tiene datos del listado de iniciativas en caché.',
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it('urban_regs_search devuelve la página de contenidos con sus tres tipos y sus filtros', async () => {
    const { fetchImpl, llamadas } = servidorMock();
    const parsed = cuerpoUrbanismo(
      await llamar(createAlicanteMcp(fetchImpl), 'urban_regs_search', {}),
    );
    expect(parsed.schema_version).toBe(1);
    expect(parsed.consulta).toEqual({ kind: null, grep: null, limit: 0 });
    expect(parsed.normas).toHaveLength(4);
    expect(parsed.normas[0]).toEqual({
      id: 'urban-bases-rehabilitacion-del-patrimonio-edilicio',
      url: 'https://www.alicante.es/es/normativa/bases-rehabilitacion-del-patrimonio-edilicio',
      titulo:
        'Bases reguladoras de medidas de fomento para la rehabilitación del patrimonio edilicio.',
      tipo: 'ordenanza',
      subtipo: null,
      area: null,
      aprobado_por: null,
      aprobado_en: null,
      boletin: null,
      en_vigor_desde: null,
      pdf_url: null,
      sha256: null,
      articulos: null,
      publicacion_sin_verificar: true,
    });
    expect(parsed.normas[1]).toMatchObject({
      id: 'urban-ordenanza-reguladora-del-regimen-funcionamiento-entidades-colaboradoras-administracion',
      titulo:
        'Ordenanza régimen y funcionamiento de las entidades colaboradoras de la Administración Municipal en la verificación de las actuaciones urbanísticas',
      tipo: 'ordenanza',
    });
    expect(parsed.normas[2]).toMatchObject({
      id: 'urban-instruccion-22017-definicion-del-concepto-patio-ingles',
      titulo: 'Instrucción 2/2017. Definición del concepto "patio inglés"',
      tipo: 'instruccion',
    });
    expect(parsed.normas[3]).toMatchObject({
      id: 'urban-criterio-interpretacion-referente-areas-normativa-anterior',
      titulo: 'Criterio de interpretación sobre "Áreas de normativa anterior"',
      tipo: 'criterio_urbanistico',
    });
    expect(parsed.meta).toMatchObject({
      desde_cache: false,
      total: 4,
      aviso: AVISO_URBANISMO,
    });
    expect(parsed.atribucion.url).toBe(URBANISMO_URL);
    expect(llamadas).toEqual([URBANISMO_URL]);

    const instrucciones = cuerpoUrbanismo(
      await llamar(createAlicanteMcp(servidorMock().fetchImpl), 'urban_regs_search', {
        kind: 'instruccion',
      }),
    );
    expect(instrucciones.normas.map((norma) => norma.tipo)).toEqual(['instruccion']);

    const grep = cuerpoUrbanismo(
      await llamar(createAlicanteMcp(servidorMock().fetchImpl), 'urban_regs_search', {
        grep: 'PATIO',
      }),
    );
    expect(grep.normas).toHaveLength(1);
    expect(grep.normas[0]?.id).toBe('urban-instruccion-22017-definicion-del-concepto-patio-ingles');

    const limitado = cuerpoUrbanismo(
      await llamar(createAlicanteMcp(servidorMock().fetchImpl), 'urban_regs_search', {
        limit: 2,
      }),
    );
    expect(limitado.normas).toHaveLength(2);
    expect(limitado.meta.total).toBe(4);
  });

  it('urban_regs_search rechaza tipos desconocidos y argumentos no declarados, y avisa si la web cambió', async () => {
    const mock = servidorMock();
    const servidor = createAlicanteMcp(mock.fetchImpl);
    const kind = await llamar(servidor, 'urban_regs_search', { kind: 'reglamento' });
    expect(kind.isError).toBe(true);
    expect(textoDe(kind)).toContain('reglamento');
    expect(textoDe(kind)).toContain('ordenanza');
    expect(textoDe(kind)).toContain('instruccion');
    expect(textoDe(kind)).toContain('criterio_urbanistico');

    const limit = await llamar(servidor, 'urban_regs_search', { limit: -1 });
    expect(limit.isError).toBe(true);
    expect(textoDe(limit)).toContain('limit');

    const offline = await llamar(servidor, 'urban_regs_search', { offline: true });
    expect(offline.isError).toBe(true);
    expect(textoDe(offline)).toContain('offline');

    const invalido = await llamar(servidor, 'urban_regs_search', { kind: 3 });
    expect(invalido.isError).toBe(true);
    expect(mock.llamadas).toEqual([]);

    const seccion = urbanismo.replace('<h2>Instrucciones</h2>', '<h2>Novedades</h2>');
    const cambiada = await llamar(
      createAlicanteMcp(servidorMock({ urbanismo: seccion }).fetchImpl),
      'urban_regs_search',
      {},
    );
    expect(cambiada.isError).toBe(true);
    expect(textoDe(cambiada)).toBe(MENSAJE_CAMBIADO_URBANISMO);

    const roto = urbanismo.replace('field-name-body', 'field-name-otro');
    const forma = await llamar(
      createAlicanteMcp(servidorMock({ urbanismo: roto }).fetchImpl),
      'urban_regs_search',
      {},
    );
    expect(forma.isError).toBe(true);
    expect(textoDe(forma)).toBe(MENSAJE_CAMBIADO_URBANISMO);
  });

  it('urban_regs_search cachea el listado y refresh lo salta', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-12-10T09:00:00Z'));
      const { fetchImpl, llamadas } = servidorMock();
      const servidor = createAlicanteMcp(fetchImpl);
      const primera = cuerpoUrbanismo(await llamar(servidor, 'urban_regs_search', {}));
      expect(primera.meta.desde_cache).toBe(false);
      vi.setSystemTime(new Date('2026-12-10T09:00:20Z'));
      const segunda = cuerpoUrbanismo(
        await llamar(servidor, 'urban_regs_search', { kind: 'ordenanza' }),
      );
      expect(segunda.meta).toMatchObject({ desde_cache: true, edad_segundos: 20 });
      expect(llamadas.filter((url) => url === URBANISMO_URL)).toHaveLength(1);
      const refrescada = cuerpoUrbanismo(
        await llamar(servidor, 'urban_regs_search', { refresh: true }),
      );
      expect(refrescada.meta.desde_cache).toBe(false);
      expect(llamadas.filter((url) => url === URBANISMO_URL)).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('regs_drafts rechaza argumentos no declarados y de tipo inválido', async () => {
    const mock = servidorMock();
    const servidor = createAlicanteMcp(mock.fetchImpl);
    const desconocido = await llamar(servidor, 'regs_drafts', { limit: 1 });
    expect(desconocido.isError).toBe(true);
    expect(textoDe(desconocido)).toContain('limit');
    const tipo = await llamar(servidor, 'regs_drafts', { refresh: 'si' });
    expect(tipo.isError).toBe(true);
    expect(mock.llamadas).toEqual([]);
  });

  it('regs_list offline sirve la caché caducada sin volver a consultar la fuente', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-12-10T09:00:00Z'));
      const mock = servidorMock();
      const servidor = createAlicanteMcp(mock.fetchImpl);
      expect((await llamar(servidor, 'regs_list', {})).isError).toBeFalsy();
      vi.setSystemTime(new Date('2026-12-12T09:00:00Z'));
      const offline = await llamar(servidor, 'regs_list', { offline: true });
      expect(cuerpoNormas(offline).normas).toHaveLength(4);
      expect(mock.llamadas.filter((url) => url === LISTADO_URL)).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('regs_list detiene una redirección a un servidor ajeno al portal', async () => {
    const fetchImpl = vi.fn<typeof fetch>(
      async (_input: RequestInfo | URL, _init?: RequestInit) =>
        new Response('', { status: 302, headers: { location: 'https://evil.example/x' } }),
    );
    const respuesta = await llamar(createAlicanteMcp(fetchImpl), 'regs_list', {});
    expect(respuesta.isError).toBe(true);
    expect(textoDe(respuesta)).toContain(
      'El listado de normativa lleva a un servidor ajeno al portal: la consulta se ha detenido antes de salir.',
    );
  });

  it('urban_regs_search clasifica como bloqueo una página anti-bot que llega con un 200', async () => {
    const fetchImpl = vi.fn<typeof fetch>(
      async () =>
        new Response('<html><title>Just a moment...</title></html>', {
          status: 200,
          headers: { server: 'cloudflare' },
        }),
    );
    const respuesta = await llamar(createAlicanteMcp(fetchImpl), 'urban_regs_search', {});
    expect(respuesta.isError).toBe(true);
    expect(textoDe(respuesta)).toContain('El portal bloqueó la consulta');
  });

  it('el urbanismo rechaza una fila con dos fichas distintas', () => {
    const html = urbanismo.replace('</li>', '<a href="/es/normativa/otra-ficha">otra</a></li>');
    expect(() => parsearUrbanismo(html)).toThrow(MENSAJE_CAMBIADO_URBANISMO);
  });
});
