// Parseo del GTFS del bus urbano de Alicante: port de internal/source/movilidad/gtfs.go de
// alicante-cli (commit d94f25c). Un ZIP o un CSV con otra forma, truncado o incompleto lanza
// un error de «el horario del bus urbano ya no responde como la captura documenta»; nunca
// devuelve un horario más corto que parezca completo.
import { inflateRawSync } from 'node:zlib';
import { SourceError } from '@reforma-digital/mcp/comun';
import { fechaValida } from './validacion';

export const MENSAJE_CAMBIADO_GTFS =
  'El horario del bus urbano que publica el NAP ya no responde como la captura documenta.';

const MAX_DESCOMPRIMIDO = 64 * 1024 * 1024;
const DIA_MS = 24 * 60 * 60 * 1000;

const FILE_ROUTES = 'routes.txt';
const FILE_STOPS = 'stops.txt';
const FILE_TRIPS = 'trips.txt';
const FILE_STOP_TIMES = 'stop_times.txt';
const FILE_CALENDAR = 'calendar.txt';
const FILE_CALENDAR_DATES = 'calendar_dates.txt';

const DIAS_SEMANA = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
] as const;

export type RutaGtfs = {
  id: string;
  nombreCorto: string;
  nombreLargo: string;
  color: string;
  colorTexto: string;
};

export type ParadaGtfs = {
  id: string;
  nombre: string;
  latitud: number;
  longitud: number;
  zona: string | null;
};

export type ViajeGtfs = {
  id: string;
  rutaId: string;
  servicioId: string;
  destino: string;
};

type PasoGtfs = {
  viajeId: string;
  minutosLlegada: number;
  minutosSalida: number;
  paradaId: string;
  secuencia: number;
};

export type FeedGtfs = {
  rutas: RutaGtfs[];
  paradas: ParadaGtfs[];
  viajes: Map<string, ViajeGtfs>;
  pasos: Map<string, PasoGtfs[]>;
  diasServicio: Map<string, Set<string>>;
  indiceParadas: Map<string, ParadaGtfs>;
  indiceRutas: Map<string, RutaGtfs>;
};

function cambiado(): SourceError {
  return new SourceError(MENSAJE_CAMBIADO_GTFS);
}

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}

function leerZip(bytes: Uint8Array): Map<string, Uint8Array> {
  const data = Buffer.from(bytes);
  if (data.length < 22) throw cambiado();
  let fin = -1;
  const minimo = Math.max(0, data.length - 22 - 0xffff);
  for (let at = data.length - 22; at >= minimo; at--) {
    if (data.readUInt32LE(at) === 0x06054b50) {
      fin = at;
      break;
    }
  }
  if (fin < 0) throw cambiado();
  const total = data.readUInt16LE(fin + 10);
  let at = data.readUInt32LE(fin + 16);
  const archivos = new Map<string, Uint8Array>();
  let descomprimido = 0;
  for (let n = 0; n < total; n++) {
    if (at + 46 > data.length || data.readUInt32LE(at) !== 0x02014b50) throw cambiado();
    const metodo = data.readUInt16LE(at + 10);
    const comprimido = data.readUInt32LE(at + 20);
    const sinComprimir = data.readUInt32LE(at + 24);
    const crcEsperado = data.readUInt32LE(at + 16);
    const largoNombre = data.readUInt16LE(at + 28);
    const extra = data.readUInt16LE(at + 30) + data.readUInt16LE(at + 32);
    const local = data.readUInt32LE(at + 42);
    if (at + 46 + largoNombre > data.length) throw cambiado();
    const nombre = data.toString('utf8', at + 46, at + 46 + largoNombre);
    at += 46 + largoNombre + extra;
    if (local + 30 > data.length || data.readUInt32LE(local) !== 0x04034b50) throw cambiado();
    const nombreLocal = data.readUInt16LE(local + 26);
    const extraLocal = data.readUInt16LE(local + 28);
    const inicio = local + 30 + nombreLocal + extraLocal;
    if (inicio + comprimido > data.length) throw cambiado();
    const crudo = data.subarray(inicio, inicio + comprimido);
    let contenido: Buffer;
    if (metodo === 0) contenido = Buffer.from(crudo);
    else if (metodo === 8) {
      try {
        contenido = inflateRawSync(crudo);
      } catch {
        throw cambiado();
      }
    } else {
      throw cambiado();
    }
    if (contenido.length !== sinComprimir) throw cambiado();
    if (crc32(new Uint8Array(contenido)) !== crcEsperado) throw cambiado();
    if (archivos.has(nombre)) throw cambiado();
    descomprimido += contenido.length;
    if (descomprimido > MAX_DESCOMPRIMIDO) throw cambiado();
    archivos.set(nombre, new Uint8Array(contenido));
  }
  return archivos;
}

function parsearCsv(texto: string): string[][] {
  const filas: string[][] = [];
  let fila: string[] = [];
  let campo = '';
  let enComillas = false;
  let trasCierre = false;
  let i = 0;
  const cerrarLinea = () => {
    fila.push(campo);
    campo = '';
    filas.push(fila);
    fila = [];
  };
  while (i < texto.length) {
    const c = texto[i] ?? '';
    if (enComillas) {
      if (c === '"') {
        if (texto[i + 1] === '"') {
          campo += '"';
          i += 2;
          continue;
        }
        enComillas = false;
        trasCierre = true;
        i++;
        continue;
      }
      campo += c;
      i++;
      continue;
    }
    if (trasCierre) {
      if (c === ',') {
        fila.push(campo);
        campo = '';
        trasCierre = false;
        i++;
        continue;
      }
      if (c === '\r' || c === '\n') {
        if (c === '\r' && texto[i + 1] === '\n') i++;
        cerrarLinea();
        trasCierre = false;
        i++;
        continue;
      }
      throw cambiado();
    }
    if (c === '"') {
      if (campo !== '') throw cambiado();
      enComillas = true;
      i++;
      continue;
    }
    if (c === ',') {
      fila.push(campo);
      campo = '';
      i++;
      continue;
    }
    if (c === '\r' || c === '\n') {
      if (c === '\r' && texto[i + 1] === '\n') i++;
      if (fila.length > 0 || campo !== '') cerrarLinea();
      i++;
      continue;
    }
    campo += c;
    i++;
  }
  if (enComillas) throw cambiado();
  if (fila.length > 0 || campo !== '') cerrarLinea();
  return filas;
}

type TablaCsv = { indice: Map<string, number>; filas: string[][] };

function convertirCsv(nombre: string, bytes: Uint8Array, requeridas: string[]): TablaCsv {
  let texto: string;
  try {
    texto = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw cambiado();
  }
  if (texto.startsWith('\uFEFF')) texto = texto.slice(1);
  const filas = parsearCsv(texto);
  if (filas.length === 0) throw cambiado();
  const cabecera = filas[0] ?? [];
  const indice = new Map<string, number>();
  cabecera.forEach((columna, posicion) => {
    indice.set(columna.trim().toLowerCase(), posicion);
  });
  for (const requerida of requeridas) {
    if (!indice.has(requerida)) throw cambiado();
  }
  const datos = filas.slice(1);
  for (const fila of datos) {
    if (fila.length !== cabecera.length) throw cambiado();
  }
  return { indice, filas: datos };
}

function celda(fila: string[], indice: Map<string, number>, columna: string): string {
  const posicion = indice.get(columna);
  if (posicion === undefined || posicion >= fila.length) return '';
  return (fila[posicion] ?? '').trim();
}

function esFilaVacia(fila: string[]): boolean {
  return fila.join('') === '';
}

function parsearEntero(texto: string): number | null {
  if (!/^[+-]?\d+$/.test(texto)) return null;
  const valor = Number.parseInt(texto, 10);
  return Number.isSafeInteger(valor) ? valor : null;
}

function parsearDecimal(texto: string): number | null {
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(texto)) return null;
  const valor = Number(texto);
  return Number.isFinite(valor) ? valor : null;
}

function parsearMinutosGtfs(texto: string): number | null {
  const partes = texto.trim().split(':');
  if (partes.length < 2 || partes.length > 3) return null;
  const cadenas = partes.map((parte) => parte.trim());
  if (!cadenas.every((parte) => /^\d+$/.test(parte))) return null;
  const horas = Number.parseInt(cadenas[0] ?? '', 10);
  const minutos = Number.parseInt(cadenas[1] ?? '', 10);
  if (minutos > 59) return null;
  if (cadenas.length === 3) {
    const segundos = Number.parseInt(cadenas[2] ?? '', 10);
    if (segundos > 59) return null;
  }
  return horas * 60 + minutos;
}

function parsearFechaGtfs(texto: string): number | null {
  const match = /^(\d{4})(\d{2})(\d{2})$/.exec(texto.trim());
  if (match === null) return null;
  const anio = match[1] ?? '';
  const mes = match[2] ?? '';
  const dia = match[3] ?? '';
  if (fechaValida(`${anio}-${mes}-${dia}`) === null) return null;
  return Date.UTC(Number(anio), Number(mes) - 1, Number(dia));
}

function ymdDesdeMs(ms: number): string {
  const fecha = new Date(ms);
  const anio = String(fecha.getUTCFullYear()).padStart(4, '0');
  const mes = String(fecha.getUTCMonth() + 1).padStart(2, '0');
  const dia = String(fecha.getUTCDate()).padStart(2, '0');
  return `${anio}${mes}${dia}`;
}

function anadirDiaServicio(dias: Map<string, Set<string>>, servicioId: string, dia: string): void {
  let conjunto = dias.get(servicioId);
  if (conjunto === undefined) {
    conjunto = new Set<string>();
    dias.set(servicioId, conjunto);
  }
  conjunto.add(dia);
}

function parsearRutas(bytes: Uint8Array, feed: FeedGtfs): void {
  const { indice, filas } = convertirCsv(FILE_ROUTES, bytes, [
    'route_id',
    'route_short_name',
    'route_long_name',
    'route_type',
  ]);
  for (const fila of filas) {
    if (esFilaVacia(fila)) continue;
    const id = celda(fila, indice, 'route_id');
    if (id === '') throw cambiado();
    if (parsearEntero(celda(fila, indice, 'route_type')) === null) throw cambiado();
    const ruta: RutaGtfs = {
      id,
      nombreCorto: celda(fila, indice, 'route_short_name'),
      nombreLargo: celda(fila, indice, 'route_long_name'),
      color: celda(fila, indice, 'route_color'),
      colorTexto: celda(fila, indice, 'route_text_color'),
    };
    if (feed.indiceRutas.has(id)) throw cambiado();
    feed.indiceRutas.set(id, ruta);
    feed.rutas.push(ruta);
  }
}

function parsearParadas(bytes: Uint8Array, feed: FeedGtfs): void {
  const { indice, filas } = convertirCsv(FILE_STOPS, bytes, [
    'stop_id',
    'stop_name',
    'stop_lat',
    'stop_lon',
  ]);
  for (const fila of filas) {
    if (esFilaVacia(fila)) continue;
    const id = celda(fila, indice, 'stop_id');
    if (id === '') throw cambiado();
    const latitud = parsearDecimal(celda(fila, indice, 'stop_lat'));
    const longitud = parsearDecimal(celda(fila, indice, 'stop_lon'));
    if (latitud === null || longitud === null) throw cambiado();
    const zonaTexto = celda(fila, indice, 'zone_id');
    const parada: ParadaGtfs = {
      id,
      nombre: celda(fila, indice, 'stop_name'),
      latitud,
      longitud,
      zona: zonaTexto === '' ? null : zonaTexto,
    };
    if (feed.indiceParadas.has(id)) throw cambiado();
    feed.indiceParadas.set(id, parada);
    feed.paradas.push(parada);
  }
}

function parsearViajes(bytes: Uint8Array, feed: FeedGtfs): void {
  const { indice, filas } = convertirCsv(FILE_TRIPS, bytes, [
    'route_id',
    'service_id',
    'trip_id',
    'trip_headsign',
  ]);
  for (const fila of filas) {
    if (esFilaVacia(fila)) continue;
    const id = celda(fila, indice, 'trip_id');
    if (id === '') throw cambiado();
    if (feed.viajes.has(id)) throw cambiado();
    feed.viajes.set(id, {
      id,
      rutaId: celda(fila, indice, 'route_id'),
      servicioId: celda(fila, indice, 'service_id'),
      destino: celda(fila, indice, 'trip_headsign'),
    });
  }
}

function compararPasos(a: PasoGtfs, b: PasoGtfs): number {
  if (a.minutosSalida !== b.minutosSalida) return a.minutosSalida - b.minutosSalida;
  if (a.viajeId !== b.viajeId) return a.viajeId < b.viajeId ? -1 : 1;
  return a.secuencia - b.secuencia;
}

function parsearPasos(bytes: Uint8Array, feed: FeedGtfs): void {
  const { indice, filas } = convertirCsv(FILE_STOP_TIMES, bytes, [
    'trip_id',
    'arrival_time',
    'departure_time',
    'stop_id',
    'stop_sequence',
  ]);
  for (const fila of filas) {
    if (esFilaVacia(fila)) continue;
    const viajeId = celda(fila, indice, 'trip_id');
    const paradaId = celda(fila, indice, 'stop_id');
    if (viajeId === '' || paradaId === '') throw cambiado();
    const minutosLlegada = parsearMinutosGtfs(celda(fila, indice, 'arrival_time'));
    const minutosSalida = parsearMinutosGtfs(celda(fila, indice, 'departure_time'));
    if (minutosLlegada === null || minutosSalida === null) throw cambiado();
    const secuencia = parsearEntero(celda(fila, indice, 'stop_sequence'));
    if (secuencia === null) throw cambiado();
    const lista = feed.pasos.get(paradaId) ?? [];
    lista.push({ viajeId, minutosLlegada, minutosSalida, paradaId, secuencia });
    feed.pasos.set(paradaId, lista);
  }
  for (const lista of feed.pasos.values()) lista.sort(compararPasos);
}

function parsearCalendario(bytes: Uint8Array, feed: FeedGtfs): void {
  const { indice, filas } = convertirCsv(FILE_CALENDAR, bytes, [
    'service_id',
    'start_date',
    'end_date',
    ...DIAS_SEMANA,
  ]);
  for (const fila of filas) {
    if (esFilaVacia(fila)) continue;
    const servicioId = celda(fila, indice, 'service_id');
    if (servicioId === '') throw cambiado();
    const inicio = parsearFechaGtfs(celda(fila, indice, 'start_date'));
    const fin = parsearFechaGtfs(celda(fila, indice, 'end_date'));
    if (inicio === null || fin === null || fin < inicio) throw cambiado();
    const dias: boolean[] = [];
    for (const columna of DIAS_SEMANA) {
      const bandera = celda(fila, indice, columna);
      if (bandera !== '1' && bandera !== '0') throw cambiado();
      dias.push(bandera === '1');
    }
    if (fin - inicio > 3650 * DIA_MS) throw cambiado();
    for (let dia = inicio; dia <= fin; dia += DIA_MS) {
      const indiceDia = (new Date(dia).getUTCDay() + 6) % 7;
      if (dias[indiceDia] === true)
        anadirDiaServicio(feed.diasServicio, servicioId, ymdDesdeMs(dia));
    }
  }
}

function parsearFechasCalendario(bytes: Uint8Array, feed: FeedGtfs): void {
  const { indice, filas } = convertirCsv(FILE_CALENDAR_DATES, bytes, [
    'service_id',
    'date',
    'exception_type',
  ]);
  for (const fila of filas) {
    if (esFilaVacia(fila)) continue;
    const servicioId = celda(fila, indice, 'service_id');
    if (servicioId === '') throw cambiado();
    const dia = parsearFechaGtfs(celda(fila, indice, 'date'));
    if (dia === null) throw cambiado();
    const tipo = celda(fila, indice, 'exception_type');
    if (tipo === '1') anadirDiaServicio(feed.diasServicio, servicioId, ymdDesdeMs(dia));
    else if (tipo === '2') feed.diasServicio.get(servicioId)?.delete(ymdDesdeMs(dia));
    else throw cambiado();
  }
}

export function parsearGtfs(bytes: Uint8Array): FeedGtfs {
  const archivos = leerZip(bytes);
  for (const requerido of [FILE_ROUTES, FILE_STOPS, FILE_TRIPS, FILE_STOP_TIMES]) {
    if (!archivos.has(requerido)) throw cambiado();
  }
  const calendario = archivos.get(FILE_CALENDAR);
  const fechasCalendario = archivos.get(FILE_CALENDAR_DATES);
  if (calendario === undefined && fechasCalendario === undefined) throw cambiado();
  const datos = (nombre: string): Uint8Array => {
    const contenido = archivos.get(nombre);
    if (contenido === undefined) throw cambiado();
    return contenido;
  };
  const feed: FeedGtfs = {
    rutas: [],
    paradas: [],
    viajes: new Map(),
    pasos: new Map(),
    diasServicio: new Map(),
    indiceParadas: new Map(),
    indiceRutas: new Map(),
  };
  parsearRutas(datos(FILE_ROUTES), feed);
  parsearParadas(datos(FILE_STOPS), feed);
  parsearViajes(datos(FILE_TRIPS), feed);
  parsearPasos(datos(FILE_STOP_TIMES), feed);
  for (const [paradaId, lista] of feed.pasos) {
    if (!feed.indiceParadas.has(paradaId)) throw cambiado();
    for (const paso of lista) {
      if (!feed.viajes.has(paso.viajeId)) throw cambiado();
    }
  }
  if (calendario !== undefined) parsearCalendario(calendario, feed);
  if (fechasCalendario !== undefined) parsearFechasCalendario(fechasCalendario, feed);
  return feed;
}
