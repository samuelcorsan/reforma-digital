// @vitest-environment node
// Fixtures y ayudas compartidas por los tests de la tanda de ciudad: el ZIP del horario
// recortado de la captura de Go (sin agencia ni datos personales) y el sobre del NAP.
import { readFileSync } from 'node:fs';
import { deflateRawSync } from 'node:zlib';
import { expect, vi } from 'vitest';
import {
  createAlicanteMcp,
  type RespuestaParadasBus,
  type RespuestaLlegadasBus,
  type RespuestaRutaBus,
} from './index';

const fixtureTexto = (nombre: string) =>
  readFileSync(new URL(`../testdata/${nombre}`, import.meta.url), 'utf8');
const fixtureBytes = (nombre: string) =>
  new Uint8Array(readFileSync(new URL(`../testdata/${nombre}`, import.meta.url)));

export const BUS_API_URL = 'https://nap.transportes.gob.es/api/v2/fichero/1607/descarga';
export const BUS_DOWNLOAD_URL = 'https://descargas.nap.transportes.gob.es/gtfs-alicante.zip';
export const BUS_DATASET_URL = 'https://nap.transportes.gob.es/ConjuntoDato/Detail/1392';
export const TOKEN_BUS = 'clave-de-prueba-1392';
export const descargaJson = fixtureTexto('bus-descarga.json');
const zipGtfs = fixtureBytes('bus-gtfs.zip');

export const MENSAJE_CAMBIADO_NAP =
  'El conjunto 1392 del NAP ya no responde como la captura documenta.';
export const MENSAJE_CAMBIADO_GTFS =
  'El horario del bus urbano que publica el NAP ya no responde como la captura documenta.';
export const MENSAJE_SIN_CREDENCIAL =
  'Falta la credencial del bus urbano: define la variable ALICANTE_NAP_TOKEN con la clave del conjunto 1392 del NAP (https://nap.transportes.gob.es/ConjuntoDato/Detail/1392).';
export const MENSAJE_CREDENCIAL_RECHAZADA =
  'El NAP rechazó la credencial del bus urbano: la clave de ALICANTE_NAP_TOKEN no es válida para el conjunto 1392 (HTTP 401).';
export const MENSAJE_SIN_CACHE = 'El modo sin red no tiene datos del horario del bus en caché.';
export const MENSAJE_LIMITE =
  'El argumento «limit» no admite números negativos: usa un número de resultados positivo, o cero para no limitar.';
export const AVISO_HORARIO =
  'Los tiempos son los del horario publicado (GTFS), no llegadas en tiempo real: el conjunto 1392 del NAP no publica GTFS-Realtime.';
export const AVISO_LICENCIA =
  'El horario lo publica Vectalia / UTE MIA en el NAP; la reutilización lleva la atribución «Powered by MITRAMS» (https://nap.transportes.gob.es/ConjuntoDato/Detail/1392) y las condiciones propias del operador no están publicadas.';

const tokenOriginal = process.env.ALICANTE_NAP_TOKEN;

export function activarTokenPrueba(): void {
  process.env.ALICANTE_NAP_TOKEN = TOKEN_BUS;
}

export function restaurarEntorno(): void {
  if (tokenOriginal === undefined) delete process.env.ALICANTE_NAP_TOKEN;
  else process.env.ALICANTE_NAP_TOKEN = tokenOriginal;
}

export type Resultado = { isError?: boolean; content: { text: string }[] };

export async function llamar(
  servidor: ReturnType<typeof createAlicanteMcp>,
  nombre: string,
  args: Record<string, unknown>,
): Promise<Resultado> {
  const response = await servidor.fetch(
    new Request('http://localhost/mcp', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name: nombre, arguments: args },
      }),
    }),
  );
  const texto = await response.text();
  const match = /^data: (.*)$/m.exec(texto);
  const body = JSON.parse(match?.[1] ?? texto) as { result: Resultado };
  return body.result;
}

export function textoDe(resultado: Resultado, indice = 0): string {
  const bloque = resultado.content[indice];
  if (bloque === undefined) throw new Error(`La respuesta no trae el bloque ${indice}.`);
  return bloque.text;
}

function cuerpoJson(resultado: Resultado): string {
  expect(resultado.isError).toBeFalsy();
  expect(textoDe(resultado, 1)).toContain('Fuente:');
  return textoDe(resultado);
}

export function cuerpoParadasBus(resultado: Resultado): RespuestaParadasBus {
  return JSON.parse(cuerpoJson(resultado)) as RespuestaParadasBus;
}

export function cuerpoLlegadasBus(resultado: Resultado): RespuestaLlegadasBus {
  return JSON.parse(cuerpoJson(resultado)) as RespuestaLlegadasBus;
}

export function cuerpoRutaBus(resultado: Resultado): RespuestaRutaBus {
  return JSON.parse(cuerpoJson(resultado)) as RespuestaRutaBus;
}

export function errorDe(resultado: Resultado): string {
  expect(resultado.isError).toBe(true);
  return textoDe(resultado);
}

type PeticionBus = { url: string; apiKey: string | null; accept: string | null };

export type RespuestasBus = {
  descarga?: string;
  zip?: Uint8Array;
  estadoDescarga?: number;
  estadoZip?: number;
  red?: boolean;
  redireccion?: string;
  redireccionZip?: string;
  extra?: Record<string, () => Response>;
};

export function servidorBus(respuestas: RespuestasBus = {}) {
  const llamadas: PeticionBus[] = [];
  const fetchImpl = vi.fn<typeof fetch>(async (input, init) => {
    if (typeof input !== 'string') throw new Error('La fuente debe recibir una URL de texto.');
    const headers = new Headers(init?.headers);
    llamadas.push({
      url: input,
      apiKey: headers.get('ApiKey'),
      accept: headers.get('Accept'),
    });
    if (respuestas.red === true) throw new Error('sin red');
    const extra = respuestas.extra?.[input];
    if (extra !== undefined) return extra();
    if (input === BUS_API_URL) {
      if (respuestas.redireccion !== undefined) {
        return new Response('', { status: 302, headers: { location: respuestas.redireccion } });
      }
      if (respuestas.estadoDescarga !== undefined) {
        return new Response('x', { status: respuestas.estadoDescarga });
      }
      return new Response(respuestas.descarga ?? descargaJson, { status: 200 });
    }
    if (input === BUS_DOWNLOAD_URL) {
      if (respuestas.redireccionZip !== undefined) {
        return new Response('', { status: 302, headers: { location: respuestas.redireccionZip } });
      }
      if (respuestas.estadoZip !== undefined) {
        return new Response('x', { status: respuestas.estadoZip });
      }
      const zip = respuestas.zip ?? zipGtfs;
      return new Response(new Uint8Array(zip), { status: 200 });
    }
    return new Response('no encontrado', { status: 404 });
  });
  return { fetchImpl, llamadas };
}

// ZIP de prueba con el método deflate para armar capturas mínimas en memoria.
const TABLA_CRC = (() => {
  const tabla = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) === 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    tabla[i] = c >>> 0;
  }
  return tabla;
})();

function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (const byte of data) c = (TABLA_CRC[(c ^ byte) & 0xff] ?? 0) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function crearZip(archivos: Record<string, string>): Uint8Array {
  const locales: Buffer[] = [];
  const centrales: Buffer[] = [];
  let offset = 0;
  for (const [nombre, contenido] of Object.entries(archivos)) {
    const nombreBuf = Buffer.from(nombre, 'utf8');
    const datos = Buffer.from(contenido, 'utf8');
    const comprimido = deflateRawSync(datos);
    const crc = crc32(datos);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(comprimido.length, 18);
    local.writeUInt32LE(datos.length, 22);
    local.writeUInt16LE(nombreBuf.length, 26);
    locales.push(local, nombreBuf, comprimido);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(comprimido.length, 20);
    central.writeUInt32LE(datos.length, 24);
    central.writeUInt16LE(nombreBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    centrales.push(central, nombreBuf);
    offset += local.length + nombreBuf.length + comprimido.length;
  }
  const directorio = Buffer.concat(centrales);
  const fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0);
  const total = Object.keys(archivos).length;
  fin.writeUInt16LE(total, 8);
  fin.writeUInt16LE(total, 10);
  fin.writeUInt32LE(directorio.length, 12);
  fin.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...locales, directorio, fin]));
}
