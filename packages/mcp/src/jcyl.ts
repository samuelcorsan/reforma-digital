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
- festivos_locales da las fiestas locales de un municipio o provincia en un año.
- buscar_farmacias, buscar_centro_sanitario y oficinas_de_registro buscan por municipio, provincia o código postal. Nunca se devuelven teléfonos ni nombres de titulares: pueden ser personas.
- buscar_tramite busca trámites por texto, materia o destinatario, con el objeto sin HTML.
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

const municipioFiltro = z
  .string()
  .max(80)
  .optional()
  .describe('Municipio, con o sin tildes. Por ejemplo «Zamora».');
const provinciaFiltro = z
  .string()
  .max(60)
  .optional()
  .describe('Provincia, con o sin tildes. Por ejemplo «Valladolid».');
const limiteLista = z
  .number()
  .int()
  .min(1)
  .max(50)
  .default(10)
  .describe('Resultados por respuesta (10).');

// Registros de la tanda 2: solo los campos que se devuelven. Los teléfonos y los nombres de
// titulares (que pueden ser personas físicas) no están en estos esquemas y se descartan al leer.
const fiesta = z.object({
  provincia: z.string(),
  municipio: z.string(),
  fecha_fiesta: z.iso.date(),
  nombre_fiesta: z.string().nullish(),
  ine: z.number().optional(),
});
const farmacia = z.object({
  num_reg: z.string(),
  calle: z.string().nullish(),
  numero: z.string().nullish(),
  codigo_postal: z.string().nullish(),
  localidad: z.string().nullish(),
  municipio: z.string(),
  provincia: z.string(),
});
const centro = z.object({
  nombre_del_centro: z.string(),
  no_de_registro: z.string().nullish(),
  direccion: z.string().nullish(),
  codigo_postal: z.string().nullish(),
  localidad: z.string().nullish(),
  provincia: z.string(),
  tipo_de_centro: z.string().nullish(),
  finalidad_asistencial: z.string().nullish(),
  dependencia_funcional: z.string().nullish(),
  posicion: z.object({ lat: z.number(), lon: z.number() }).nullish(),
});
// En 194 trámites la fecha viene como número (20260304) en vez de texto ISO.
const fechaBocyl = z
  .union([
    z.iso.date(),
    z
      .number()
      .int()
      .transform((v) => {
        const texto = String(v);
        return /^\d{8}$/.test(texto)
          ? `${texto.slice(0, 4)}-${texto.slice(4, 6)}-${texto.slice(6, 8)}`
          : texto;
      }),
    z
      .string()
      .regex(/^\d{8}$/)
      .transform((v) => `${v.slice(0, 4)}-${v.slice(4, 6)}-${v.slice(6, 8)}`),
  ])
  .nullish()
  .transform((v) => v ?? null);
const tramite = z.object({
  titulo: z.string(),
  tipo: z.string().nullish(),
  tematica: z.string().nullish(),
  tipo_tramite_electronico: z.string().nullish(),
  etapa_vital: z.string().nullish(),
  destinatario_tramite: z.string().nullish(),
  materia_tramite: z.string().nullish(),
  fecha_publicacion_bocyl: fechaBocyl,
  objeto: z.string().nullish(),
});
const oficina = z.object({
  nombre_del_organismo: z.string(),
  calle: z.string().nullish(),
  codigo_postal: z.string().nullish(),
  localidad: z.string().nullish(),
  directorio_superior: z.string().nullish(),
  identificador: z.string(),
  actualizacion_metadatos: z.iso.date().nullish(),
  enlace_al_contenido: z.string().nullish(),
});

const entradaFestivos = z.object({
  municipio: municipioFiltro,
  provincia: provinciaFiltro,
  anio: z
    .number()
    .int()
    .min(2000)
    .max(2100)
    .optional()
    .describe('Año del calendario, por ejemplo 2026.'),
  limite: limiteLista,
});
const entradaFarmacias = z.object({
  municipio: municipioFiltro,
  provincia: provinciaFiltro,
  codigo_postal: z
    .string()
    .regex(/^\d{5}$/, 'Usa un código postal de cinco dígitos.')
    .optional()
    .describe('Código postal de cinco dígitos, por ejemplo 05001.'),
  limite: limiteLista,
});
const entradaCentros = z.object({
  municipio: municipioFiltro,
  provincia: provinciaFiltro,
  tipo: z
    .string()
    .max(120)
    .optional()
    .describe('Parte del tipo de centro, por ejemplo «hospital».'),
  limite: limiteLista,
});
const entradaTramites = z.object({
  texto: z.string().max(200).optional().describe('Palabras del título del trámite.'),
  materia: z
    .string()
    .max(120)
    .optional()
    .describe('Parte de la materia, por ejemplo «Medio Ambiente».'),
  destinatario: z
    .string()
    .max(120)
    .optional()
    .describe('A quién va dirigido, por ejemplo «Empresas y autónomos».'),
  limite: limiteLista,
});
const entradaOficinas = z.object({
  texto: z.string().max(120).optional().describe('Palabras del nombre del organismo.'),
  localidad: z.string().max(80).optional().describe('Localidad, con o sin tildes.'),
  limite: limiteLista,
});

/** Una lista paginada de un conjunto: siempre con el total, y el tope dicho si se recorta. */
async function lista<T extends z.ZodType>(
  fetchImpl: Fetch,
  cache: Cache,
  dataset: string,
  schema: T,
  where: string[],
  limite: number,
  orderBy?: string,
) {
  const respuesta = await pedir(
    fetchImpl,
    cache,
    dataset,
    {
      ...(where.length ? { where: where.join(' and ') } : {}),
      ...(orderBy ? { order_by: orderBy } : {}),
      limit: String(limite),
    },
    conRegistros(schema),
  );
  return {
    total: respuesta.total_count,
    devueltos: respuesta.results.length,
    nota:
      respuesta.total_count > respuesta.results.length
        ? `Solo ${respuesta.results.length} de ${respuesta.total_count}: afina la búsqueda o sube \`limite\`.`
        : undefined,
    resultados: respuesta.results,
  };
}

/** Variantes singular/plural de cada palabra, porque `like` de la API compara palabras enteras. */
function variantesPlural(texto: string) {
  const base = fold(limpiar(texto)).split(' ').filter(Boolean);
  const opciones = base.map((palabra) => {
    const formas = [palabra];
    if (palabra.length > 2 && !palabra.endsWith('s')) {
      if (palabra.endsWith('z')) formas.push(`${palabra.slice(0, -1)}ces`);
      else if (/[aeiou]$/.test(palabra)) formas.push(`${palabra}s`);
      else formas.push(`${palabra}es`);
    }
    return formas;
  });
  let combinaciones = [''];
  for (const formas of opciones) {
    const siguiente: string[] = [];
    for (const prefijo of combinaciones)
      for (const forma of formas) siguiente.push(prefijo ? `${prefijo} ${forma}` : forma);
    combinaciones = siguiente;
  }
  return [...new Set(combinaciones)];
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
      s.registerTool(
        'festivos_locales',
        {
          title: 'Festivos locales',
          description:
            'Fiestas locales de un municipio o provincia en un año, según el calendario de fiestas de carácter local de la Junta. Devuelve fecha, nombre de la fiesta, municipio y provincia.',
          inputSchema: entradaFestivos,
          annotations: READ_ONLY_EXTERNAL,
        },
        ({ municipio: nombre, provincia: prov, anio, limite }) =>
          run(SOURCE, async () => {
            const dataset = 'fiestas-locales-calendario-de-fiestas-de-caracter-local';
            // Si hay municipio, se pide por palabras (la API pliega tildes y mayúsculas) y se
            // compara el nombre exacto en memoria: así «Salamanca» no devuelve Doñinos de Salamanca.
            const filtros = [
              ...(nombre ? [`municipio like '${fold(limpiar(nombre))}'`] : []),
              ...(prov ? [`provincia like '%${fold(limpiar(prov))}%'`] : []),
              ...(anio
                ? [`fecha_fiesta >= date'${anio}-01-01'`, `fecha_fiesta <= date'${anio}-12-31'`]
                : []),
            ];
            const avisos: string[] = [];
            const cargado = await ultimaFecha(fetchImpl, consultas, dataset, 'fecha_fiesta');
            let total: number;
            let devueltas: z.output<typeof fiesta>[];
            if (nombre) {
              const filas: z.output<typeof fiesta>[] = [];
              let totalFuente = 0;
              let completo = true;
              for (let pagina = 0; pagina < 10; pagina++) {
                const respuesta = await pedir(
                  fetchImpl,
                  consultas,
                  dataset,
                  {
                    ...(filtros.length ? { where: filtros.join(' and ') } : {}),
                    order_by: 'fecha_fiesta asc',
                    limit: '100',
                    offset: String(pagina * 100),
                  },
                  conRegistros(fiesta),
                );
                totalFuente = respuesta.total_count;
                filas.push(...respuesta.results);
                if (filas.length >= totalFuente || respuesta.results.length < 100) break;
                if (pagina === 9) completo = false;
              }
              const exactas = filas.filter((f) => fold(f.municipio) === fold(limpiar(nombre)));
              total = exactas.length;
              devueltas = exactas.slice(0, limite);
              if (!completo)
                avisos.push(
                  `La consulta tenía ${totalFuente} filas y solo se han revisado ${filas.length}: los resultados pueden estar incompletos.`,
                );
              if (total > devueltas.length)
                avisos.push(
                  `Solo ${devueltas.length} de ${total}: afina la búsqueda o sube \`limite\`.`,
                );
            } else {
              const r = await lista(
                fetchImpl,
                consultas,
                dataset,
                fiesta,
                filtros,
                limite,
                'fecha_fiesta asc',
              );
              total = r.total;
              devueltas = r.resultados;
              if (r.nota) avisos.push(r.nota);
            }
            const hastaAnio = Number(cargado.slice(0, 4));
            if (anio && anio > hastaAnio)
              avisos.unshift(
                `El calendario de fiestas locales solo está cargado hasta el ${cargado}: aún no hay datos de ${anio}.`,
              );
            else if (total === 0)
              avisos.unshift(
                nombre
                  ? `No consta el municipio «${nombre}» con ese nombre exacto en el calendario${anio ? ` de ${anio}` : ''}. El calendario está cargado hasta el ${cargado}.`
                  : `No hay festivos para ese filtro. El calendario está cargado hasta el ${cargado}.`,
              );
            return {
              total,
              devueltos: devueltas.length,
              calendario_actualizado_hasta: cargado,
              nota: avisos.length ? avisos.join(' ') : undefined,
              resultados: devueltas.map((f) => ({
                fecha: f.fecha_fiesta,
                fiesta: f.nombre_fiesta,
                municipio: f.municipio,
                provincia: f.provincia,
                ine: f.ine ?? null,
              })),
            };
          }),
      );
      s.registerTool(
        'buscar_farmacias',
        {
          title: 'Buscar farmacias',
          description:
            'Establecimientos farmacéuticos por municipio, provincia o código postal, con su dirección. No se devuelven el nombre del titular ni el teléfono: pueden ser datos de una persona física.',
          inputSchema: entradaFarmacias,
          annotations: READ_ONLY_EXTERNAL,
        },
        ({ municipio: nombre, provincia: prov, codigo_postal: cp, limite }) =>
          run(SOURCE, () =>
            lista(
              fetchImpl,
              consultas,
              'registro-de-establecimientos-farmaceuticos-de-castilla-y-leon',
              farmacia,
              [
                ...(nombre ? [`municipio like '%${fold(limpiar(nombre))}%'`] : []),
                ...(prov ? [`provincia like '%${fold(limpiar(prov))}%'`] : []),
                ...(cp ? [`codigo_postal='${cp}'`] : []),
              ],
              limite,
              'municipio asc',
            ),
          ),
      );
      s.registerTool(
        'buscar_centro_sanitario',
        {
          title: 'Buscar centros sanitarios',
          description:
            'Centros sanitarios por municipio, provincia o tipo, con dirección, finalidad y dependencia. No se devuelven teléfono, fax ni titularidad.',
          inputSchema: entradaCentros,
          annotations: READ_ONLY_EXTERNAL,
        },
        ({ municipio: nombre, provincia: prov, tipo, limite }) =>
          run(SOURCE, () =>
            lista(
              fetchImpl,
              consultas,
              'registro-de-centros-sanitarios-de-castilla-y-leon',
              centro,
              [
                ...(nombre ? [`localidad like '%${fold(limpiar(nombre))}%'`] : []),
                ...(prov ? [`provincia like '%${fold(limpiar(prov))}%'`] : []),
                ...(tipo
                  ? [
                      `(${variantesPlural(tipo)
                        .map((v) => `tipo_de_centro like '%${v}%'`)
                        .join(' or ')})`,
                    ]
                  : []),
              ],
              limite,
              'nombre_del_centro asc',
            ),
          ),
      );
      s.registerTool(
        'buscar_tramite',
        {
          title: 'Buscar trámites',
          description:
            'Trámites de la Junta por palabras del título, materia o destinatario, con su objeto en texto plano. Para presentarlo en persona, busca la oficina con oficinas_de_registro.',
          inputSchema: entradaTramites,
          annotations: READ_ONLY_EXTERNAL,
        },
        ({ texto: q, materia, destinatario, limite }) =>
          run(SOURCE, async () => {
            const busca = palabras(q);
            const filtros = [
              ...busca.map((p) => `titulo like '%${p}%'`),
              ...(materia ? [`materia_tramite like '%${fold(limpiar(materia))}%'`] : []),
              ...(destinatario
                ? [`destinatario_tramite like '%${fold(limpiar(destinatario))}%'`]
                : []),
            ];
            if (!filtros.length)
              throw new SourceError('Indica texto, materia o destinatario para buscar trámites.');
            const r = await lista(
              fetchImpl,
              consultas,
              'tramites',
              tramite,
              filtros,
              limite,
              'titulo asc',
            );
            return {
              ...r,
              resultados: r.resultados.map((t) => ({
                ...t,
                objeto: descripcion(t.objeto ?? null),
              })),
            };
          }),
      );
      s.registerTool(
        'oficinas_de_registro',
        {
          title: 'Oficinas de información y registro',
          description:
            'Oficinas de información y registro de la Junta por nombre o localidad, con su dirección y enlace oficial. No se devuelven teléfonos ni correos.',
          inputSchema: entradaOficinas,
          annotations: READ_ONLY_EXTERNAL,
        },
        ({ texto: q, localidad, limite }) =>
          run(SOURCE, async () => {
            const busca = palabras(q);
            const r = await lista(
              fetchImpl,
              consultas,
              'oficinas-de-informacion-y-registro-de-la-junta-de-castilla-y-leon',
              oficina,
              [
                ...busca.map((p) => `nombre_del_organismo like '%${p}%'`),
                ...(localidad ? [`localidad like '%${fold(limpiar(localidad))}%'`] : []),
              ],
              limite,
              'nombre_del_organismo asc',
            );
            return {
              ...r,
              resultados: r.resultados.map((o) => ({
                ...o,
                enlace_al_contenido: enlace(o.enlace_al_contenido ?? null),
              })),
            };
          }),
      );
    },
  );
}
