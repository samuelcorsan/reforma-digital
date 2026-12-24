// @vitest-environment node
// Fixtures y ayudas compartidas por los tests de los boletines oficiales.
// @vitest-environment node
// Boletines oficiales del Ayuntamiento de Alicante sin red: los recortes anonimizados de
// testdata/ (sumario y catálogo del BOE, número y día sin publicación del DOGV) con el
// fetch mockeado, para bulletin_list, la ventana de fechas, los filtros, la caché y los
// errores de la fuente.
import { readFileSync } from 'node:fs';
import { expect, vi } from 'vitest';
import { createAlicanteMcp, type RespuestaBoletines } from './index';

const fixture = (nombre: string) =>
  readFileSync(new URL(`../testdata/${nombre}`, import.meta.url), 'utf8');

export const departamentos = fixture('boe-departamentos.json');
export const sumarioBoe = fixture('boe-sumario.json');
export const numeroDogv = fixture('dogv-numero.json');
const diaVacioDogv = fixture('dogv-dia-vacio.json');

export const BOE_SUMARIO_URL = 'https://www.boe.es/datosabiertos/api/boe/sumario';
export const BOE_DEPARTAMENTOS_URL =
  'https://www.boe.es/datosabiertos/api/datos-auxiliares/departamentos';
export const DOGV_DIA_URL = 'https://dogv.gva.es/dogv-portal/dogv';

export const AVISO_BOE =
  'Se consultó el sumario del BOE del 2026-10-14. Fuente de los datos: Agencia Estatal Boletín Oficial del Estado. Los anuncios se muestran al vuelo y no se guardan en el equipo.';
export const AVISO_DOGV =
  'Se consultó el DOGV del 2026-12-10. Se sirve la edición en castellano (lang=es): el DOGV publica cada anuncio también en valenciano y aquí no se traduce ni se fusiona. Los anuncios se muestran al vuelo y no se guardan en el equipo.';
export const LICENCIA_BOE =
  'Reutilización permitida con cita de la fuente (Ley 37/2007 y licencia tipo de la AEBOE, Resolución de 27-06-2024), sin presentarla como oficial';
export const LICENCIA_DOGV =
  'Sin licencia de reutilización declarada en el aviso legal del DOGV: publicación oficial de libre acceso con efectos informativos, citando número, fecha y fuente';
export const MENSAJE_CAMBIADO_BOE =
  'La web del Ayuntamiento ha cambiado: la API del BOE ya no responde como antes.';
export const MENSAJE_CAMBIADO_DOGV =
  'La web del Ayuntamiento ha cambiado: la API del DOGV ya no responde como antes.';
export const MENSAJE_LIMITE_NEGATIVO =
  'El argumento «limit» no admite números negativos: usa un número de resultados positivo, o cero para no limitar.';
export const MENSAJE_FUTURO =
  'La fecha «since» no puede ser posterior a hoy: el recorrido va del pasado hacia hoy.';
export const MENSAJE_SIN_CACHE_BOE = 'El modo sin red no tiene datos del BOE en caché.';
export const MENSAJE_SIN_CACHE_DOGV = 'El modo sin red no tiene datos del DOGV en caché.';
export const MENSAJE_BOP =
  'El BOP no se lista en origen: sus referencias solo están en el índice local de normativa que rellena `alicante regs sync`, y este servidor de solo lectura no lo ejecuta.';

const TITULO_BOE =
  'Resolución de 8 de octubre de 2026, del Ayuntamiento de Alicante/Alacant, referente a la convocatoria para proveer varias plazas.';
const TITULO_DOGV =
  'ANUNCIO de la convocatoria del proceso selectivo para la provisión en propiedad de una plaza de cocinero o cocinera, del turno de promoción interna, y sistema concurso-oposición, de la oferta pública de empleo del año 2025.';

export const ANUNCIO_BOE = {
  id: 'BOE-A-2026-21368',
  boletin: 'BOE',
  numero: '255',
  fecha: '2026-10-14',
  emisor: 'Ayuntamiento de Alicante/Alacant',
  titulo: TITULO_BOE,
  tipo: 'II. Autoridades y personal. - B. Oposiciones y concursos · Personal funcionario y laboral',
  url: 'https://www.boe.es/diario_boe/txt.php?id=BOE-A-2026-21368',
  pdf_url: 'https://www.boe.es/boe/dias/2026/10/14/pdfs/BOE-A-2026-21368.pdf',
  fuente_url: `${BOE_SUMARIO_URL}/20261014`,
};
export const ANUNCIO_DOGV = {
  id: '2026/36524',
  boletin: 'DOGV',
  numero: '10511',
  fecha: '2026-12-10',
  emisor: 'Ayuntamiento de Alicante',
  titulo: TITULO_DOGV,
  tipo: 'A) OFERTAS DE EMPLEO PÚBLICO, OPOSICIONES Y CONCURSOS',
  url: 'https://dogv.gva.es/es/resultat-dogv?signatura=2026/36524',
  pdf_url: null,
  fuente_url: `${DOGV_DIA_URL}?date=2026-12-10&lang=es`,
};

type Resultado = { isError?: boolean; content: { text: string }[] };
type Peticion = { url: string; accept: string };
export type Respuesta = {
  cuerpo?: string | Uint8Array;
  estado?: number;
  red?: boolean;
  redireccion?: string;
  antiBot?: boolean;
};

export function servidorMock(manejador: (url: string) => Respuesta) {
  const llamadas: Peticion[] = [];
  const fetchImpl = vi.fn<typeof fetch>(async (input, init) => {
    if (typeof input !== 'string') throw new Error('La fuente debe recibir una URL de texto.');
    const accept = new Headers(init?.headers).get('accept') ?? '';
    llamadas.push({ url: input, accept });
    const respuesta = manejador(input);
    if (respuesta.red === true) throw new Error('sin red');
    if (respuesta.redireccion !== undefined) {
      return new Response('', { status: 302, headers: { location: respuesta.redireccion } });
    }
    if (respuesta.estado !== undefined) return new Response('x', { status: respuesta.estado });
    if (respuesta.antiBot === true) {
      return new Response('<html>Just a moment...</html>', {
        status: 200,
        headers: { server: 'cloudflare' },
      });
    }
    const cuerpo = respuesta.cuerpo ?? 'no encontrado';
    return new Response(typeof cuerpo === 'string' ? cuerpo : new Uint8Array(cuerpo), {
      status: 200,
    });
  });
  return { fetchImpl, llamadas };
}

export function porDefecto(url: string): Respuesta {
  if (url === BOE_DEPARTAMENTOS_URL) return { cuerpo: departamentos };
  if (url.startsWith(`${BOE_SUMARIO_URL}/`)) return { cuerpo: sumarioBoe };
  if (url.startsWith(`${DOGV_DIA_URL}?`)) {
    return { cuerpo: url.includes('date=2026-12-12') ? diaVacioDogv : numeroDogv };
  }
  return { estado: 404 };
}

export function manejadorBoe(cuerpo: string) {
  return (url: string): Respuesta =>
    url === BOE_DEPARTAMENTOS_URL ? { cuerpo: departamentos } : { cuerpo };
}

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

export function cuerpoBoletines(resultado: Resultado): RespuestaBoletines {
  expect(resultado.isError).toBeFalsy();
  expect(textoDe(resultado, 1)).toContain(
    'Fuente: anuncios del Ayuntamiento de Alicante en el BOE (boe.es) y el DOGV (dogv.gva.es)',
  );
  return JSON.parse(textoDe(resultado)) as RespuestaBoletines;
}

export function errorDe(resultado: Resultado, mensaje: string, caso?: string): void {
  expect(resultado.isError, caso).toBe(true);
  expect(textoDe(resultado), caso).toBe(mensaje);
  expect(resultado.content, caso).toHaveLength(1);
}
