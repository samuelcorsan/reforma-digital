// Cliente HTTP de las fuentes del portal del Ayuntamiento de Alicante: sigue
// las redirecciones solo dentro de los hosts permitidos, clasifica los estados
// de error y detecta las páginas anti-bot que llegan con un 200, como
// internal/httpx/httpx.go de alicante-cli (commit d94f25c).
import { SourceError, type Fetch } from '@reforma-digital/mcp/comun';

export type MensajesPortal = {
  bloqueado: string;
  demasiadas: string;
  sinRespuesta: string;
  sinConexion: string;
  fuera: string;
  cambiado: string;
};

export type OpcionesPortal = {
  headers?: Record<string, string>;
  mensaje401?: string;
};

export function esHostPermitido(url: string, hosts: string[]): boolean {
  if (!URL.canParse(url)) return false;
  const host = new URL(url).hostname.toLowerCase();
  return hosts.some((permitido) => host === permitido);
}

// Retos anti-bot que llegan con un 200: solo cuentan con el respaldo de la
// cabecera del producto que los sirve, como en internal/httpx/errors.go.
const RETOS_ANTI_BOT = [
  { server: 'cloudflare', marca: 'just a moment' },
  { server: 'cloudflare', marca: 'attention required' },
  { server: 'ddos-guard', marca: 'ddos-guard' },
  { server: 'ddos-guard', marca: 'checking your browser' },
  { cabecera: 'x-iinfo', marca: 'incapsula' },
  { cabecera: 'x-datadome', marca: 'datadome' },
  { cabecera: 'x-perimeterx', marca: 'perimeterx' },
] as const;

function esPaginaAntiBot(response: Response, body: string): boolean {
  if ((response.headers.get('cf-mitigated') ?? '').trim() !== '') return true;
  const server = (response.headers.get('server') ?? '').toLowerCase();
  const inicio = body.slice(0, 8 * 1024).toLowerCase();
  return RETOS_ANTI_BOT.some((reto) => {
    if ('server' in reto && !server.includes(reto.server)) return false;
    if ('cabecera' in reto && response.headers.get(reto.cabecera) === null) return false;
    return inicio.includes(reto.marca);
  });
}

export async function pedirHtml(
  fetchImpl: Fetch,
  url: string,
  hosts: string[],
  mensajes: MensajesPortal,
  opciones?: OpcionesPortal,
): Promise<string> {
  const bytes = await pedirBytes(fetchImpl, url, hosts, mensajes, 'text/html', opciones);
  return new TextDecoder().decode(bytes);
}

// Descarga los bytes tal cual los sirve la fuente: los formatos que declaran su propia
// codificación en el cuerpo (el RSS del tablón declara ISO-8859-1) se decodifican en su parser y
// no se convierten a texto asumiendo UTF-8.
export async function pedirBytes(
  fetchImpl: Fetch,
  url: string,
  hosts: string[],
  mensajes: MensajesPortal,
  accept: string,
  opciones?: OpcionesPortal,
): Promise<Uint8Array> {
  if (!esHostPermitido(url, hosts)) throw new SourceError(mensajes.fuera);
  let actual = url;
  for (let saltos = 0; saltos <= 5; saltos++) {
    let response: Response;
    try {
      response = await fetchImpl(actual, {
        headers: { Accept: accept, ...opciones?.headers },
        signal: AbortSignal.timeout(20_000),
        redirect: 'manual',
      });
    } catch {
      throw new SourceError(mensajes.sinConexion);
    }
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (location === null) throw new SourceError(mensajes.cambiado);
      let siguiente: URL;
      try {
        siguiente = new URL(location, actual);
      } catch {
        throw new SourceError(mensajes.cambiado);
      }
      if (!esHostPermitido(siguiente.href, hosts)) throw new SourceError(mensajes.fuera);
      actual = siguiente.href;
      continue;
    }
    if (response.status === 401 && opciones?.mensaje401 !== undefined) {
      throw new SourceError(opciones.mensaje401);
    }
    if (response.status === 403) throw new SourceError(mensajes.bloqueado);
    if (response.status === 429) throw new SourceError(mensajes.demasiadas);
    if (response.status >= 500) throw new SourceError(mensajes.sinRespuesta);
    if (!response.ok) throw new SourceError(mensajes.cambiado);
    let bytes: Uint8Array;
    try {
      bytes = new Uint8Array(await response.arrayBuffer());
    } catch {
      throw new SourceError(mensajes.sinConexion);
    }
    if (esPaginaAntiBot(response, new TextDecoder().decode(bytes))) {
      throw new SourceError(mensajes.bloqueado);
    }
    return bytes;
  }
  throw new SourceError(mensajes.cambiado);
}
