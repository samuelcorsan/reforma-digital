// Servidor MCP del Parlamento Europeo (API de datos abiertos v2): eurodiputados en activo,
// textos aprobados en el Pleno y su ficha. Solo se devuelven datos del mandato público: ni
// correos, ni fechas de nacimiento, ni fotos de los diputados.
import { z } from 'zod';
import { READ_ONLY_EXTERNAL, run, server, SourceError, type Fetch } from './comun';

const BASE = 'https://data.europarl.europa.eu/api/v2';
const FUENTE =
  'Fuente original: Parlamento Europeo, datos abiertos, licencia CC BY 4.0. Los documentos oficiales están enlazados: compruébalos antes de citarlos.';
const CABECERAS = {
  Accept: 'application/ld+json',
  'User-Agent': 'reforma-digital-mcp/0.1 (+https://github.com/samuelcorsan/reforma-digital)',
};

const INSTRUCCIONES = `Datos abiertos del Parlamento Europeo (API v2, JSON-LD).
- eurodiputados_actuales lista los diputados en activo, por país de representación (ISO 3166-1 alfa-2, por ejemplo ES) y por grupo político (por ejemplo PPE, S&D, Renew, Verts/ALE).
- buscar_textos_aprobados busca los textos aprobados en el Pleno por título, contenido, año e idioma. Sin filtros devuelve los últimos.
- ver_texto_aprobado abre la ficha de un texto (id como TA-10-2025-0328) con sus títulos y los enlaces oficiales en cada idioma.
- Las respuestas se paginan con limite y offset; si hay más, se devuelve el siguiente offset.
${FUENTE}`;

const idioma = z
  .string()
  .regex(/^[a-z]{2}$/, 'Usa un código de idioma de dos letras, por ejemplo es.')
  .default('es')
  .describe('Idioma de los títulos y documentos (ISO 639-1). Por defecto, es.');
const limite = z.number().int().min(1).max(50).default(10).describe('Resultados por página (10).');
const offset = z.number().int().min(0).default(0).describe('Resultados a saltar.');

const entradaDiputados = z.object({
  pais: z
    .string()
    .regex(/^[A-Za-z]{2}$/, 'Usa el código de país de dos letras, por ejemplo ES.')
    .transform((valor) => valor.toUpperCase())
    .optional()
    .describe('País de representación (ISO 3166-1 alfa-2), por ejemplo ES.'),
  grupo: z
    .string()
    .max(50)
    .optional()
    .describe('Grupo político por su sigla, por ejemplo PPE, S&D, Renew o Verts/ALE.'),
  limite,
  offset,
});

const entradaTextos = z.object({
  titulo: z.string().max(200).optional().describe('Palabras que deben aparecer en el título.'),
  texto: z.string().max(200).optional().describe('Palabras buscadas en el contenido del texto.'),
  anio: z
    .number()
    .int()
    .min(1979)
    .max(2100)
    .optional()
    .describe('Año del documento, por ejemplo 2025.'),
  idioma,
  limite,
  offset,
});

const entradaTexto = z.object({
  id: z
    .string()
    .regex(/^[A-Z]{1,3}-\d+-\d{4}-\d{4}$/i, 'Usa el id del texto, por ejemplo TA-10-2025-0328.')
    .describe('Id del texto aprobado, por ejemplo TA-10-2025-0328.'),
  idioma,
});

const diputado = z.object({
  id: z.string(),
  identifier: z.string().optional(),
  label: z.string(),
  familyName: z.string().optional(),
  givenName: z.string().optional(),
  'api:country-of-representation': z.string().optional(),
  'api:political-group': z.string().optional(),
});

const manifestacion = z.object({
  id: z.string(),
  media_type: z.string().optional(),
  is_exemplified_by: z.string().optional(),
});
const expresion = z.object({
  id: z.string(),
  is_embodied_by: z.array(manifestacion).optional(),
});
const texto = z.object({
  id: z.string(),
  epNumber: z.string().optional(),
  document_date: z.iso.date().optional(),
  label: z.string().optional(),
  title_dcterms: z.record(z.string(), z.string()).optional(),
  is_realized_by: z.array(expresion).optional(),
});

const coleccion = <T extends z.ZodType>(item: T) => z.object({ data: z.array(item) });
const individual = <T extends z.ZodType>(item: T) =>
  z.object({ data: z.union([item, z.array(item)]) });

/** Un enlace solo se devuelve si es HTTPS oficial del Parlamento Europeo. */
function enlace(valor: string | undefined) {
  if (!valor) return null;
  const url = URL.parse(valor, 'https://data.europarl.europa.eu/');
  if (!url) return null;
  const oficial = ['data.europarl.europa.eu', 'www.europarl.europa.eu'];
  if (
    url.protocol !== 'https:' ||
    !oficial.includes(url.hostname) ||
    url.port !== '' ||
    url.username !== '' ||
    url.password !== ''
  )
    return null;
  return url.toString();
}

const ilegible = () =>
  new SourceError('El Parlamento Europeo respondió algo que no se puede leer. Prueba más tarde.');

async function leer<T extends z.ZodType>(
  fetchImpl: Fetch,
  ruta: string,
  params: URLSearchParams,
  schema: T,
): Promise<z.output<T>> {
  const url = new URL(`${BASE}${ruta}`);
  url.search = params.toString();
  let response: Response;
  try {
    response = await fetchImpl(url.toString(), {
      headers: CABECERAS,
      redirect: 'error',
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new SourceError('El Parlamento Europeo no responde. Prueba más tarde.');
  }
  if (response.status === 429)
    throw new SourceError(
      'El Parlamento Europeo recibe demasiadas peticiones. Prueba más tarde.',
      429,
    );
  if (response.status === 400)
    throw new SourceError('La consulta no es válida: revisa los filtros y el idioma.', 400);
  if (!response.ok)
    throw new SourceError(`El Parlamento Europeo respondió ${response.status}.`, response.status);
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

const TTL = 10 * 60 * 1000;
type Cache = Map<string, { at: number; data: Promise<unknown> }>;

async function pedir<T extends z.ZodType>(
  fetchImpl: Fetch,
  cache: Cache,
  ruta: string,
  params: URLSearchParams,
  schema: T,
): Promise<z.output<T>> {
  const clave = `${ruta}?${params}`;
  const hit = cache.get(clave);
  if (hit && Date.now() - hit.at < TTL) return hit.data as Promise<z.output<T>>;
  const data = leer(fetchImpl, ruta, params, schema);
  if (cache.size >= 500) cache.clear();
  cache.set(clave, { at: Date.now(), data });
  data.catch(() => cache.delete(clave));
  return data;
}

const siguiente = (devueltos: number, limite: number, offset: number) =>
  devueltos === limite ? offset + limite : null;

const tituloDe = (t: z.output<typeof texto>, idiomaPedido: string) =>
  t.title_dcterms?.[idiomaPedido] ?? t.label ?? null;

/** El PDF oficial de la expresión en el idioma pedido (o de la primera disponible). */
function pdfDe(t: z.output<typeof texto>, idiomaPedido: string) {
  const expresion =
    t.is_realized_by?.find((e) => e.id.endsWith(`/${idiomaPedido}`)) ?? t.is_realized_by?.[0];
  const pdf = expresion?.is_embodied_by?.find(
    (m) => m.media_type === 'https://www.iana.org/assignments/media-types/application/pdf',
  );
  return enlace(pdf?.is_exemplified_by);
}

export function createParlamentoEuropeoMcp(fetchImpl: Fetch = fetch) {
  const cache: Cache = new Map();
  return server(
    { name: 'reforma-digital-parlamento-europeo', title: 'Parlamento Europeo' },
    INSTRUCCIONES,
    (s) => {
      s.registerTool(
        'eurodiputados_actuales',
        {
          title: 'Eurodiputados en activo',
          description:
            'Lista los eurodiputados en activo, filtrados por país de representación y grupo político. Devuelve nombre, país, grupo e identificador público; no datos de contacto ni personales.',
          inputSchema: entradaDiputados,
          annotations: READ_ONLY_EXTERNAL,
        },
        ({ pais, grupo, limite: l, offset: o }) =>
          run(FUENTE, async () => {
            const params = new URLSearchParams({ limit: String(l), offset: String(o) });
            if (pais) params.set('country-of-representation', pais);
            if (grupo) params.set('political-group', grupo);
            const { data } = await pedir(
              fetchImpl,
              cache,
              '/meps/show-current',
              params,
              coleccion(diputado),
            );
            const eurodiputados = data.map((d) => ({
              id: d.id,
              identificador: d.identifier ?? null,
              nombre: d.label,
              nombre_pila: d.givenName ?? null,
              apellidos: d.familyName ?? null,
              pais: d['api:country-of-representation'] ?? null,
              grupo_politico: d['api:political-group'] ?? null,
            }));
            return {
              total_devuelto: eurodiputados.length,
              siguiente_offset: siguiente(eurodiputados.length, l, o),
              eurodiputados,
            };
          }),
      );
      s.registerTool(
        'buscar_textos_aprobados',
        {
          title: 'Buscar textos aprobados',
          description:
            'Busca textos aprobados por el Pleno por título, contenido, año e idioma, con su fecha, número oficial y el PDF cuando está disponible. Sin filtros, devuelve los últimos.',
          inputSchema: entradaTextos,
          annotations: READ_ONLY_EXTERNAL,
        },
        ({ titulo, texto: consulta, anio, idioma: lang, limite: l, offset: o }) =>
          run(FUENTE, async () => {
            const params = new URLSearchParams({
              language: lang,
              limit: String(l),
              offset: String(o),
            });
            if (titulo) {
              params.set('title', titulo);
              params.set('search-language', lang);
            }
            if (consulta) {
              params.set('text', consulta);
              params.set('search-language', lang);
            }
            if (anio !== undefined) params.set('year', String(anio));
            const { data } = await pedir(
              fetchImpl,
              cache,
              '/adopted-texts',
              params,
              coleccion(texto),
            );
            const textos = data.map((t) => ({
              id: t.id.replace(/^eli\/dl\/doc\//, ''),
              numero_ep: t.epNumber ?? null,
              fecha: t.document_date ?? null,
              titulo: tituloDe(t, lang),
              pdf: pdfDe(t, lang),
            }));
            return {
              total_devuelto: textos.length,
              siguiente_offset: siguiente(textos.length, l, o),
              textos,
            };
          }),
      );
      s.registerTool(
        'ver_texto_aprobado',
        {
          title: 'Ver un texto aprobado',
          description:
            'Ficha de un texto aprobado por el Pleno (id como TA-10-2025-0328): títulos en los idiomas publicados y enlaces oficiales por idioma y formato, solo en el dominio del Parlamento Europeo.',
          inputSchema: entradaTexto,
          annotations: READ_ONLY_EXTERNAL,
        },
        ({ id, idioma: lang }) =>
          run(FUENTE, async () => {
            const { data } = await pedir(
              fetchImpl,
              cache,
              `/adopted-texts/${encodeURIComponent(id.toUpperCase())}`,
              new URLSearchParams(),
              individual(texto),
            );
            const t = Array.isArray(data) ? data[0] : data;
            if (!t) throw new SourceError('No se ha encontrado ese texto.');
            const documentos = (t.is_realized_by ?? []).flatMap((e) => {
              const codigo = e.id.split('/').at(-1) ?? '';
              return (e.is_embodied_by ?? []).map((m) => ({
                idioma: codigo,
                formato: m.media_type?.split('/').at(-1) ?? null,
                enlace: enlace(m.is_exemplified_by),
              }));
            });
            return {
              id: t.id.replace(/^eli\/dl\/doc\//, ''),
              numero_ep: t.epNumber ?? null,
              fecha: t.document_date ?? null,
              titulos: t.title_dcterms ?? {},
              titulo: tituloDe(t, lang),
              pdf: pdfDe(t, lang),
              documentos,
            };
          }),
      );
    },
  );
}
