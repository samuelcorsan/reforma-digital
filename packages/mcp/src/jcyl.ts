// Servidor MCP de los datos abiertos de la Junta de Castilla y León: empleo y aire, festivos y
// sanidad, trámites, territorio, incendios y polen. Solo consultas puntuales a la API pública
// documentada: no se rastrea el portal ni se descargan documentos.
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
import {
  afiliacion,
  aire,
  carretera,
  centro,
  contratos,
  entradaAire,
  entradaCarreteras,
  entradaCentros,
  entradaFestivos,
  entradaFarmacias,
  entradaIncendios,
  entradaOfertas,
  entradaOficinas,
  entradaParticipacion,
  entradaPolen,
  entradaSerie,
  entradaTramites,
  farmacia,
  fiesta,
  incendio,
  mesa,
  oferta,
  oficina,
  paro,
  partido,
  polen,
  tramite,
  type Registro,
} from './jcyl-esquemas';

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
- participacion_electoral da la participación por mesa de un municipio desde 1983: la fuente no publica votos por partido, solo la lista de partidos que concurrieron.
- incidencias_carreteras, parte_incendios y polen_hoy consultan la red de carreteras de la Junta, los partes de incendios entre dos fechas y la información polínica actual.
- Cada respuesta dice hasta qué fecha está cargado el conjunto. Cita siempre la fuente: Junta de Castilla y León.
${SOURCE}`;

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
  // `like` no distingue mayúsculas y el portal guarda los nombres sin tildes: se pliega la entrada.
  const filtros = [
    `nombre_territorio like '%${fold(limpiar(nombre))}%'`,
    ...rangoFechas(desdeValor, hastaValor),
  ];
  const [respuesta, cargado] = await Promise.all([
    pedir(
      fetchImpl,
      cache,
      dataset,
      { where: filtros.join(' and '), order_by: 'fecha desc', limit: '120' },
      conRegistros(schema),
    ),
    ultimaFecha(fetchImpl, cache, dataset),
  ]);
  const datos = respuesta.results;
  if (datos.length === 0)
    return {
      provincia: nombre,
      dataset_actualizado_hasta: cargado,
      ultimo: null,
      serie: [],
      nota: `No consta ningún dato de ${nombre} en el periodo pedido. El conjunto está cargado hasta el ${cargado}; no se devuelve un cero en su lugar.`,
    };
  return {
    provincia: nombre,
    dataset_actualizado_hasta: cargado,
    ultimo: datos[0],
    serie: datos,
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
      url.hostname !== 'servicios.jcyl.es')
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
            return {
              dataset_actualizado_hasta: cargado,
              total: respuesta.results.length,
              mediciones: respuesta.results,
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
            const filtros = [
              ...(nombre ? [`municipio like '%${fold(limpiar(nombre))}%'`] : []),
              ...(prov ? [`provincia like '%${fold(limpiar(prov))}%'`] : []),
              ...(anio
                ? [`fecha_fiesta >= date'${anio}-01-01'`, `fecha_fiesta <= date'${anio}-12-31'`]
                : []),
            ];
            const r = await lista(
              fetchImpl,
              consultas,
              'fiestas-locales-calendario-de-fiestas-de-caracter-local',
              fiesta,
              filtros,
              limite,
              'fecha_fiesta asc',
            );
            return {
              ...r,
              resultados: r.resultados.map((f) => ({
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
                ...(nombre ? [`municipio like '%${fold(limpiar(nombre))}%'`] : []),
                ...(prov ? [`provincia like '%${fold(limpiar(prov))}%'`] : []),
                ...(tipo ? [`tipo_de_centro like '%${fold(limpiar(tipo))}%'`] : []),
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
      s.registerTool(
        'participacion_electoral',
        {
          title: 'Participación electoral por municipio',
          description:
            'Participación por mesa de un municipio (y año) en las elecciones desde 1983: censo, votantes, nulos, blancos y partidos que concurrieron. La fuente no publica votos por partido.',
          inputSchema: entradaParticipacion,
          annotations: READ_ONLY_EXTERNAL,
        },
        ({ municipio: nombre, anio, limite_mesas }) =>
          run(SOURCE, async () => {
            const where = [
              `municipio like '%${fold(limpiar(nombre))}%'`,
              ...(anio ? [`ano >= date'${anio}-01-01'`, `ano <= date'${anio}-12-31'`] : []),
            ];
            const mesas = await pedir(
              fetchImpl,
              consultas,
              'resultados-electorales-1983-actualidad',
              {
                where: where.join(' and '),
                select: 'codigo_de_mesa,censo,total_votantes,votos_nulos,votos_blanco',
                group_by: 'codigo_de_mesa,censo,total_votantes,votos_nulos,votos_blanco',
                limit: String(limite_mesas),
              },
              conRegistros(mesa),
            );
            const partidos = await pedir(
              fetchImpl,
              consultas,
              'resultados-electorales-1983-actualidad',
              {
                where: where.join(' and '),
                select: 'partido',
                group_by: 'partido',
                limit: '100',
              },
              conRegistros(partido),
            );
            const suma = (campo: 'censo' | 'total_votantes' | 'votos_nulos' | 'votos_blanco') =>
              mesas.results.reduce((total, m) => total + m[campo], 0);
            const censo = suma('censo');
            const votantes = suma('total_votantes');
            return {
              municipio: nombre,
              anio: anio ?? null,
              mesas: mesas.total_count,
              mesas_leidas: mesas.results.length,
              censo,
              votantes,
              votos_nulos: suma('votos_nulos'),
              votos_blanco: suma('votos_blanco'),
              participacion_pct: censo ? Math.round((votantes / censo) * 1000) / 10 : null,
              partidos: partidos.results.map((p) => p.partido).sort(),
              nota:
                mesas.total_count > mesas.results.length
                  ? `Solo se han leído ${mesas.results.length} de ${mesas.total_count} mesas: la participación es parcial. Sube limite_mesas o concreta el año.`
                  : undefined,
              aviso:
                'La fuente no publica los votos de cada partido: solo la participación por mesa y la lista de partidos que concurrieron.',
            };
          }),
      );
      s.registerTool(
        'incidencias_carreteras',
        {
          title: 'Incidencias en las carreteras de la Junta',
          description:
            'Incidencias activas en la red de carreteras de la Junta de Castilla y León por provincia o carretera: tramo, tipo, causa, calzada y enlace oficial. No incluye las carreteras del Estado ni las de las diputaciones.',
          inputSchema: entradaCarreteras,
          annotations: READ_ONLY_EXTERNAL,
        },
        ({ provincia: prov, via, limite }) =>
          run(SOURCE, async () => {
            const r = await lista(
              fetchImpl,
              consultas,
              'incidencias-en-la-red-de-carreteras-titularidad-de-la-junta-de-castilla-y-leon',
              carretera,
              [
                ...(prov ? [`provincia like '%${fold(limpiar(prov))}%'`] : []),
                ...(via ? [`via like '%${fold(limpiar(via))}%'`] : []),
              ],
              limite,
              'fechaalta desc',
            );
            return {
              ...r,
              resultados: r.resultados.map((c) => ({
                ...c,
                masinfo: enlace(c.masinfo ?? null),
              })),
            };
          }),
      );
      s.registerTool(
        'parte_incendios',
        {
          title: 'Partes de incendios forestales',
          description:
            'Partes diarios de incendios forestales de la Junta entre dos fechas, con provincia opcional: situación, superficie afectada, causa probable y coordenadas. La provincia se filtra tras leer el rango.',
          inputSchema: entradaIncendios,
          annotations: READ_ONLY_EXTERNAL,
        },
        ({ desde, hasta, provincia: prov, limite }) =>
          run(SOURCE, async () => {
            if (desde > hasta)
              throw new SourceError('La fecha inicial debe ser anterior o igual a la final.');
            const r = await lista(
              fetchImpl,
              consultas,
              'incendios-forestales',
              incendio,
              [`fecha_del_parte >= date'${desde}'`, `fecha_del_parte <= date'${hasta}'`],
              100,
              'fecha_del_parte desc',
            );
            const nombre = prov ? fold(limpiar(prov)) : undefined;
            const filtrados = nombre
              ? r.resultados.filter((i) => i.provincia.some((p) => fold(p).includes(nombre)))
              : r.resultados;
            return {
              desde,
              hasta,
              provincia: prov ?? null,
              total_en_rango: r.total,
              leidos: r.resultados.length,
              devueltos: Math.min(filtrados.length, limite),
              nota:
                r.total > r.resultados.length
                  ? `Solo se han leído ${r.resultados.length} de ${r.total} partes del rango: afina las fechas.`
                  : nombre && filtrados.length < r.resultados.length
                    ? `De los ${r.resultados.length} partes leídos, ${filtrados.length} son de ${prov}: la provincia se filtra después de leer.`
                    : undefined,
              partes: filtrados.slice(0, limite),
            };
          }),
      );
      s.registerTool(
        'polen_hoy',
        {
          title: 'Información polínica actual',
          description:
            'Información polínica actual por estación o provincia: tipos polínicos, nivel de los últimos días y previsión. Los niveles son cualitativos, como los publica la Junta.',
          inputSchema: entradaPolen,
          annotations: READ_ONLY_EXTERNAL,
        },
        ({ estaciones, limite }) =>
          run(SOURCE, () =>
            lista(
              fetchImpl,
              consultas,
              'informacion-polinica-actual',
              polen,
              estaciones ? [`estaciones like '%${fold(limpiar(estaciones))}%'`] : [],
              limite,
              'estaciones asc',
            ),
          ),
      );
    },
  );
}
