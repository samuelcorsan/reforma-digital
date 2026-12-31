// Servidor MCP del Boletín Oficial de Navarra (BON): el sumario de cada número y la búsqueda de
// anuncios, desde las páginas públicas del portal. Solo se devuelven títulos y enlaces a cada
// anuncio: el texto íntegro está en la ficha oficial enlazada.
import { z } from 'zod';
import {
  decode,
  matches,
  READ_ONLY_EXTERNAL,
  run,
  server,
  SourceError,
  words,
  type Fetch,
} from './comun';

const BASE = 'https://bon.navarra.es/es/boletin/-/sumario';
const FUENTE =
  'Fuente original: Boletín Oficial de Navarra (BON), Gobierno de Navarra. El texto oficial está en cada anuncio enlazado.';

const INSTRUCTIONS = `Boletín Oficial de Navarra (BON).
- sumario_bon da las disposiciones de un número (año y número), con su sección y el enlace a cada anuncio.
- sumario_bon_por_fecha busca el número de una fecha y devuelve su sumario; si ese día no hubo boletín, dice cuál fue el último anterior.
- buscar_bon busca anuncios por palabras del título en un rango de números del mismo año (como mucho 31 números), con paginación.
- El portal no tiene API: se leen sus páginas de sumario, que ya separan ámbito, sección y subsección.
${FUENTE}`;

const entradaNumero = z.object({
  anio: z.number().int().min(1996).max(2100).describe('Año del boletín, por ejemplo 2026.'),
  numero: z.number().int().min(1).describe('Número del boletín en el año, por ejemplo 246.'),
});
const entradaFecha = z.object({
  fecha: z.iso.date().describe('Fecha de publicación, AAAA-MM-DD.'),
});
const entradaBuscar = z.object({
  texto: z
    .string()
    .min(2)
    .max(200)
    .describe('Palabras que deben aparecer en el título del anuncio.'),
  anio: z.number().int().min(1996).max(2100).describe('Año de los boletines.'),
  desde_numero: z.number().int().min(1).describe('Primer número del rango.'),
  hasta_numero: z
    .number()
    .int()
    .min(1)
    .describe('Último número del rango (como mucho 31 más que el primero).'),
  limite: z.number().int().min(1).max(50).default(20).describe('Resultados por página (20).'),
  offset: z.number().int().min(0).default(0).describe('Resultados a saltar.'),
});

type Anuncio = {
  indice: number;
  titulo: string;
  ambito: string | null;
  seccion: string | null;
  subseccion: string | null;
  url: string;
};
type Boletin = { anio: number; numero: number; fecha: string | null; anuncios: Anuncio[] };

const MESES: Record<string, number> = {
  enero: 1,
  febrero: 2,
  marzo: 3,
  abril: 4,
  mayo: 5,
  junio: 6,
  julio: 7,
  agosto: 8,
  septiembre: 9,
  octubre: 10,
  noviembre: 11,
  diciembre: 12,
};

const limpio = (html: string) =>
  decode(html.replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();

/** El portal contesta 200 sin sumario y con este texto cuando el número no existe. */
const sinResultados = (html: string) =>
  /no se han encontrado resultados/i.test(limpio(html));

function analizar(html: string, anio: number, numero: number): Boletin {
  const texto = limpio(html);
  const cabecera = /BOLETÍN Nº\s*(\d+)\s*-\s*(\d{1,2}) de (\w+) de (\d{4})/i.exec(texto);
  // Un número que no existe devuelve 200 con otra cosa (a veces el último): manda la cabecera.
  if (!cabecera || Number(cabecera[1]) !== numero)
    throw new SourceError(`No consta el boletín n.º ${numero} de ${anio}.`);
  const mes = MESES[(cabecera[3] ?? '').toLowerCase()];
  const fecha = mes
    ? `${cabecera[4] ?? ''}-${String(mes).padStart(2, '0')}-${(cabecera[2] ?? '').padStart(2, '0')}`
    : null;
  const anuncios: Anuncio[] = [];
  let ambito: string | null = null;
  let seccion: string | null = null;
  let subseccion: string | null = null;
  const marca =
    /<p class="hd[^"]*b-(ambito|seccion|subseccion)">([\s\S]*?)<\/p>|<a href="([^"]*\/anuncio\/-\/texto\/(\d+)\/(\d+)\/(\d+))" title="([^"]*)"/g;
  for (const m of html.matchAll(marca)) {
    if (m[1]) {
      const titulo = limpio(m[2] ?? '');
      if (m[1] === 'ambito') {
        ambito = titulo;
        seccion = null;
        subseccion = null;
      } else if (m[1] === 'seccion') {
        seccion = titulo;
        subseccion = null;
      } else subseccion = titulo;
      continue;
    }
    if (Number(m[4]) !== anio || Number(m[5]) !== numero) continue;
    const url = m[3] ? URL.parse(m[3]) : null;
    if (!url || url.protocol !== 'https:' || url.hostname !== 'bon.navarra.es') continue;
    anuncios.push({
      indice: Number(m[6]),
      titulo: decode(m[7] ?? '').trim(),
      ambito,
      seccion,
      subseccion,
      url: url.toString(),
    });
  }
  return { anio, numero, fecha, anuncios };
}

const TTL = 10 * 60 * 1000;
type Cache = Map<string, { at: number; data: Promise<Boletin> }>;

async function descargar(fetchImpl: Fetch, anio: number, numero: number): Promise<Boletin> {
  let response: Response;
  try {
    response = await fetchImpl(`${BASE}/${anio}/${numero}`, {
      headers: { Accept: 'text/html' },
      redirect: 'error',
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new SourceError('El BON no responde. Prueba más tarde.');
  }
  if (response.status === 429)
    throw new SourceError('El BON recibe demasiadas consultas. Prueba más tarde.', 429);
  if (!response.ok) throw new SourceError(`El BON respondió ${response.status}.`, response.status);
  let html: string;
  try {
    html = await response.text();
  } catch {
    throw new SourceError('El BON llegó cortado. Prueba más tarde.');
  }
  if (!html.includes('b-sumario')) {
    if (sinResultados(html))
      throw new SourceError(`No consta el boletín n.º ${numero} de ${anio}.`);
    throw new SourceError('El BON respondió algo que no se puede leer. Prueba más tarde.');
  }
  return analizar(html, anio, numero);
}

function pedir(fetchImpl: Fetch, cache: Cache, anio: number, numero: number) {
  const clave = `${anio}/${numero}`;
  const hit = cache.get(clave);
  if (hit && Date.now() - hit.at < TTL) return hit.data;
  const data = descargar(fetchImpl, anio, numero);
  if (cache.size >= 100) cache.clear();
  cache.set(clave, { at: Date.now(), data });
  data.catch(() => cache.delete(clave));
  return data;
}

/** El número de la fecha por búsqueda binaria en los números del año (las fechas crecen con el número). */
async function numeroDeFecha(fetchImpl: Fetch, cache: Cache, fecha: string) {
  const anio = Number(fecha.slice(0, 4));
  let bajo = 1;
  let alto = 400;
  let anterior: Boletin | null = null;
  while (bajo <= alto) {
    const medio = Math.floor((bajo + alto) / 2);
    let boletin: Boletin;
    try {
      boletin = await pedir(fetchImpl, cache, anio, medio);
    } catch (error) {
      if (error instanceof SourceError && /No consta/.test(error.message)) {
        alto = medio - 1;
        continue;
      }
      throw error;
    }
    if (!boletin.fecha) {
      alto = medio - 1;
      continue;
    }
    if (boletin.fecha === fecha) return { boletin, anterior };
    if (boletin.fecha < fecha) {
      anterior = boletin;
      bajo = medio + 1;
    } else alto = medio - 1;
  }
  return { boletin: null, anterior };
}

const resumen = (b: Boletin) => ({
  anio: b.anio,
  numero: b.numero,
  fecha: b.fecha,
  total: b.anuncios.length,
  anuncios: b.anuncios,
});

export function createBonMcp(fetchImpl: Fetch = fetch) {
  const cache: Cache = new Map();
  return server({ name: 'reforma-digital-bon', title: 'BON (Navarra)' }, INSTRUCTIONS, (s) => {
    s.registerTool(
      'sumario_bon',
      {
        title: 'Sumario de un número del BON',
        description:
          'Anuncios de un número del Boletín Oficial de Navarra (año y número), agrupados por ámbito y sección, con la fecha del boletín y el enlace a cada anuncio.',
        inputSchema: entradaNumero,
        annotations: READ_ONLY_EXTERNAL,
      },
      ({ anio, numero }) =>
        run(FUENTE, async () => resumen(await pedir(fetchImpl, cache, anio, numero))),
    );
    s.registerTool(
      'sumario_bon_por_fecha',
      {
        title: 'Sumario del BON de una fecha',
        description:
          'El número del Boletín Oficial de Navarra publicado en una fecha y su sumario. Si ese día no hubo boletín, lo dice y da el último anterior.',
        inputSchema: entradaFecha,
        annotations: READ_ONLY_EXTERNAL,
      },
      ({ fecha }) =>
        run(FUENTE, async () => {
          const { boletin, anterior } = await numeroDeFecha(fetchImpl, cache, fecha);
          if (!boletin)
            return {
              fecha,
              numero: null,
              total: 0,
              nota: `No consta ningún boletín publicado el ${fecha}. El anterior es el n.º ${anterior?.numero ?? 'ninguno'}${anterior?.fecha ? `, del ${anterior.fecha}` : ''}.`,
              anuncios: [],
            };
          return { ...resumen(boletin), nota: undefined };
        }),
    );
    s.registerTool(
      'buscar_bon',
      {
        title: 'Buscar anuncios en el BON',
        description:
          'Busca anuncios del Boletín Oficial de Navarra por palabras del título en un rango de números del mismo año (como mucho 31), con el total y paginación.',
        inputSchema: entradaBuscar,
        annotations: READ_ONLY_EXTERNAL,
      },
      ({ texto, anio, desde_numero, hasta_numero, limite, offset }) =>
        run(FUENTE, async () => {
          if (desde_numero > hasta_numero)
            throw new SourceError('El primer número debe ser menor o igual que el último.');
          if (hasta_numero - desde_numero > 30)
            throw new SourceError(
              'El rango no puede pasar de 31 números: estrecha `desde_numero` y `hasta_numero`.',
            );
          const w = words(texto);
          const numeros = Array.from(
            { length: hasta_numero - desde_numero + 1 },
            (_, i) => desde_numero + i,
          );
          const boletines = await Promise.all(
            numeros.map((n) =>
              pedir(fetchImpl, cache, anio, n).catch((error: unknown) => {
                if (error instanceof SourceError && /No consta/.test(error.message)) return null;
                throw error;
              }),
            ),
          );
          const encontrados = boletines
            .filter((b): b is Boletin => b !== null)
            .flatMap((b) => b.anuncios.map((a) => ({ ...a, boletin: b.numero, fecha: b.fecha })))
            .filter((a) => matches(a.titulo, w));
          return {
            texto,
            anio,
            desde_numero,
            hasta_numero,
            total: encontrados.length,
            offset,
            siguiente_offset: offset + limite < encontrados.length ? offset + limite : null,
            resultados: encontrados.slice(offset, offset + limite),
          };
        }),
    );
  });
}
