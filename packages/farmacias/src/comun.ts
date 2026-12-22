// Piezas comunes de los adaptadores (guardias/comun.py y http.py de farmacias-cli): las peticiones a las webs de los
// colegios, la forma de cada farmacia, los horarios y los nombres de municipio.

import type { Fetch } from '@reforma-digital/mcp/comun';
import { addDays } from '@reforma-digital/renfe/time';
import { SinCobertura, upstream, usage } from './errores';
import { buscarMunicipio, norm } from './territorio';

/**
 * Lo que una consulta necesita de fuera: la red y la hora, para poder fijarlas en los tests. `ahora` es la hora de pared
 * de Madrid, 'AAAA-MM-DDTHH:MM:SS'.
 */
export type Contexto = { fetch: Fetch; hoy: string; ahora: string };

const USER_AGENT = 'reforma-digital/farmacias (+https://reforma-digital.es/mcp/farmacias)';
const PLAZO = 20_000;
const INTERVALO = 1000;
const COLA_MAXIMA = 10_000;
const ultima = new Map<string, number>();

/** Como mucho una petición por segundo a cada web de colegio: son servidores pequeños. */
async function esperarTurno(url: string, fuente: string) {
  const host = new URL(url).host;
  const ahora = performance.now();
  // Se reserva el turno antes de esperar, para que dos llamadas a la vez no salgan juntas.
  const turno = Math.max(ahora, (ultima.get(host) ?? -INTERVALO) + INTERVALO);
  // Con la cola llena, mejor decirlo que dejar al asistente esperando más que su propio plazo.
  if (turno - ahora > COLA_MAXIMA)
    throw upstream(`Hay demasiadas consultas a ${fuente} ahora mismo.`, {
      hint: 'Inténtalo en unos segundos; mientras, usa guardias_url.',
    });
  ultima.set(host, turno);
  if (turno > ahora) await new Promise((resolve) => setTimeout(resolve, turno - ahora));
}

type Peticion = { method?: 'POST'; params?: Record<string, string>; form?: Record<string, string> };

export async function bytes(ctx: Contexto, url: string, fuente: string, p: Peticion = {}) {
  const u = new URL(url);
  for (const [k, v] of Object.entries(p.params ?? {})) u.searchParams.set(k, v);
  await esperarTurno(url, fuente);
  let r: Response;
  try {
    r = await ctx.fetch(u, {
      method: p.method ?? 'GET',
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json, */*;q=0.8' },
      ...(p.form ? { body: new URLSearchParams(p.form) } : {}),
      signal: AbortSignal.timeout(PLAZO),
    });
  } catch {
    throw upstream(`No se pudo conectar con ${fuente}.`, {
      hint: 'Comprueba la conexión o inténtalo más tarde; mientras, usa guardias_url.',
    });
  }
  // El plazo también corta la lectura del cuerpo: un corte a medias es un fallo de la fuente, como en la CLI.
  let cuerpo: Uint8Array;
  try {
    cuerpo = new Uint8Array(await r.arrayBuffer());
  } catch {
    throw upstream(`${fuente} cortó la respuesta.`, {
      hint: 'Inténtalo más tarde; mientras, usa guardias_url.',
    });
  }
  if (r.status >= 400)
    throw upstream(`${fuente} respondió HTTP ${r.status}.`, {
      details: new TextDecoder().decode(cuerpo.slice(0, 1200)).slice(0, 300),
    });
  return cuerpo;
}

export type Obj = Record<string, unknown>;
/** Un campo de texto de un JSON de fuera: los números (códigos postales, ids) también valen como texto. */
export const str = (x: unknown) =>
  typeof x === 'string' ? x : typeof x === 'number' ? String(x) : null;
export const ddmmaaaa = (dia: string) => dia.split('-').reverse().join('/');
// `str.title()` de Python: cada palabra en mayúscula inicial, también tras un guion o un apóstrofo.
export const titulo = (s: string) =>
  s
    .toLowerCase()
    .replace(/(^|[^\p{L}])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase());

/** Lo que puede traer un JSON: los adaptadores lo leen campo a campo, sin dar nada por supuesto. */
type Json = null | boolean | number | string | Json[] | { [clave: string]: Json };

export function leerJson(contenido: Uint8Array, fuente: string, codificacion = 'utf-8'): Json {
  const texto = new TextDecoder(codificacion).decode(contenido);
  try {
    return JSON.parse(texto);
  } catch {
    throw upstream(`${fuente} no devolvió JSON.`, { details: texto.slice(0, 300) });
  }
}

export const pedirJson = async (
  ctx: Contexto,
  url: string,
  fuente: string,
  p?: Peticion,
  codificacion?: string,
) => leerJson(await bytes(ctx, url, fuente, p), fuente, codificacion);

const cache = new Map<string, { hasta: number; contenido: Promise<unknown> }>();

/**
 * Ficheros grandes o que cambian poco (CSV anuales, listas de zonas), ya leídos con `leer` y guardados en memoria. Si
 * la web falla o `leer` no la entiende no se guarda nada, y a diferencia de la CLI no se usa una copia caducada: se
 * devuelve el error, nunca un dato viejo como si fuera actual.
 */
export function cacheado<T>(
  ctx: Contexto,
  url: string,
  fuente: string,
  ttl: number,
  leer: (contenido: Uint8Array) => T,
): Promise<T> {
  const ahora = Date.now();
  const previo = cache.get(url);
  if (previo && previo.hasta > ahora) return previo.contenido as Promise<T>;
  const contenido = bytes(ctx, url, fuente).then(leer);
  cache.set(url, { hasta: ahora + ttl * 1000, contenido });
  contenido.catch(() => cache.delete(url));
  return contenido;
}

/** Un CSV separado por `;` con cabecera, como `csv.DictReader`: comillas dobles y saltos de línea dentro. */
export function csv(texto: string): Record<string, string>[] {
  const filas: string[][] = [];
  let fila: string[] = [];
  let campo = '';
  let comillas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (comillas) {
      if (c === '"' && texto[i + 1] === '"') ((campo += '"'), i++);
      else if (c === '"') comillas = false;
      else campo += c;
    } else if (c === '"' && !campo) comillas = true;
    else if (c === ';') (fila.push(campo), (campo = ''));
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && texto[i + 1] === '\n') i++;
      fila.push(campo);
      filas.push(fila);
      ((fila = []), (campo = ''));
    } else campo += c;
  }
  if (campo || fila.length) (fila.push(campo), filas.push(fila));
  const [cabecera = [], ...resto] = filas.filter((f) => f.length > 1 || f[0]);
  return resto.map((f) => Object.fromEntries(cabecera.map((k, i) => [k, f[i] ?? ''])));
}

/** Por palabras completas: "Toledo" casa con "TOLEDO (PALOMAREJOS)", pero "Siero" no con "Sierosa". */
export function coincide(municipio: string, candidato: string) {
  const a = norm(municipio);
  return Boolean(a) && ` ${norm(candidato)} `.includes(` ${a} `);
}

/** Horas que aparecen en un texto, en HH:MM ("De 9,30 a 22:00" → ["09:30", "22:00"]). */
export function hhmm(texto: string): string[] {
  const out = [];
  for (const [, h = '', m] of texto.matchAll(/(\d{1,2})(?:[:.,h](\d{2}))?/g))
    if (Number(h) <= 24 && (!m || Number(m) < 60))
      out.push(`${String(Number(h) % 24).padStart(2, '0')}:${m ?? '00'}`);
  return out;
}

/** Las dos primeras horas de un texto como inicio y fin, si las hay. */
export const dosHoras = (texto: string): [string | null, string | null] => {
  const h = hhmm(texto);
  return h.length >= 2 ? [h[0]!, h[1]!] : [null, null];
};

type Tramo = { inicio: string | null; fin: string | null };

/** Inicio y fin como fecha-hora ISO. Si el fin es igual o anterior al inicio, acaba al día siguiente. */
export function tramo(
  dia: string,
  inicio: string | null | undefined,
  fin: string | null | undefined,
): Tramo {
  if (!inicio || !fin) return { inicio: null, fin: null };
  const [t0, t1] = [inicio, fin].map((t) => {
    if (!/^\d{2}:\d{2}/.test(t)) throw new Error(`hora no válida: ${t}`);
    return t.slice(0, 5);
  }) as [string, string];
  return { inicio: `${dia}T${t0}`, fin: `${t1 <= t0 ? addDays(dia, 1) : dia}T${t1}` };
}

/** Una fecha-hora ISO con segundos, para comparar textos de la misma longitud. */
export const instante = (iso: string) => (iso.length === 16 ? `${iso}:00` : iso);

export type Farmacia = {
  nombre: string | null;
  direccion: string | null;
  municipio: string | null;
  zona: string | null;
  codigo_postal: string | null;
  telefono: string | null;
  lat: number | null;
  lon: number | null;
  horario: { texto: string | null; inicio: string | null; fin: string | null };
  tipo: string;
  id_fuente: string | null;
  url: string | null;
  abierta_ahora?: boolean | null;
};

type Texto = string | null | undefined;
type Campos = {
  nombre?: Texto;
  direccion?: Texto;
  municipio?: Texto;
  zona?: Texto;
  codigo_postal?: Texto;
  telefono?: Texto;
  lat?: unknown;
  lon?: unknown;
  horario?: Texto;
  inicio?: Texto;
  fin?: Texto;
  tipo?: string;
  id_fuente?: unknown;
  url?: string | null;
};

const numero = (x: unknown) => {
  if (x === null || x === undefined || x === '' || typeof x === 'boolean') return null;
  const n = typeof x === 'number' ? x : typeof x === 'string' && x.trim() ? Number(x) : Number.NaN;
  return Number.isFinite(n) ? Math.round(n * 1e7) / 1e7 : null;
};
const texto = (x: Texto) =>
  (x
    ? x
        .split(/\s+/)
        .join(' ')
        .replace(/^[ ,|]+|[ ,|]+$/g, '')
    : '') || null;

export function farmacia(c: Campos): Farmacia {
  // Algunas fuentes juntan varios teléfonos en el mismo campo: se queda el primero.
  const tel = (c.telefono ?? '').replace(/\D/g, '');
  return {
    nombre: texto(c.nombre),
    direccion: texto(c.direccion),
    municipio: texto(c.municipio),
    zona: texto(c.zona),
    codigo_postal: texto(c.codigo_postal),
    telefono: (/^(?:(?:00)?34)?([6-9]\d{8})/.exec(tel)?.[1] ?? tel) || null,
    lat: numero(c.lat),
    lon: numero(c.lon),
    horario: { texto: texto(c.horario), inicio: c.inicio ?? null, fin: c.fin ?? null },
    tipo: c.tipo ?? 'presencial',
    id_fuente:
      typeof c.id_fuente === 'number' || (typeof c.id_fuente === 'string' && c.id_fuente)
        ? String(c.id_fuente)
        : null,
    url: c.url ?? null,
  };
}

export function sinRepetidas(farmacias: Farmacia[]) {
  const vistos = new Set<string>();
  return farmacias.filter((f) => {
    const clave = JSON.stringify([f.id_fuente || f.direccion, f.horario.inicio, f.horario.texto]);
    return !vistos.has(clave) && Boolean(vistos.add(clave));
  });
}

// Municipios que la web de su provincia escribe de otra manera. Solo los de las provincias que se leen aquí.
const ALIAS: Record<string, string> = {
  '03|alcosser': 'Alcocer de Planes',
  '03|beneixama': 'Benejama',
  '03|fageca': 'Facheca',
  '03|el castell de guadalest': 'Guadalest',
  '03|l atzubia': 'Adsubia',
  '03|la vall de gallinera': 'Vall de Gallinera',
  '12|ares del maestrat': 'Ares del Maestre',
  '12|castello de la plana': 'Castellón',
  '30|fuente alamo de murcia': 'Fuente Alamo',
};

/** El nombre pedido y los otros nombres oficiales del mismo municipio: 'San Sebastián' también es 'Donostia'. */
export function variantes(municipio: string, provincia: string): string[] {
  const out = [municipio];
  for (const m of buscarMunicipio(municipio))
    if (m.provincia === provincia) out.push(...m.nombre.split('/'));
  for (const n of [...out]) {
    const alias = ALIAS[`${provincia}|${norm(n)}`];
    if (alias) out.push(alias);
  }
  const vistos = new Map<string, string>();
  for (const n of out) if (!vistos.has(norm(n))) vistos.set(norm(n), n.trim());
  return [...vistos].filter(([k]) => k).map(([, n]) => n);
}

/** (código, nombre) de la lista de poblaciones de una web. Del más al menos exacto; si no hay una única, error. */
export function elegir(opciones: [string, string][], municipio: string | null, provincia: string) {
  const todas = [...new Set(opciones.map(([, n]) => n))].sort();
  if (!municipio)
    throw usage('Esta provincia necesita el municipio (municipio).', {
      details: { poblaciones: todas },
    });
  const qs = variantes(municipio, provincia).map(norm);
  const nombres: [string, string, string[]][] = [];
  for (const [c, n] of opciones) {
    const largo = n.replace(/^S\. ?/, 'Sant ').replace(/\bSta\. ?/g, 'Santa ');
    const partes = [...new Set(largo.split('/').map(norm))];
    // "Elche/Elx" antes que "Elche/Elx Costa".
    if (partes.every((p) => qs.includes(p)) || qs.includes(norm(n))) return [c, n] as const;
    nombres.push([c, n, [...partes, norm(largo)]]);
  }
  const reglas = [
    (n: string, q: string) => n === q,
    (n: string, q: string) => n.startsWith(`${q} `),
    (n: string, q: string) => n.length > 3 && q.startsWith(`${n} `),
    (n: string, q: string) => ` ${n} `.includes(` ${q} `),
  ];
  let nivel: [string, string][] = [];
  for (const regla of reglas) {
    nivel = nombres
      .filter(([, , fs]) => fs.some((f) => qs.some((q) => regla(f, q))))
      .map(([c, n]) => [c, n]);
    if (new Set(nivel.map(([c]) => c)).size === 1) return nivel[0]!;
    if (nivel.length) break;
  }
  const candidatas = [...new Set(nivel.map(([, n]) => n))].sort();
  throw usage(`La web oficial no tiene una población única que se llame '${municipio}'.`, {
    hint: 'Prueba con la población de guardia más cercana: elige uno de los nombres de details.candidatas (o de details.poblaciones).',
    details: candidatas.length ? { candidatas } : { poblaciones: todas },
  });
}

/** Filtra una lista de toda la provincia. Si el municipio no tiene ninguna, el aviso dice dónde sí las hay. */
export function delMunicipio(
  farmacias: Farmacia[],
  municipio: string | null,
  provincia: string,
): Farmacia[] {
  if (!municipio) return farmacias;
  const vs = variantes(municipio, provincia);
  // Primero el nombre exacto (sin el barrio entre paréntesis): "Cabra" no es "Cabra del Santo Cristo".
  const qs = new Set(vs.map(norm));
  let suyas = farmacias.filter((f) =>
    [...(f.municipio ?? '').split('/'), f.municipio ?? '', f.zona ?? ''].some((x) =>
      qs.has(norm(x.replace(/\([^)]*\)\s*$/, ''))),
    ),
  );
  if (!suyas.length)
    suyas = farmacias.filter((f) =>
      vs.some((v) => coincide(v, f.municipio ?? '') || coincide(v, f.zona ?? '')),
    );
  if (suyas.length || !farmacias.length) return suyas;
  // Sin coincidencias no se sabe si no tiene guardia o si la fuente escribe el nombre de otra manera: «no lo sé».
  const otros = [...new Set(farmacias.flatMap((f) => (f.municipio ? [f.municipio] : [])))].sort();
  throw new SinCobertura(
    `No encuentro ${municipio} en la fuente para esa fecha: puede que no tenga farmacia de guardia propia o que la fuente lo escriba de otra manera. Las hay en: ${otros.join(', ')}.`,
  );
}

export const HORAS_SUPUESTAS =
  'Alguna guardia no dice a qué hora empieza ni acaba: su horario.inicio, horario.fin y abierta_ahora son null. Consulta el texto de horario o llama antes.';

type Respuesta = {
  farmacias: Farmacia[];
  fuente: { nombre: string; url: string; licencia?: string };
  avisos: string[];
  municipio_fuente?: string;
  /** La respuesta ya incluye los turnos que empezaron la noche anterior: no hay que pedir los de ayer. */
  incluyeNocheAnterior?: boolean;
};

export type Adaptador = {
  provincias: string[];
  consultar(
    ctx: Contexto,
    provincia: { codigo: string; guardias_url: string },
    dia: string,
    municipio: string | null,
  ): Promise<Respuesta>;
};
