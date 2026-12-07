// Servidor MCP de CartoCiudad (IGN/CNIG): geocodificación directa (una dirección a coordenadas)
// e inversa (unas coordenadas a la dirección más cercana). Solo se devuelven datos del callejero y
// del portal: ni personas ni titulares, aunque el portal traiga referencia catastral.
import { z } from 'zod';
import { READ_ONLY_EXTERNAL, run, server, SourceError, type Fetch } from './comun';

const BASE = 'https://www.cartociudad.es/geocoder/api/geocoder';
const FUENTE =
  'Fuente original: CartoCiudad, Instituto Geográfico Nacional (IGN) y Centro Nacional de Información Geográfica (CNIG). La posición es aproximada: comprueba la dirección en el portal oficial.';

const INSTRUCCIONES = `CartoCiudad geocodifica direcciones de España a partir del callejero oficial.
- geocodificar_direccion busca una dirección completa (vía, número, municipio, provincia) y devuelve su mejor coincidencia con coordenadas, municipio, provincia y código postal.
- geocodificar_inverso hace lo contrario: de unas coordenadas devuelve la dirección o el portal más cercano.
- Las coordenadas van en grados decimales WGS84 (lat entre -90 y 90; lon entre -180 y 180). En España, lat positiva y lon negativa.
- Si no hay coincidencia se dice; no se inventa una dirección ni unas coordenadas.
${FUENTE}`;

const direccion = z
  .string()
  .trim()
  .min(3)
  .max(300)
  .describe('Dirección en España: vía, número y municipio, por ejemplo «Calle Mayor 1, Madrid».');
const latitud = z
  .number()
  .min(-90)
  .max(90)
  .describe('Latitud en grados decimales, por ejemplo 40.4168.');
const longitud = z
  .number()
  .min(-180)
  .max(180)
  .describe('Longitud en grados decimales, por ejemplo -3.7038.');

const entradaDireccion = z.object({ direccion });
const entradaReverso = z.object({ lat: latitud, lon: longitud });

// El callejero devuelve mucho más; se exige lo que se usa y se tolera lo cosmético que puede faltar.
const lugar = z.object({
  id: z.string(),
  type: z.string(),
  address: z.string(),
  province: z.string(),
  muni: z.string(),
  comunidadAutonoma: z.string(),
  poblacion: z.string(),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  postalCode: z.string().nullable().optional(),
  tip_via: z.string().nullable().optional(),
  portalNumber: z.number().int().nullable().optional(),
  refCatastral: z.string().nullable().optional(),
});

const resumen = (r: z.output<typeof lugar>) => ({
  id: r.id,
  tipo: r.type,
  direccion: r.address,
  via: r.tip_via ?? null,
  portal: r.portalNumber ?? null,
  municipio: r.muni,
  provincia: r.province,
  comunidad_autonoma: r.comunidadAutonoma,
  poblacion: r.poblacion,
  codigo_postal: r.postalCode ?? null,
  coordenadas: { lat: r.lat, lon: r.lng },
  referencia_catastral: r.refCatastral ?? null,
});

const ilegible = () =>
  new SourceError('CartoCiudad respondió algo que no se puede leer. Prueba más tarde.');

async function leer(fetchImpl: Fetch, url: URL, ausente: string) {
  let response: Response;
  try {
    response = await fetchImpl(url.toString(), {
      headers: { Accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new SourceError('CartoCiudad no responde. Prueba más tarde.');
  }
  // Sin coincidencias responde 204 sin cuerpo.
  if (response.status === 204) throw new SourceError(ausente, 204);
  if (response.status === 429)
    throw new SourceError('CartoCiudad recibe demasiadas consultas. Prueba más tarde.', 429);
  if (!response.ok)
    throw new SourceError(`CartoCiudad respondió ${response.status}.`, response.status);
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw ilegible();
  }
  const parsed = lugar.safeParse(body);
  if (!parsed.success) throw ilegible();
  return resumen(parsed.data);
}

const TTL = 10 * 60 * 1000;
type Resumen = ReturnType<typeof resumen>;
type Cache = Map<string, { at: number; data: Promise<Resumen> }>;

async function pedir(fetchImpl: Fetch, cache: Cache, url: URL, ausente: string) {
  const clave = url.toString();
  const hit = cache.get(clave);
  if (hit && Date.now() - hit.at < TTL) return hit.data;
  const data = leer(fetchImpl, url, ausente);
  if (cache.size >= 500) cache.clear();
  cache.set(clave, { at: Date.now(), data });
  data.catch(() => cache.delete(clave));
  return data;
}

export function createCartociudadMcp(fetchImpl: Fetch = fetch) {
  const cache: Cache = new Map();
  return server(
    { name: 'reforma-digital-cartociudad', title: 'CartoCiudad' },
    INSTRUCCIONES,
    (s) => {
      s.registerTool(
        'geocodificar_direccion',
        {
          title: 'Geocodificar una dirección',
          description:
            'Dirección de España (vía, número, municipio) a su mejor coincidencia: coordenadas, municipio, provincia, código postal y referencia catastral del portal si la hay.',
          inputSchema: entradaDireccion,
          annotations: READ_ONLY_EXTERNAL,
        },
        ({ direccion: q }) =>
          run(FUENTE, () => {
            const url = new URL(`${BASE}/find`);
            url.searchParams.set('q', q);
            return pedir(
              fetchImpl,
              cache,
              url,
              'No se ha encontrado esa dirección. Prueba con el municipio o la provincia.',
            );
          }),
      );
      s.registerTool(
        'geocodificar_inverso',
        {
          title: 'Geocodificar unas coordenadas',
          description:
            'Coordenadas (lat, lon) en grados decimales a la dirección o portal más cercano, con municipio, provincia y código postal.',
          inputSchema: entradaReverso,
          annotations: READ_ONLY_EXTERNAL,
        },
        ({ lat, lon }) =>
          run(FUENTE, () => {
            const url = new URL(`${BASE}/reverseGeocode`);
            url.searchParams.set('lat', String(lat));
            url.searchParams.set('lon', String(lon));
            return pedir(
              fetchImpl,
              cache,
              url,
              'No se ha encontrado ninguna dirección en esas coordenadas.',
            );
          }),
      );
    },
  );
}
