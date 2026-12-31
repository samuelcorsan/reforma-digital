// Servidor MCP de los datos abiertos de la Junta de Castilla y León (tanda 1): paro, afiliación
// y contratos por provincia, calidad del aire de hoy y ofertas de empleo del ECYL. Solo consultas
// puntuales a la API pública documentada: no se rastrea el portal ni se descargan documentos.
import { z } from 'zod';
import {
  decode,
  fold,
  READ_ONLY_EXTERNAL,
  run,
  server,
  SourceError,
  words,
  type Fetch,
} from './comun';

const BASE = 'https://analisis.datosabiertos.jcyl.es/api/explore/v2.1/catalog/datasets';
const SOURCE =
  'Fuente de los datos: Junta de Castilla y León, portal de datos abiertos, licencia CC BY 4.0. Los niveles del aire y las ofertas pueden cambiar: consulta siempre el enlace oficial.';

const INSTRUCTIONS = `Datos abiertos de la Junta de Castilla y León, con licencia CC BY 4.0.
- paro_provincia, afiliacion_provincia y contratos_provincia dan la serie mensual de una provincia, con su último dato y el periodo al que corresponde. Las fechas van en AAAA-MM-DD. Si un mes no tiene registro, no se inventa un cero.
- aire_hoy da las mediciones de hoy por provincia o por estación, con su hora y el contaminante.
- buscar_ofertas_empleo busca ofertas del ECYL por palabras del título y provincia, y devuelve el enlace oficial para contactar. Las descripciones se entregan sin HTML ni teléfonos.
- Cada respuesta dice hasta qué fecha está cargado el conjunto. Cita siempre la fuente: Junta de Castilla y León.
${SOURCE}`;

const provincia = z
  .string()
  .max(60)
  .describe('Nombre de la provincia, por ejemplo «Zamora» o «Burgos».');

// El portal guarda los territorios con un código oficial. Se filtra por código para que «León»
// no arrastre también la fila de toda la comunidad («Castilla León»).
const TERRITORIOS = [
  { codigo: '05', nombre: 'Ávila' },
  { codigo: '09', nombre: 'Burgos' },
  { codigo: '24', nombre: 'León' },
  { codigo: '34', nombre: 'Palencia' },
  { codigo: '37', nombre: 'Salamanca' },
  { codigo: '40', nombre: 'Segovia' },
  { codigo: '42', nombre: 'Soria' },
  { codigo: '47', nombre: 'Valladolid' },
  { codigo: '49', nombre: 'Zamora' },
] as const;
const COMUNIDAD = { codigo: '07', nombre: 'Castilla y León' } as const;

const normalizar = (valor: string) =>
  valor
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

function territorio(nombre: string) {
  const clave = normalizar(limpiar(nombre));
  if (clave === 'castilla leon' || clave === 'castilla y leon') return COMUNIDAD;
  const encontrado = TERRITORIOS.find((t) => normalizar(t.nombre) === clave);
  if (!encontrado)
    throw new SourceError(
      `Territorio no reconocido: «${nombre}». Usa una provincia de Castilla y León (${TERRITORIOS.map((t) => t.nombre).join(', ')}) o «Castilla y León».`,
    );
  return encontrado;
}

const desde = z.iso.date().optional().describe('Fecha mínima del dato, AAAA-MM-DD.');
const hasta = z.iso.date().optional().describe('Fecha máxima del dato, AAAA-MM-DD.');

const entradaSerie = z.object({ provincia, desde, hasta });
const entradaAire = z.object({
  provincia: provincia.optional().describe('Provincia de la medición.'),
  estacion: z.string().max(80).optional().describe('Nombre o parte del nombre de la estación.'),
});
const entradaOfertas = z.object({
  q: z.string().max(200).optional().describe('Palabras que deben aparecer en el título.'),
  provincia: provincia.optional(),
  limite: z.number().int().min(1).max(50).default(20).describe('Ofertas por respuesta (20).'),
});

// Un campo obligatorio que falta en la fuente es un error de lectura, nunca un cero.
const paro = z.object({
  fecha: z.iso.date(),
  total: z.number(),
  mujer: z.number(),
  varon: z.number(),
});
const afiliacion = z.object({ fecha: z.iso.date(), total: z.number() });
const contratos = z.object({
  fecha: z.iso.date(),
  total: z.number(),
  indefinido: z.number(),
  temporal: z.number(),
});
const aire = z.object({
  dia: z.iso.date(),
  hora: z.string(),
  nombreprovincia: z.string(),
  nombreestacion: z.string(),
  contaminantes: z.string(),
  valor: z.number(),
});
const oferta = z.object({
  titulo: z.string(),
  provincia: z.string(),
  fecha_publicacion: z.iso.date().nullable(),
  descripcion: z.string().nullable(),
  identificador: z.string().nullable(),
  enlace_al_contenido: z.string().nullable(),
});

type Registro = z.output<typeof paro> | z.output<typeof afiliacion> | z.output<typeof contratos>;
const conRegistros = <T extends z.ZodType>(esquema: T) =>
  z.object({ total_count: z.number(), results: z.array(esquema) });

const TTL = 10 * 60 * 1000;
type Cache = Map<string, { at: number; data: Promise<unknown> }>;

const ilegible = () =>
  new SourceError('La fuente respondió algo que no se puede leer. Prueba más tarde.');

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

async function pedir<T extends z.ZodType>(
  fetchImpl: Fetch,
  cache: Cache,
  dataset: string,
  params: Record<string, string | undefined>,
  schema: T,
): Promise<z.output<T>> {
  const query = new URLSearchParams();
  for (const [clave, valor] of Object.entries(params))
    if (valor !== undefined) query.set(clave, valor);
  const url = `${BASE}/${dataset}/records?${query}`;
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < TTL) return hit.data as z.output<T>;
  const data = descargar(fetchImpl, url, schema);
  if (cache.size >= 500) cache.clear();
  cache.set(url, { at: Date.now(), data });
  data.catch(() => cache.delete(url));
  return data;
}

/** Lee todas las páginas de una consulta (la API admite como mucho 100 filas por página). */
async function paginar<T>(
  fetchImpl: Fetch,
  cache: Cache,
  dataset: string,
  params: Record<string, string | undefined>,
  schema: z.ZodType<T>,
) {
  const porPagina = 100;
  const results: T[] = [];
  let total = 0;
  // Las series provinciales rondan las 300 filas; 50 páginas sobran y cortan un bucle infinito.
  for (let pagina = 0; pagina < 50; pagina++) {
    const respuesta = await pedir(
      fetchImpl,
      cache,
      dataset,
      { ...params, limit: String(porPagina), offset: String(pagina * porPagina) },
      conRegistros(schema),
    );
    total = respuesta.total_count;
    results.push(...respuesta.results);
    if (respuesta.results.length < porPagina || results.length >= total) break;
  }
  return { results, total_count: total, completo: results.length >= total };
}

/** La fecha máxima del conjunto, que es la única referencia de frescura que publica el portal. */
async function ultimaFecha(fetchImpl: Fetch, cache: Cache, dataset: string, campo = 'fecha') {
  const respuesta = await pedir(
    fetchImpl,
    cache,
    dataset,
    { order_by: `${campo} desc`, limit: '10', select: campo },
    z.object({ results: z.array(z.object({ [campo]: z.iso.date().nullable() })) }),
  );
  // El campo puede ser nulo (una oferta sin fecha): se toma el primer valor publicado.
  const ultima = respuesta.results.map((fila) => fila[campo]).find((valor) => valor);
  if (!ultima) throw ilegible();
  return ultima;
}

// La sintaxis `where` de OpenDataSoft no permite escapar comillas ni comodines: se quitan antes
// de montar la consulta. Lo que llega a `where` sale solo de una entrada validada y saneada.
const limpiar = (valor: string) =>
  valor
    .replace(/['"%_\\]/g, '')
    .slice(0, 200)
    .replace(/\s+/g, ' ')
    .trim();

const palabras = (q: string | undefined) => words(limpiar(q ?? '')).slice(0, 5);

function rangoFechas(desdeValor: string | undefined, hastaValor: string | undefined) {
  if (desdeValor && hastaValor && desdeValor > hastaValor)
    throw new SourceError('La fecha inicial debe ser anterior o igual a la final.');
  return [
    ...(desdeValor ? [`fecha >= date'${desdeValor}'`] : []),
    ...(hastaValor ? [`fecha <= date'${hastaValor}'`] : []),
  ];
}

async function serie<T extends Registro>(
  fetchImpl: Fetch,
  cache: Cache,
  dataset: string,
  schema: z.ZodType<T>,
  nombre: string,
  desdeValor: string | undefined,
  hastaValor: string | undefined,
) {
  const elegido = territorio(nombre);
  const filtros = [
    `codigo_territorio='${elegido.codigo}'`,
    ...rangoFechas(desdeValor, hastaValor),
  ];
  const [respuesta, cargado] = await Promise.all([
    paginar(
      fetchImpl,
      cache,
      dataset,
      { where: filtros.join(' and '), order_by: 'fecha desc' },
      schema,
    ),
    ultimaFecha(fetchImpl, cache, dataset),
  ]);
  const datos = respuesta.results;
  if (datos.length === 0)
    return {
      provincia: elegido.nombre,
      codigo_territorio: elegido.codigo,
      dataset_actualizado_hasta: cargado,
      ultimo: null,
      serie: [],
      nota: `No consta ningún dato de ${elegido.nombre} en el periodo pedido. El conjunto está cargado hasta el ${cargado}; no se devuelve un cero en su lugar.`,
    };
  return {
    provincia: elegido.nombre,
    codigo_territorio: elegido.codigo,
    dataset_actualizado_hasta: cargado,
    ultimo: datos[0],
    serie: datos,
    ...(respuesta.completo
      ? {}
      : {
          aviso: `La serie tiene ${respuesta.total_count} registros y se han leído ${datos.length}: la respuesta está cortada.`,
        }),
  };
}

/** Los enlaces del dataset se entregan solo si apuntan al portal de la Junta, en https. */
function enlace(valor: string | null) {
  if (!valor) return null;
  const url = URL.parse(valor);
  if (
    !url ||
    url.protocol !== 'https:' ||
    url.port !== '' ||
    url.username !== '' ||
    url.password !== '' ||
    (url.hostname !== 'datosabiertos.jcyl.es' &&
      url.hostname !== 'www.jcyl.es' &&
      url.hostname !== 'empleo.jcyl.es')
  )
    return null;
  return url.toString();
}

// Las descripciones del ECYL traen HTML y a veces teléfonos de particulares: el contacto debe
// hacerse por el enlace oficial, no a través del servidor.
function descripcion(valor: string | null) {
  if (!valor) return null;
  const plano = decode(valor.replace(/<[^>]*>/g, ' '))
    .replace(/\b\d{3}[\s.\-]?\d{3}[\s.\-]?\d{3}\b/g, '[teléfono omitido]')
    .replace(/\s+/g, ' ')
    .trim();
  return plano.slice(0, 300);
}

export function createJcylMcp(fetchImpl: Fetch = fetch) {
  const consultas: Cache = new Map();
  return server(
    { name: 'reforma-digital-jcyl', title: 'Datos abiertos de Castilla y León' },
    INSTRUCTIONS,
    (s) => {
      s.registerTool(
        'paro_provincia',
        {
          title: 'Paro por provincia',
          description:
            'Serie mensual del número de personas paradas en una provincia de Castilla y León, con el último dato y su periodo. Las fechas van en AAAA-MM-DD.',
          inputSchema: entradaSerie,
          annotations: READ_ONLY_EXTERNAL,
        },
        ({ provincia: nombre, desde: d, hasta: h }) =>
          run(SOURCE, () => serie(fetchImpl, consultas, 'paro-provincias', paro, nombre, d, h)),
      );
      s.registerTool(
        'afiliacion_provincia',
        {
          title: 'Afiliación a la Seguridad Social por provincia',
          description:
            'Serie mensual de la afiliación media a la Seguridad Social en una provincia, con su último dato y periodo (AAAA-MM-DD).',
          inputSchema: entradaSerie,
          annotations: READ_ONLY_EXTERNAL,
        },
        ({ provincia: nombre, desde: d, hasta: h }) =>
          run(SOURCE, () =>
            serie(
              fetchImpl,
              consultas,
              'afiliacion-media-a-la-seguridad-social-en-las-provincias-de-castilla-y-leon',
              afiliacion,
              nombre,
              d,
              h,
            ),
          ),
      );
      s.registerTool(
        'contratos_provincia',
        {
          title: 'Contratos por provincia',
          description:
            'Serie mensual de contratos realizados en una provincia, con el total, los indefinidos y los temporales, y su periodo (AAAA-MM-DD).',
          inputSchema: entradaSerie,
          annotations: READ_ONLY_EXTERNAL,
        },
        ({ provincia: nombre, desde: d, hasta: h }) =>
          run(SOURCE, () =>
            serie(
              fetchImpl,
              consultas,
              'contratos-realizados-en-las-provincias-de-castilla-y-leon',
              contratos,
              nombre,
              d,
              h,
            ),
          ),
      );
      s.registerTool(
        'aire_hoy',
        {
          title: 'Calidad del aire de hoy',
          description:
            'Niveles de contaminantes medidos hoy en Castilla y León, por provincia o por estación, con la hora y el contaminante. No convierte los valores en una valoración de salud.',
          inputSchema: entradaAire,
          annotations: READ_ONLY_EXTERNAL,
        },
        ({ provincia: nombre, estacion }) =>
          run(SOURCE, async () => {
            const filtros = [
              ...(nombre ? [`nombreprovincia like '%${fold(limpiar(nombre))}%'`] : []),
              ...(estacion ? [`nombreestacion like '%${fold(limpiar(estacion))}%'`] : []),
            ];
            const [respuesta, cargado] = await Promise.all([
              pedir(
                fetchImpl,
                consultas,
                'calidad-del-aire-del-dia-en-curso',
                {
                  ...(filtros.length ? { where: filtros.join(' and ') } : {}),
                  order_by: 'dia desc,hora desc',
                  limit: '100',
                },
                conRegistros(aire),
              ),
              ultimaFecha(fetchImpl, consultas, 'calidad-del-aire-del-dia-en-curso', 'dia'),
            ]);
            const cortada = respuesta.total_count > respuesta.results.length;
            return {
              dataset_actualizado_hasta: cargado,
              total: respuesta.total_count,
              mostradas: respuesta.results.length,
              mediciones: respuesta.results,
              aviso: cortada
                ? `Hay ${respuesta.total_count} mediciones para ese filtro y solo se muestran las ${respuesta.results.length} más recientes: afina por provincia o estación.`
                : undefined,
              nota:
                respuesta.results.length === 0
                  ? `No hay mediciones para ese filtro. El conjunto tiene datos hasta el ${cargado}; no se inventa un nivel.`
                  : undefined,
            };
          }),
      );
      s.registerTool(
        'buscar_ofertas_empleo',
        {
          title: 'Buscar ofertas de empleo del ECYL',
          description:
            'Ofertas de empleo del ECYL por palabras del título y provincia, con el enlace oficial. Las descripciones llegan sin HTML ni teléfonos: el contacto se hace en el portal oficial.',
          inputSchema: entradaOfertas,
          annotations: READ_ONLY_EXTERNAL,
        },
        ({ q, provincia: nombre, limite }) =>
          run(SOURCE, async () => {
            const busca = palabras(q);
            const filtros = [
              ...busca.map((p) => `titulo like '%${p}%'`),
              ...(nombre ? [`provincia like '%${fold(limpiar(nombre))}%'`] : []),
            ];
            if (!filtros.length)
              throw new SourceError(
                'Indica palabras del título o una provincia para buscar ofertas.',
              );
            const [respuesta, cargado] = await Promise.all([
              pedir(
                fetchImpl,
                consultas,
                'ofertas-de-empleo',
                {
                  where: filtros.join(' and '),
                  order_by: 'fecha_publicacion desc',
                  limit: String(limite),
                },
                conRegistros(oferta),
              ),
              ultimaFecha(fetchImpl, consultas, 'ofertas-de-empleo', 'fecha_publicacion'),
            ]);
            return {
              dataset_actualizado_hasta: cargado,
              total: respuesta.total_count,
              ofertas: respuesta.results.map((r) => ({
                titulo: r.titulo,
                provincia: r.provincia,
                fecha_publicacion: r.fecha_publicacion,
                descripcion: descripcion(r.descripcion),
                enlace: enlace(r.enlace_al_contenido),
              })),
            };
          }),
      );
    },
  );
}
