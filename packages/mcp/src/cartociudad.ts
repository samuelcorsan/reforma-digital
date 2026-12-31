// Servidor MCP de CartoCiudad (IGN/CNIG): geocodificación directa (una dirección a coordenadas)
// e inversa (unas coordenadas a la dirección más cercana). Solo se devuelven datos del callejero y
// del portal: ni personas ni titulares, aunque el portal traiga referencia catastral.
import { z } from 'zod';
import { fold, READ_ONLY_EXTERNAL, run, server, SourceError, type Fetch } from './comun';

const BASE = 'https://www.cartociudad.es/geocoder/api/geocoder';
const FUENTE =
  'Fuente original: CartoCiudad, Instituto Geográfico Nacional (IGN) y Centro Nacional de Información Geográfica (CNIG). La posición es aproximada: comprueba la dirección en el portal oficial.';

const INSTRUCCIONES = `CartoCiudad geocodifica direcciones de España a partir del callejero oficial.
- geocodificar_direccion busca una dirección (vía, número, municipio, provincia) y devuelve varias coincidencias ordenadas por probabilidad, con coordenadas, municipio, provincia y código postal. Cada opción avisa si no coincide con el municipio o el número pedidos; si ninguna coincide, la respuesta lo indica.
- geocodificar_inverso hace lo contrario: de unas coordenadas devuelve la dirección o el portal más cercano.
- Las coordenadas van en grados decimales WGS84 (lat entre -90 y 90; lon entre -180 y 180). En España, lat positiva y lon negativa.
- Si no hay coincidencia se dice; no se inventa una dirección ni unas coordenadas. No des por buena una opción que el propio resultado marque como no coincidente.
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
// La API manda null en los campos de municipio, provincia, dirección o población cuando busca por
// código postal, y en población cuando no la conoce.
const lugar = z.object({
  id: z.string(),
  type: z.string(),
  address: z.string().nullable(),
  province: z.string().nullable(),
  muni: z.string().nullable(),
  comunidadAutonoma: z.string().nullable(),
  poblacion: z.string().nullable(),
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

type Resumen = ReturnType<typeof resumen>;

const ilegible = () =>
  new SourceError('CartoCiudad respondió algo que no se puede leer. Prueba más tarde.');

const interpretarLugar = (body: unknown): Resumen => {
  const parsed = lugar.safeParse(body);
  if (!parsed.success) throw ilegible();
  return resumen(parsed.data);
};

const interpretarLugares =
  (ausente: string) =>
  (body: unknown): Resumen[] => {
    const parsed = z.array(lugar).safeParse(body);
    if (!parsed.success) throw ilegible();
    if (parsed.data.length === 0) throw new SourceError(ausente);
    return parsed.data.map(resumen);
  };

async function descargar(fetchImpl: Fetch, url: URL, ausente: string): Promise<unknown> {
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
  // Sin coincidencias responde 204 sin cuerpo (y /candidates, a veces, 200 con una lista vacía).
  if (response.status === 204) throw new SourceError(ausente, 204);
  if (response.status === 429)
    throw new SourceError('CartoCiudad recibe demasiadas consultas. Prueba más tarde.', 429);
  if (!response.ok)
    throw new SourceError(`CartoCiudad respondió ${response.status}.`, response.status);
  try {
    return await response.json();
  } catch {
    throw ilegible();
  }
}

const TTL = 10 * 60 * 1000;
type Cache<T> = Map<string, { at: number; data: Promise<T> }>;

async function pedir<T>(
  fetchImpl: Fetch,
  cache: Cache<T>,
  url: URL,
  ausente: string,
  interpretar: (body: unknown) => T,
): Promise<T> {
  const clave = url.toString();
  const hit = cache.get(clave);
  if (hit && Date.now() - hit.at < TTL) return hit.data;
  const data = descargar(fetchImpl, url, ausente).then(interpretar);
  if (cache.size >= 500) cache.clear();
  cache.set(clave, { at: Date.now(), data });
  data.catch(() => cache.delete(clave));
  return data;
}

/** Variantes de un nombre oficial separadas por «/» (p. ej. «Pamplona/Iruña»), sin tildes. */
const variantes = (nombre: string | null) =>
  nombre
    ? fold(nombre)
        .split('/')
        .map((parte) => parte.trim())
        .filter((parte) => parte.length >= 2)
    : [];

/** Si el texto contiene la frase completa como palabras, no como trozo de otra palabra. */
const contiene = (texto: string, frase: string) => {
  if (!frase) return false;
  const escapada = frase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^a-z0-9])${escapada}($|[^a-z0-9])`).test(texto);
};

/** Municipio o provincia que va después de la última coma («Calle Mayor 1, Pamplona»). */
const colaMunicipio = (q: string) => {
  const partes = q
    .split(',')
    .map((parte) => parte.trim())
    .filter(Boolean);
  if (partes.length < 2) return null;
  const cola = partes
    .at(-1)!
    .replace(/^\d{5}\s+/, '')
    .replace(/\s+\d{5}$/, '')
    .trim();
  return cola.length >= 2 && /\p{L}/u.test(cola) ? cola : null;
};

/** Números de portal pedidos (de 1 a 4 cifras; se descartan los códigos postales de 5). */
const numerosPedidos = (q: string) =>
  (q.match(/(?<!\d)\d{1,4}(?!\d)/g) ?? []).map(Number);

const evaluarCandidatos = (q: string, resultados: Resumen[]) => {
  const consulta = fold(q);
  const municipioIndicado = colaMunicipio(q);
  const numeros = numerosPedidos(q);
  // La API ordena a veces primero un resultado de otro municipio: se comprueba cada opción contra
  // el municipio (o la población) y el número que aparecen en la dirección pedida.
  const coincidePorNombre = resultados.map((r) =>
    [...variantes(r.municipio), ...variantes(r.poblacion)].some((v) => contiene(consulta, v)),
  );
  const hayNombre = coincidePorNombre.some(Boolean);

  const evaluados = resultados.map((r, i) => {
    let coincide_municipio: boolean | null;
    if (municipioIndicado) {
      const provinciaSolicitada = variantes(r.provincia).some((v) =>
        contiene(fold(municipioIndicado), v),
      );
      coincide_municipio = coincidePorNombre[i] === true || provinciaSolicitada;
    } else {
      coincide_municipio = coincidePorNombre[i] ? true : hayNombre ? false : null;
    }
    const coincide_numero =
      numeros.length === 0 ? null : r.portal !== null && numeros.includes(r.portal);

    const avisos: string[] = [];
    if (coincide_municipio === false) {
      avisos.push(
        municipioIndicado
          ? `El municipio (${r.municipio ?? 'desconocido'}) no coincide con el indicado («${municipioIndicado}»).`
          : `El municipio (${r.municipio ?? 'desconocido'}) no coincide con el de la dirección.`,
      );
    }
    if (coincide_numero === false) {
      avisos.push(
        r.portal === null
          ? `La coincidencia no tiene número de portal; se pidió ${numeros.join(', ')}.`
          : `El número de portal (${r.portal}) no coincide con el pedido (${numeros.join(', ')}).`,
      );
    }
    return { ...r, coincide_municipio, coincide_numero, avisos };
  });

  const puntos = (c: (typeof evaluados)[number]) =>
    (c.coincide_municipio === true ? 2 : c.coincide_municipio === null ? 1 : 0) * 2 +
    (c.coincide_numero === true ? 2 : c.coincide_numero === null ? 1 : 0);
  const ordenados = [...evaluados].sort((a, b) => puntos(b) - puntos(a));

  const sinCorrespondencia: string[] = [];
  const hayMunicipioOk = ordenados.some((c) => c.coincide_municipio === true);
  const hayNumeroOk = ordenados.some((c) => c.coincide_numero === true);
  if (municipioIndicado && !hayMunicipioOk) {
    sinCorrespondencia.push(`el municipio indicado («${municipioIndicado}»)`);
  }
  if (numeros.length > 0 && !hayNumeroOk) {
    sinCorrespondencia.push(`el número indicado (${numeros.join(', ')})`);
  }
  const compatible = ordenados.some(
    (c) => c.coincide_municipio !== false && c.coincide_numero !== false,
  );
  let aviso: string | undefined;
  if (sinCorrespondencia.length > 0) {
    aviso = `Ninguna coincidencia se corresponde con ${sinCorrespondencia.join(' ni ')}. Revisa las opciones antes de darla por buena.`;
  } else if (!compatible) {
    aviso =
      'Ninguna coincidencia cumple a la vez el municipio y el número indicados. Revisa las opciones antes de darla por buena.';
  }
  return {
    consulta: q,
    ...(aviso ? { aviso } : {}),
    resultados: ordenados,
  };
};

export function createCartociudadMcp(fetchImpl: Fetch = fetch) {
  const cacheLugar: Cache<Resumen> = new Map();
  const cacheLugares: Cache<Resumen[]> = new Map();
  return server(
    { name: 'reforma-digital-cartociudad', title: 'CartoCiudad' },
    INSTRUCCIONES,
    (s) => {
      s.registerTool(
        'geocodificar_direccion',
        {
          title: 'Geocodificar una dirección',
          description:
            'Dirección de España (vía, número, municipio) a varias coincidencias ordenadas: coordenadas, municipio, provincia, código postal y referencia catastral del portal si la hay. Cada opción indica si coincide con el municipio y el número pedidos, y se avisa si ninguna coincide.',
          inputSchema: entradaDireccion,
          annotations: READ_ONLY_EXTERNAL,
        },
        ({ direccion: q }) =>
          run(FUENTE, async () => {
            const url = new URL(`${BASE}/candidates`);
            url.searchParams.set('q', q);
            const ausente =
              'No se ha encontrado esa dirección. Prueba con el municipio o la provincia.';
            const resultados = await pedir(
              fetchImpl,
              cacheLugares,
              url,
              ausente,
              interpretarLugares(ausente),
            );
            return evaluarCandidatos(q, resultados);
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
              cacheLugar,
              url,
              'No se ha encontrado ninguna dirección en esas coordenadas.',
              interpretarLugar,
            );
          }),
      );
    },
  );
}
