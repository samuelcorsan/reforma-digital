// Servidor MCP del Boletín Oficial de Castilla y León: el sumario de cada número (desde el
// 2020-01-02) y la búsqueda de disposiciones por título, organismo, rango y fechas, con el enlace
// al texto oficial. Solo metadatos y enlaces: los documentos no se descargan, porque el robots.txt
// del BOCYL prohíbe rastrearlos.
import { z } from 'zod';
import { READ_ONLY_EXTERNAL, matches, run, server, SourceError, words, type Fetch } from './comun';

const BASE =
  'https://analisis.datosabiertos.jcyl.es/api/explore/v2.1/catalog/datasets/bocyl/records';
const INICIO = '2020-01-02';
// La API devuelve como máximo 100 filas por consulta, también con limit=-1.
const TAMANO_PAGINA = 100;
// Tope defensivo por día (20 páginas, 2.000 disposiciones): el máximo real es muy inferior.
const MAX_PAGINAS = 20;
const SOURCE =
  'Fuente: Junta de Castilla y León, Boletín Oficial de Castilla y León (bocyl.jcyl.es), portal de datos abiertos, licencia CC BY 4.0. El texto con valor jurídico es el publicado en el BOCYL.';

const RANGOS = [
  'RESOLUCIÓN',
  'INFORMACIÓN',
  'ORDEN',
  'ANUNCIO',
  'ACUERDO',
  'EXTRACTO',
  'OTROS',
  'EDICTO',
  'DECRETO',
  'LEY',
  'DECRETO-LEY',
  'CIRCULAR',
  'REAL DECRETO',
  'INSTRUCCIÓN',
] as const;

const INSTRUCTIONS = `El Boletín Oficial de Castilla y León (BOCYL) publica cada día las disposiciones de la Junta, del Estado, de la administración local, de la administración de justicia y otros anuncios; sábados y domingos no hay número. Este servidor da los metadatos y los enlaces al texto oficial de lo publicado desde el 2020-01-02.
- sumario_bocyl da las disposiciones de un número por su fecha, y filtra por sección (I Comunidad de Castilla y León, II Estado y otras comunidades autónomas, III Administración local, IV Administración de justicia, V Otros anuncios) o por palabras que deban aparecer en el título.
- buscar_bocyl busca por palabras del título, organismo, rango y rango de fechas, y devuelve los resultados paginados con el total. En el título compara palabras enteras, sin distinguir tildes ni mayúsculas: «oposicion» encuentra «oposición», pero «oposiciones» no.
- Las fechas van en AAAA-MM-DD. Cada respuesta dice hasta qué fecha está cargado el dataset: un número nuevo tarda unas horas en aparecer, y si pides uno más nuevo lo dirá con la fecha del último cargado.
- Cita siempre el número oficial de la disposición y su enlace.
${SOURCE}`;

const palabrasDelTitulo = z
  .string()
  .max(200)
  .optional()
  .describe(
    'Palabras que deben aparecer en el título (máximo 5), sin distinguir tildes ni mayúsculas.',
  );

const entradaSumario = z.object({
  fecha: z.iso.date().describe('Fecha del número, AAAA-MM-DD.'),
  seccion: z
    .enum(['I', 'II', 'III', 'IV', 'V'])
    .optional()
    .describe(
      'Sección del sumario: I Comunidad de Castilla y León, II Estado y otras comunidades autónomas, III Administración local, IV Administración de justicia, V Otros anuncios.',
    ),
  q: palabrasDelTitulo,
});

const entradaBusqueda = z.object({
  q: palabrasDelTitulo,
  organismo: z
    .string()
    .max(120)
    .optional()
    .describe(
      'Todo o parte del nombre del organismo emisor, por ejemplo «Consejería de Educación».',
    ),
  rango: z
    .enum(RANGOS)
    .optional()
    .describe(`Tipo de disposición, exacto y en mayúsculas: ${RANGOS.join(', ')}.`),
  desde: z.iso.date().optional().describe('Fecha de publicación mínima, AAAA-MM-DD.'),
  hasta: z.iso.date().optional().describe('Fecha de publicación máxima, AAAA-MM-DD.'),
  pagina: z.number().int().min(1).default(1).describe('Página de resultados, empezando por 1.'),
  limite: z.number().int().min(1).max(50).default(20).describe('Resultados por página (20).'),
});

// Los campos que la fuente deja vacíos llegan como texto vacío o null: salen como null.
const texto = z
  .string()
  .nullable()
  .transform((v) => (v === '' ? null : v));

const registro = z.object({
  no_edicion: z.string(),
  fecha_publicacion: z.iso.date(),
  seccion: z.string(),
  subseccion: texto,
  apartado: texto,
  organismo: texto,
  suborganismo: texto,
  rango: texto,
  no_oficial: texto,
  fecha_disposicion: z.iso.date().nullable(),
  titulo: z.string(),
  pagina_inicial: z.number().nullable(),
  pagina_final: z.number(),
  enlace_fichero_pdf: z.string(),
  enlace_fichero_xml: z.string(),
  enlace_fichero_html: z.string(),
});
const conRegistros = z.object({ total_count: z.number(), results: z.array(registro) });
const conFrescura = z.object({
  total_count: z.number(),
  results: z.array(z.object({ fecha_publicacion: z.iso.date(), no_edicion: z.string() })),
});

// El dataset se rehace a lo largo del día: una consulta vale 10 minutos y la frescura 5.
const TTL_CONSULTA = 10 * 60 * 1000;
const TTL_FRESCURA = 5 * 60 * 1000;
type Cache = Map<string, { at: number; data: Promise<unknown> }>;

const ilegible = () =>
  new SourceError('La fuente respondió algo que no se puede leer. Prueba más tarde.');

async function pedir<T extends z.ZodType>(
  fetchImpl: Fetch,
  cache: Cache,
  ttl: number,
  params: Record<string, string | undefined>,
  schema: T,
): Promise<z.output<T>> {
  const query = new URLSearchParams();
  for (const [clave, valor] of Object.entries(params))
    if (valor !== undefined) query.set(clave, valor);
  const url = `${BASE}?${query}`;
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < ttl) return hit.data as z.output<T>;
  const data = descargar(fetchImpl, url, schema);
  if (cache.size >= 500) cache.clear();
  cache.set(url, { at: Date.now(), data });
  data.catch(() => cache.delete(url));
  return data;
}

/**
 * Lee todas las páginas de una consulta: la API corta en 100 filas aunque se pida `limit=-1`, así
 * que se pide página a página hasta `total_count` (con un tope defensivo y aviso si se alcanza).
 */
async function pedirPaginas(fetchImpl: Fetch, cache: Cache, base: Record<string, string>) {
  const pagina = (offset: number) =>
    pedir(
      fetchImpl,
      cache,
      TTL_CONSULTA,
      { ...base, limit: String(TAMANO_PAGINA), offset: String(offset) },
      conRegistros,
    );
  const primera = await pagina(0);
  const paginas = Math.ceil(primera.total_count / TAMANO_PAGINA);
  const leidas = Math.min(paginas, MAX_PAGINAS);
  const resto = await Promise.all(
    Array.from({ length: Math.max(0, leidas - 1) }, (_, i) => pagina((i + 1) * TAMANO_PAGINA)),
  );
  return {
    total: primera.total_count,
    registros: [primera, ...resto].flatMap((p) => p.results),
    truncado: paginas > MAX_PAGINAS,
  };
}

async function descargar<T extends z.ZodType>(fetchImpl: Fetch, url: string, schema: T) {
  let response: Response;
  try {
    response = await fetchImpl(url, {
      headers: { Accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new SourceError('La fuente no responde. Prueba más tarde.');
  }
  if (response.status === 429)
    throw new SourceError('Demasiadas consultas seguidas. Espera unos segundos.', 429);
  if (!response.ok)
    throw new SourceError(`La fuente respondió ${response.status}.`, response.status);
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw ilegible();
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw ilegible();
  return parsed.data;
}

/** La fecha del último número cargado en el dataset: la única referencia temporal del servidor. */
async function ultimaFecha(fetchImpl: Fetch, cache: Cache) {
  const frescura = await pedir(
    fetchImpl,
    cache,
    TTL_FRESCURA,
    { order_by: 'fecha_publicacion desc', limit: '1', select: 'fecha_publicacion,no_edicion' },
    conFrescura,
  );
  const [ultima] = frescura.results;
  if (!ultima) throw ilegible();
  return ultima.fecha_publicacion;
}

// La fuente no permite escapar comillas ni comodines en los `like`: se quitan antes de montar la
// consulta, se recorta y se colapsan los espacios.
const limpiar = (valor: string) =>
  valor
    .replace(/['"%_\\]/g, '')
    .slice(0, 200)
    .replace(/\s+/g, ' ')
    .trim();

/** Las palabras del título a buscar, como máximo cinco. */
const palabras = (q: string | undefined) => words(limpiar(q ?? '')).slice(0, 5);

/** Solo enlaces al boletín oficial; el dataset los trae en http y el propio BOCYL sirve en https. */
function enlace(valor: string) {
  const url = URL.parse(valor);
  if (
    !url ||
    url.hostname !== 'bocyl.jcyl.es' ||
    url.port !== '' ||
    url.username !== '' ||
    url.password !== '' ||
    (url.protocol !== 'http:' && url.protocol !== 'https:')
  )
    return null;
  url.protocol = 'https:';
  return url.toString();
}

function disposicion(r: z.output<typeof registro>) {
  return {
    seccion: r.seccion,
    subseccion: r.subseccion,
    apartado: r.apartado,
    organismo: r.organismo,
    suborganismo: r.suborganismo,
    rango: r.rango,
    numero_oficial: r.no_oficial,
    fecha_disposicion: r.fecha_disposicion,
    titulo: r.titulo,
    pagina_inicial: r.pagina_inicial,
    pagina_final: r.pagina_final,
    enlaces: {
      pdf: enlace(r.enlace_fichero_pdf),
      xml: enlace(r.enlace_fichero_xml),
      html: enlace(r.enlace_fichero_html),
    },
  };
}

export function createBocylMcp(fetchImpl: Fetch = fetch) {
  const consultas: Cache = new Map();
  const frescura: Cache = new Map();
  return server({ name: 'reforma-digital-bocyl', title: 'BOCYL' }, INSTRUCTIONS, (s) => {
    s.registerTool(
      'sumario_bocyl',
      {
        title: 'Sumario de un número del BOCYL',
        description:
          'Las disposiciones publicadas en el número del BOCYL de una fecha (AAAA-MM-DD), ordenadas por página, con su sección (I Comunidad de Castilla y León, II Estado y otras comunidades autónomas, III Administración local, IV Administración de justicia, V Otros anuncios) y el enlace al texto oficial. Filtra por sección o por palabras del título. Sábados y domingos no hay número.',
        inputSchema: entradaSumario,
        annotations: READ_ONLY_EXTERNAL,
      },
      ({ fecha, seccion, q }) =>
        run(SOURCE, async () => {
          if (fecha < INICIO)
            throw new SourceError(
              `El dataset empieza el ${INICIO}: no hay BOCYL anterior a esa fecha.`,
            );
          const busca = palabras(q);
          const [dia, cargado] = await Promise.all([
            pedirPaginas(fetchImpl, consultas, {
              where: `fecha_publicacion=date'${fecha}'`,
              order_by: 'pagina_inicial,enlace_fichero_html',
            }),
            ultimaFecha(fetchImpl, frescura),
          ]);
          const encontradas = dia.registros.filter(
            (r) => (!seccion || r.seccion.startsWith(`${seccion}. `)) && matches(r.titulo, busca),
          );
          return {
            fecha,
            numero: dia.registros[0]?.no_edicion ?? null,
            dataset_actualizado_hasta: cargado,
            total: encontradas.length,
            disposiciones: encontradas.map((r) => ({ numero: r.no_edicion, ...disposicion(r) })),
            nota:
              dia.registros.length === 0
                ? fecha > cargado
                  ? `El número del ${fecha} aún no está cargado en el dataset (va con algunas horas de retraso). El último número cargado es del ${cargado}.`
                  : 'No hubo BOCYL ese día (no se publica sábados ni domingos).'
                : undefined,
            ...(dia.truncado
              ? {
                  aviso: `El BOCYL del ${fecha} tiene ${dia.total} disposiciones, pero solo se han leído ${dia.registros.length} (tope de ${MAX_PAGINAS} páginas de ${TAMANO_PAGINA}): el total y los filtros se refieren a esas.`,
                }
              : {}),
          };
        }),
    );
    s.registerTool(
      'buscar_bocyl',
      {
        title: 'Buscar disposiciones en el BOCYL',
        description: `Disposiciones del BOCYL por palabras del título, organismo, rango (${RANGOS.join(', ')}) y rango de fechas (AAAA-MM-DD), paginadas y con el total. Las palabras del título se comparan enteras y sin distinguir tildes ni mayúsculas: «oposiciones» no encuentra «oposición»; usa el singular o la raíz. Devuelve metadatos y enlaces al texto oficial, no el texto.`,
        inputSchema: entradaBusqueda,
        annotations: READ_ONLY_EXTERNAL,
      },
      ({ q, organismo, rango, desde, hasta, pagina, limite }) =>
        run(SOURCE, async () => {
          const busca = palabras(q);
          const organismoLimpio = organismo && limpiar(organismo);
          if (!busca.length && !organismoLimpio && !rango && !desde && !hasta)
            throw new SourceError(
              'Indica al menos qué buscar: palabras del título, organismo, rango o fechas.',
            );
          if (desde && hasta && desde > hasta)
            throw new SourceError('La fecha inicial debe ser anterior o igual a la final.');
          if (hasta && hasta < INICIO)
            throw new SourceError(
              `El dataset empieza el ${INICIO}: no hay BOCYL anterior a esa fecha.`,
            );
          const inicio = desde && desde < INICIO ? INICIO : desde;
          const filtros = [
            ...busca.map((p) => `titulo like '%${p}%'`),
            ...(organismoLimpio ? [`organismo like '%${organismoLimpio}%'`] : []),
            ...(rango ? [`rango = '${rango}'`] : []),
            ...(inicio ? [`fecha_publicacion >= date'${inicio}'`] : []),
            ...(hasta ? [`fecha_publicacion <= date'${hasta}'`] : []),
          ];
          const [resultado, cargado] = await Promise.all([
            pedir(
              fetchImpl,
              consultas,
              TTL_CONSULTA,
              {
                where: filtros.join(' and '),
                order_by: 'fecha_publicacion desc,pagina_inicial',
                limit: String(limite),
                offset: String((pagina - 1) * limite),
              },
              conRegistros,
            ),
            ultimaFecha(fetchImpl, frescura),
          ]);
          return {
            pagina,
            limite,
            total: resultado.total_count,
            paginas: Math.ceil(resultado.total_count / limite),
            dataset_actualizado_hasta: cargado,
            resultados: resultado.results.map(disposicion),
          };
        }),
    );
  });
}
