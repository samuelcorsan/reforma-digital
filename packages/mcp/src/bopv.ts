// Servidor MCP del Boletín Oficial del País Vasco (BOPV/EHAA): el sumario de cada número y la
// búsqueda de disposiciones, desde la API REST oficial de Open Data Euskadi. Solo se devuelven
// metadatos y enlaces: el texto íntegro está en el documento oficial enlazado.
import { z } from 'zod';
import {
  fold,
  matches,
  READ_ONLY_EXTERNAL,
  run,
  server,
  SourceError,
  words,
  type Fetch,
} from './comun';

const BASE = 'https://api.euskadi.eus/bopv/administrative-acts';
const FUENTE =
  'Fuente original: Boletín Oficial del País Vasco (EHAA), Gobierno Vasco (IVAP), licencia CC BY 4.0. El texto oficial está en el PDF enlazado.';

const INSTRUCTIONS = `Boletín Oficial del País Vasco (BOPV/EHAA).
- sumario_bopv da las disposiciones de un número por su fecha de publicación, con sección, organismo, rango y enlace al PDF oficial.
- buscar_bopv busca por palabras del título entre dos fechas (como mucho tres meses), con paginación por limite y offset.
- La API no filtra por fecha ni por texto: el servidor lee el mes completo y filtra. Cada respuesta dice cuántos actos se han leído.
- publishDate viene en UTC: las fechas se devuelven convertidas a hora de Madrid.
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
    .describe('Parte de la sección, por ejemplo «OTRAS DISPOSICIONES».'),
  desde: z.iso.date().describe('Primera fecha de publicación, AAAA-MM-DD.'),
  hasta: z.iso.date().describe('Última fecha de publicación, AAAA-MM-DD.'),
  limite: z.number().int().min(1).max(50).default(20).describe('Resultados por página (20).'),
  offset: z.number().int().min(0).default(0).describe('Resultados a saltar.'),
});

// El acto trae el texto íntegro en HTML (varios KB por pieza): no entra en el esquema y se descarta.
const acto = z.object({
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
const pagina = z.object({ totalItems: z.number(), totalPages: z.number(), items: z.array(acto) });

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

const resumen = (a: z.output<typeof acto>) => ({
  id: a.id,
  numero: `${a.numBulletin}/${a.publishDate.slice(0, 4)}`,
  orden: Number(a.numOrder),
  fecha: diaDe(a.publishDate),
  titulo: a.name,
  seccion: a.section,
  rango: a.normativeRange ?? null,
  organismo: a.issuingBody ?? null,
  departamento: a.department ?? null,
  pdf: enlace(a.downloadable?.find((d) => d.format === 'pdf')?.url),
  ficha: enlace(a.mainEntityOfPage),
});

const ilegible = () =>
  new SourceError('El BOPV respondió algo que no se puede leer. Prueba más tarde.');

const TTL = 10 * 60 * 1000;
type Cache = Map<string, { at: number; data: Promise<z.output<typeof acto>[]> }>;

async function descargarMes(fetchImpl: Fetch, anio: number, mes: number) {
  const actos: z.output<typeof acto>[] = [];
  let paginaActual = 1;
  // Un mes tiene unos cientos de actos; el tope corta un bucle si la fuente deja de paginar.
  while (paginaActual <= 50) {
    const url = `${BASE}/${anio}/${mes}?lang=SPANISH&itemsOfPage=100&currentPage=${paginaActual}`;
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
    actos.push(...parsed.data.items);
    if (paginaActual >= parsed.data.totalPages) break;
    paginaActual++;
  }
  return actos;
}

function pedir(fetchImpl: Fetch, cache: Cache, anio: number, mes: number) {
  const clave = `${anio}/${mes}`;
  const hit = cache.get(clave);
  if (hit && Date.now() - hit.at < TTL) return hit.data;
  const data = descargarMes(fetchImpl, anio, mes);
  if (cache.size >= 100) cache.clear();
  cache.set(clave, { at: Date.now(), data });
  data.catch(() => cache.delete(clave));
  return data;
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
  const cache: Cache = new Map();
  return server({ name: 'reforma-digital-bopv', title: 'BOPV (EHAA)' }, INSTRUCTIONS, (s) => {
    s.registerTool(
      'sumario_bopv',
      {
        title: 'Sumario de un número del BOPV',
        description:
          'Las disposiciones publicadas en el BOPV en una fecha, con su número de boletín, sección, organismo, rango y enlaces al PDF y a la ficha oficiales.',
        inputSchema: entradaSumario,
        annotations: READ_ONLY_EXTERNAL,
      },
      ({ fecha }) =>
        run(FUENTE, async () => {
          const actos = await pedir(
            fetchImpl,
            cache,
            Number(fecha.slice(0, 4)),
            Number(fecha.slice(5, 7)),
          );
          const delDia = actos
            .filter((a) => diaDe(a.publishDate) === fecha)
            .sort((a, b) => Number(a.numOrder) - Number(b.numOrder));
          const anteriores = actos
            .map((a) => diaDe(a.publishDate))
            .filter((d) => d <= fecha)
            .sort();
          return {
            fecha,
            numero: delDia[0]?.numBulletin ?? null,
            total: delDia.length,
            leidos_del_mes: actos.length,
            nota:
              delDia.length === 0
                ? `No consta ningún boletín publicado el ${fecha}. El último número cargado en el mes es del ${[...new Set(anteriores)].at(-1) ?? 'ninguno'}; el BOPV no publica sábados, domingos ni festivos.`
                : undefined,
            disposiciones: delDia.map(resumen),
          };
        }),
    );
    s.registerTool(
      'buscar_bopv',
      {
        title: 'Buscar disposiciones en el BOPV',
        description:
          'Busca disposiciones del BOPV por palabras del título y sección opcional, entre dos fechas (máximo tres meses). Devuelve resultados paginados con el total y los enlaces oficiales.',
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
            meses.map((m) => pedir(fetchImpl, cache, m.anio, m.mes)),
          );
          const actos = porMes.flat();
          const encontrados = actos
            .filter((a) => {
              const dia = diaDe(a.publishDate);
              return dia >= desde && dia <= hasta;
            })
            .filter((a) => matches(a.name, w))
            .filter((a) => !seccion || fold(a.section).includes(fold(seccion)))
            .sort(
              (a, b) =>
                diaDe(b.publishDate).localeCompare(diaDe(a.publishDate)) ||
                Number(a.numOrder) - Number(b.numOrder),
            );
          return {
            desde,
            hasta,
            texto: texto ?? null,
            seccion: seccion ?? null,
            total: encontrados.length,
            leidos: actos.length,
            offset,
            siguiente_offset: offset + limite < encontrados.length ? offset + limite : null,
            resultados: encontrados.slice(offset, offset + limite).map(resumen),
          };
        }),
    );
  });
}
