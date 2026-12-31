// Servidor MCP del Boletín Oficial del País Vasco (BOPV/EHAA): el sumario de cada número y la
// búsqueda de disposiciones. El sumario oficial es la fuente completa; la API REST de Open Data
// Euskadi solo se usa para localizar el número de cada fecha y como respaldo (parcial: no trae
// toda la sección de ANUNCIOS). Solo se devuelven metadatos y enlaces: el texto íntegro está en
// el documento oficial enlazado.
import { z } from 'zod';
import {
  decode,
  fold,
  matches,
  READ_ONLY_EXTERNAL,
  run,
  server,
  SourceError,
  words,
  type Fetch,
} from './comun';

const BASE_API = 'https://api.euskadi.eus/bopv/administrative-acts';
const BASE_WEB = 'https://www.euskadi.eus/bopv2/datos';
const FUENTE =
  'Fuente original: Boletín Oficial del País Vasco (EHAA), Gobierno Vasco (IVAP), licencia CC BY 4.0. El texto oficial está en el documento enlazado.';

const INSTRUCTIONS = `Boletín Oficial del País Vasco (BOPV/EHAA).
- sumario_bopv da las disposiciones de un número por su fecha de publicación, con sección, subsección, organismo y enlaces al PDF y a la ficha oficial. Lee el sumario oficial completo (incluida la sección ANUNCIOS).
- buscar_bopv busca por palabras del título y sección opcional entre dos fechas (como mucho tres meses), con paginación por limite y offset. Lee los sumarios oficiales de los boletines del rango.
- La API de Open Data Euskadi no trae el boletín completo (omite parte de ANUNCIOS): solo se usa para localizar el número de cada fecha y, si el sumario oficial no se puede leer, se avisa de que la respuesta es una selección parcial.
- publishDate de la API viene en UTC: las fechas se devuelven convertidas a hora de Madrid.
${FUENTE}`;

const entradaSumario = z.object({
  fecha: z.iso.date().describe('Fecha de publicación, AAAA-MM-DD.'),
});
const entradaBuscar = z.object({
  texto: z
    .string()
    .min(2)
    .max(200)
    .optional()
    .describe('Palabras que deben aparecer en el título.'),
  seccion: z
    .string()
    .min(2)
    .max(80)
    .optional()
    .describe(
      'Parte de la sección o subsección, por ejemplo «OTRAS DISPOSICIONES», «ANUNCIOS» o «particulares».',
    ),
  desde: z.iso.date().describe('Primera fecha de publicación, AAAA-MM-DD.'),
  hasta: z.iso.date().describe('Última fecha de publicación, AAAA-MM-DD.'),
  limite: z.number().int().min(1).max(50).default(20).describe('Resultados por página (20).'),
  offset: z.number().int().min(0).default(0).describe('Resultados a saltar.'),
});

// La API trae el texto íntegro en HTML (varios KB por pieza): no entra en el esquema y se descarta.
const actoApi = z.object({
  id: z.string(),
  name: z.string(),
  publishDate: z.iso.datetime({ offset: true }),
  numBulletin: z.string(),
  numOrder: z.string(),
  section: z.string(),
  normativeRange: z.string().optional(),
  issuingBody: z.string().optional(),
  department: z.string().optional(),
  downloadable: z.array(z.object({ format: z.string(), url: z.string() })).optional(),
  mainEntityOfPage: z.string().optional(),
});
const pagina = z.object({
  totalItems: z.number(),
  totalPages: z.number(),
  // Un mes sin actos llega sin `items`.
  items: z.array(actoApi).optional(),
});

// publishDate viene en UTC (22:00/23:00Z de la víspera): la fecha del boletín es la de Madrid.
const diaMadrid = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' });
const diaDe = (isoUtc: string) => diaMadrid.format(new Date(isoUtc));

/** Un enlace solo se devuelve si es HTTPS de un dominio oficial vasco, sin credenciales ni puerto. */
function enlace(valor: string | undefined) {
  if (!valor) return null;
  const url = URL.parse(valor);
  if (
    !url ||
    url.protocol !== 'https:' ||
    url.port !== '' ||
    url.username !== '' ||
    url.password !== '' ||
    !(url.hostname === 'www.euskadi.eus' || url.hostname.endsWith('.euskadi.eus'))
  )
    return null;
  return url.toString();
}

type Acto = {
  id: string;
  numero: string;
  orden: number;
  fecha: string;
  titulo: string;
  seccion: string;
  subseccion: string | null;
  rango: string | null;
  organismo: string | null;
  departamento: string | null;
  pdf: string | null;
  ficha: string | null;
};

const resumenApi = (a: z.output<typeof actoApi>): Acto => ({
  id: a.id,
  numero: `${a.numBulletin}/${a.publishDate.slice(0, 4)}`,
  orden: Number(a.numOrder),
  fecha: diaDe(a.publishDate),
  titulo: a.name,
  seccion: a.section,
  subseccion: null,
  rango: a.normativeRange ?? null,
  organismo: a.issuingBody ?? null,
  departamento: a.department ?? null,
  pdf: enlace(a.downloadable?.find((d) => d.format === 'pdf')?.url),
  ficha: enlace(a.mainEntityOfPage),
});

const ilegible = () =>
  new SourceError('El BOPV respondió algo que no se puede leer. Prueba más tarde.');

const TTL = 10 * 60 * 1000;
type Cache<T> = Map<string, { at: number; data: Promise<T> }>;

function cacheado<T>(cache: Cache<T>, clave: string, cargar: () => Promise<T>): Promise<T> {
  const hit = cache.get(clave);
  if (hit && Date.now() - hit.at < TTL) return hit.data;
  const data = cargar();
  if (cache.size >= 200) cache.clear();
  cache.set(clave, { at: Date.now(), data });
  data.catch(() => cache.delete(clave));
  return data;
}

async function descargarMes(fetchImpl: Fetch, anio: number, mes: number): Promise<Acto[]> {
  const actos: Acto[] = [];
  let paginaActual = 1;
  // Un mes tiene unos cientos de actos; el tope corta un bucle si la fuente deja de paginar.
  while (paginaActual <= 50) {
    const url = `${BASE_API}/${anio}/${String(mes).padStart(2, '0')}?lang=SPANISH&itemsOfPage=100&currentPage=${paginaActual}`;
    let response: Response;
    try {
      response = await fetchImpl(url, {
        headers: { Accept: 'application/json' },
        redirect: 'error',
        signal: AbortSignal.timeout(20_000),
      });
    } catch {
      throw new SourceError('El BOPV no responde. Prueba más tarde.');
    }
    if (response.status === 204) break;
    if (response.status === 429)
      throw new SourceError('El BOPV recibe demasiadas consultas. Prueba más tarde.', 429);
    if (!response.ok)
      throw new SourceError(`El BOPV respondió ${response.status}.`, response.status);
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      throw ilegible();
    }
    const parsed = pagina.safeParse(body);
    if (!parsed.success) throw ilegible();
    const items = parsed.data.items ?? [];
    actos.push(...items.map(resumenApi));
    const totalPaginas = parsed.data.totalPages ?? 1;
    if (items.length === 0 || paginaActual >= totalPaginas) break;
    paginaActual++;
  }
  return actos;
}

function pedirMes(
  fetchImpl: Fetch,
  cache: Cache<Acto[]>,
  anio: number,
  mes: number,
): Promise<Acto[]> {
  return cacheado(cache, `${anio}/${mes}`, () => descargarMes(fetchImpl, anio, mes));
}

function urlSumario(anio: number, mes: number, numero: number) {
  const yy = String(anio).slice(-2);
  return `${BASE_WEB}/${anio}/${String(mes).padStart(2, '0')}/s${yy}_${String(numero).padStart(4, '0')}.shtml`;
}

/** El portal sirve el sumario en ISO-8859-1: se respeta el charset de la respuesta. */
async function leerHtml(response: Response) {
  const tipo = response.headers.get('content-type') ?? '';
  const charset = /charset\s*=\s*"?([^";\s]+)/i.exec(tipo)?.[1];
  const bytes = await response.arrayBuffer();
  try {
    return new TextDecoder(charset ?? 'utf-8').decode(bytes);
  } catch {
    return new TextDecoder('utf-8').decode(bytes);
  }
}

const sinEtiquetas = (html: string) =>
  decode(html.replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();

function parsearSumarioOficial(
  html: string,
  anio: number,
  mes: number,
  numero: number,
  fecha: string,
  urlPagina: string,
): Acto[] {
  const actos: Acto[] = [];
  let seccion = '';
  let subseccion: string | null = null;
  let organismo: string | null = null;
  const bloque =
    /<h4 class="BOPVSumarioSeccion">([\s\S]*?)<\/h4>|<h5 class="BOPVSumarioSubSeccion">([\s\S]*?)<\/h5>|<h5 class="BOPVSumarioOrganismo">([\s\S]*?)<\/h5>|<div class="txtBloque">([\s\S]*?)<\/div>/g;
  for (const m of html.matchAll(bloque)) {
    if (m[1] !== undefined) {
      const texto = sinEtiquetas(m[1]);
      if (texto) seccion = texto;
      continue;
    }
    if (m[2] !== undefined) {
      const texto = sinEtiquetas(m[2]);
      if (texto) subseccion = texto;
      continue;
    }
    if (m[3] !== undefined) {
      const texto = sinEtiquetas(m[3]);
      if (texto) organismo = texto;
      continue;
    }
    const bloqueActo = m[4] ?? '';
    const enlaceTitulo = /<a href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/.exec(bloqueActo);
    const orden = /<span class="BOPVSumarioOrden">\s*(\d+)\s*<\/span>/.exec(bloqueActo);
    const href = enlaceTitulo?.[1];
    if (!enlaceTitulo || !orden || !href) continue;
    const valorOrden = Number(orden[1]);
    if (!Number.isFinite(valorOrden)) continue;
    let ficha: URL | null = null;
    try {
      ficha = new URL(href, urlPagina);
    } catch {
      ficha = null;
    }
    const fichaUrl = ficha ? enlace(ficha.toString()) : null;
    let pdfUrl: string | null = null;
    if (fichaUrl) {
      const pdf = new URL(fichaUrl);
      pdf.pathname = pdf.pathname.replace(/\.shtml?$/i, '.pdf');
      pdfUrl = enlace(pdf.toString());
    }
    actos.push({
      id: `${anio}/${String(mes).padStart(2, '0')}/${valorOrden}`,
      numero: `${numero}/${anio}`,
      orden: valorOrden,
      fecha,
      titulo: sinEtiquetas(enlaceTitulo[2] ?? ''),
      seccion,
      subseccion,
      rango: null,
      organismo,
      departamento: null,
      pdf: pdfUrl,
      ficha: fichaUrl,
    });
  }
  return actos;
}

async function descargarOficial(
  fetchImpl: Fetch,
  anio: number,
  mes: number,
  numero: number,
  fecha: string,
): Promise<Acto[]> {
  const url = urlSumario(anio, mes, numero);
  let response: Response;
  try {
    response = await fetchImpl(url, {
      headers: { Accept: 'text/html' },
      redirect: 'error',
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new SourceError('El sumario oficial del BOPV no responde. Prueba más tarde.');
  }
  if (response.status === 429)
    throw new SourceError('El BOPV recibe demasiadas consultas. Prueba más tarde.', 429);
  if (!response.ok)
    throw new SourceError(
      `El sumario oficial del BOPV respondió ${response.status}.`,
      response.status,
    );
  let html: string;
  try {
    html = await leerHtml(response);
  } catch {
    throw new SourceError('El sumario oficial del BOPV llegó cortado. Prueba más tarde.');
  }
  const actos = parsearSumarioOficial(html, anio, mes, numero, fecha, url);
  if (actos.length === 0)
    throw new SourceError('El sumario oficial del BOPV no se puede leer. Prueba más tarde.');
  return actos;
}

function pedirOficial(
  fetchImpl: Fetch,
  cache: Cache<Acto[]>,
  anio: number,
  mes: number,
  numero: number,
  fecha: string,
): Promise<Acto[]> {
  const url = urlSumario(anio, mes, numero);
  return cacheado(cache, url, () => descargarOficial(fetchImpl, anio, mes, numero, fecha));
}

/** Los meses que toca un rango, de principio a fin. */
function mesesEntre(desde: string, hasta: string) {
  const meses: { anio: number; mes: number }[] = [];
  let anio = Number(desde.slice(0, 4));
  let mes = Number(desde.slice(5, 7));
  const finAnio = Number(hasta.slice(0, 4));
  const finMes = Number(hasta.slice(5, 7));
  while (anio < finAnio || (anio === finAnio && mes <= finMes)) {
    meses.push({ anio, mes });
    mes++;
    if (mes > 12) {
      mes = 1;
      anio++;
    }
  }
  return meses;
}

export function createBopvMcp(fetchImpl: Fetch = fetch) {
  const cacheMes: Cache<Acto[]> = new Map();
  const cacheOficial: Cache<Acto[]> = new Map();
  return server({ name: 'reforma-digital-bopv', title: 'BOPV (EHAA)' }, INSTRUCTIONS, (s) => {
    s.registerTool(
      'sumario_bopv',
      {
        title: 'Sumario de un número del BOPV',
        description:
          'Las disposiciones publicadas en el BOPV en una fecha, leídas del sumario oficial completo (incluida la sección ANUNCIOS), con su número de boletín, sección, subsección, organismo, rango y enlaces al PDF y a la ficha oficiales. Si el sumario oficial no se puede leer, se avisa de que la respuesta es una selección parcial de la API.',
        inputSchema: entradaSumario,
        annotations: READ_ONLY_EXTERNAL,
      },
      ({ fecha }) =>
        run(FUENTE, async () => {
          const anio = Number(fecha.slice(0, 4));
          const mes = Number(fecha.slice(5, 7));
          const actosMes = await pedirMes(fetchImpl, cacheMes, anio, mes);
          const delDiaMes = actosMes
            .filter((a) => a.fecha === fecha)
            .sort((a, b) => a.orden - b.orden);
          if (delDiaMes.length === 0) {
            const anteriores = actosMes
              .map((a) => a.fecha)
              .filter((d) => d <= fecha)
              .sort();
            return {
              fecha,
              numero: null,
              total: 0,
              completo: true,
              leidos_del_mes: actosMes.length,
              nota: `No consta ningún boletín publicado el ${fecha}. El último número cargado en el mes es del ${[...new Set(anteriores)].at(-1) ?? 'ninguno'}; el BOPV no publica sábados, domingos ni festivos.`,
              disposiciones: [],
            };
          }
          const numero = Number(delDiaMes[0]!.numero.split('/')[0]);
          let disposiciones: Acto[];
          let aviso: string | undefined;
          try {
            disposiciones = await pedirOficial(fetchImpl, cacheOficial, anio, mes, numero, fecha);
          } catch {
            disposiciones = delDiaMes;
            aviso = `No se ha podido leer el sumario oficial del BOPV n.º ${numero}: esta respuesta es una selección parcial de la API (${delDiaMes.length} actos) y puede faltar parte de la sección ANUNCIOS.`;
          }
          return {
            fecha,
            numero: String(numero),
            total: disposiciones.length,
            completo: aviso === undefined,
            leidos_del_mes: actosMes.length,
            aviso,
            nota: undefined,
            disposiciones,
          };
        }),
    );
    s.registerTool(
      'buscar_bopv',
      {
        title: 'Buscar disposiciones en el BOPV',
        description:
          'Busca disposiciones del BOPV por palabras del título y sección o subsección opcional, entre dos fechas (máximo tres meses). Lee los sumarios oficiales de los boletines del rango (incluida la sección ANUNCIOS) y devuelve resultados paginados con el total y los enlaces oficiales. Si algún sumario oficial no se puede leer, avisa de que esos días son una selección parcial.',
        inputSchema: entradaBuscar,
        annotations: READ_ONLY_EXTERNAL,
      },
      ({ texto, seccion, desde, hasta, limite, offset }) =>
        run(FUENTE, async () => {
          if (desde > hasta)
            throw new SourceError('La fecha inicial debe ser anterior o igual a la final.');
          const meses = mesesEntre(desde, hasta);
          if (meses.length > 3)
            throw new SourceError(
              'El rango no puede pasar de tres meses: estrecha `desde` y `hasta`.',
            );
          const w = words(texto);
          const porMes = await Promise.all(
            meses.map((m) => pedirMes(fetchImpl, cacheMes, m.anio, m.mes)),
          );
          // Se procesa cada boletín una sola vez: su fecha y su número salen del mes de la API.
          const boletines = new Map<
            string,
            { anio: number; mes: number; numero: number; api: Acto[] }
          >();
          for (const acto of porMes.flat()) {
            if (acto.fecha < desde || acto.fecha > hasta) continue;
            const existente = boletines.get(acto.fecha);
            if (existente) existente.api.push(acto);
            else
              boletines.set(acto.fecha, {
                anio: Number(acto.fecha.slice(0, 4)),
                mes: Number(acto.fecha.slice(5, 7)),
                numero: Number(acto.numero.split('/')[0]),
                api: [acto],
              });
          }
          const entradas = [...boletines.entries()];
          const actos: Acto[] = [];
          const parciales: string[] = [];
          // En tandas para no lanzar decenas de peticiones a la vez al portal vasco.
          for (let i = 0; i < entradas.length; i += 8) {
            const tanda = entradas.slice(i, i + 8);
            const resueltos = await Promise.all(
              tanda.map(async ([fecha, b]) => {
                try {
                  return {
                    actos: await pedirOficial(
                      fetchImpl,
                      cacheOficial,
                      b.anio,
                      b.mes,
                      b.numero,
                      fecha,
                    ),
                    parcial: false,
                    fecha,
                  };
                } catch {
                  return { actos: b.api, parcial: true, fecha };
                }
              }),
            );
            for (const resuelto of resueltos) {
              actos.push(...resuelto.actos);
              if (resuelto.parcial) parciales.push(resuelto.fecha);
            }
          }
          parciales.sort();
          const encontrados = actos
            .filter((a) => a.fecha >= desde && a.fecha <= hasta)
            .filter((a) => matches(a.titulo, w))
            .filter(
              (a) =>
                !seccion ||
                fold(a.seccion).includes(fold(seccion)) ||
                fold(a.subseccion ?? '').includes(fold(seccion)),
            )
            .sort((a, b) => b.fecha.localeCompare(a.fecha) || a.orden - b.orden);
          return {
            desde,
            hasta,
            texto: texto ?? null,
            seccion: seccion ?? null,
            total: encontrados.length,
            leidos: actos.length,
            completo: parciales.length === 0,
            aviso:
              parciales.length > 0
                ? `No se ha podido leer el sumario oficial de ${parciales.length} ${parciales.length === 1 ? 'boletín' : 'boletines'} (${parciales.join(', ')}): esos días son una selección parcial de la API y puede faltar parte de la sección ANUNCIOS.`
                : undefined,
            offset,
            siguiente_offset: offset + limite < encontrados.length ? offset + limite : null,
            resultados: encontrados.slice(offset, offset + limite),
          };
        }),
    );
  });
}
