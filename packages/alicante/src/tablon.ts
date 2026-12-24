// Cliente del tablón de anuncios y edictos de la Sede Electrónica del Ayuntamiento de Alicante:
// port de internal/source/edictos y internal/app/notices.go de alicante-cli
// (https://github.com/aam9063/alicante-cli, MIT, v0.2.0, commit d94f25c). Solo lectura: los
// edictos llevan datos de terceros y no se guardan más allá de la caché en memoria del proceso.
import { SourceError, type Fetch } from '@reforma-digital/mcp/comun';
import { crearCache, SinCache, type Descarga } from './cache';
import { atribucion, crearMeta } from './meta';
import { pedirBytes, type MensajesPortal } from './portal';
import { parseFecha, validarLimite } from './validacion';
import { MENSAJE_CAMBIADO_TABLON, parsearFeed } from './tablon-parse';
import type { Aviso, ClienteTablon, OpcionesAvisos, RespuestaAvisos } from './tablon-tipos';

export const SOURCE_TABLON =
  'Fuente: Ayuntamiento de Alicante, tablón de anuncios y edictos (sedeelectronica.alicante.es), reproducción libre para fines no lucrativos citando la fuente (aviso legal del portal y Ley 37/2007). Cítala al usar los datos.';

const FEED_URL = 'https://sedeelectronica.alicante.es/rss/rss20/edictos.rss';
const HOST_SEDE = ['sedeelectronica.alicante.es'];
const TTL_TABLON = 15 * 60 * 1000;
const ACEPTA_RSS = 'application/rss+xml, application/xml;q=0.9, */*;q=0.8';
const AVISO_TERCEROS =
  'Los edictos pueden contener nombres y documentos de terceros: se muestran al vuelo y no se guardan.';

type MensajesTablon = MensajesPortal & { sinCache: string };

const MENSAJES_TABLON: MensajesTablon = {
  bloqueado: 'La Sede Electrónica bloqueó la consulta del tablón de edictos.',
  fuera:
    'El tablón de edictos lleva a un servidor ajeno a la Sede Electrónica: la consulta se ha detenido antes de salir.',
  demasiadas:
    'La Sede Electrónica pide esperar: el tablón de edictos recibió demasiadas peticiones.',
  sinRespuesta: 'La Sede Electrónica no responde bien ahora mismo.',
  sinConexion: 'No hay conexión con la Sede Electrónica ahora mismo.',
  sinCache: 'El modo sin red no tiene datos del tablón de edictos en caché.',
  cambiado: MENSAJE_CAMBIADO_TABLON,
};

function fechaOpcional(valor: string | undefined, campo: string): string | null {
  if (valor === undefined || valor === '') return null;
  return parseFecha(valor, campo);
}

// La fecha publicada se lee en su propia zona (la que trae el instante) y se compara como día
// del calendario; los extremos entran. Un aviso sin fecha no se puede colocar en ninguna
// ventana y solo pasa cuando no se pide ventana.
function enVentana(aviso: Aviso, since: string | null, until: string | null): boolean {
  if (aviso.publicado_en === null) return false;
  const dia = aviso.publicado_en.slice(0, 10);
  if (since !== null && dia < since) return false;
  if (until !== null && dia > until) return false;
  return true;
}

export function crearClienteTablon(fetchImpl: Fetch): ClienteTablon {
  const cache = crearCache<Uint8Array>();

  async function descargar(refrescar: boolean, offline: boolean): Promise<Descarga<Uint8Array>> {
    try {
      return await cache(
        FEED_URL,
        TTL_TABLON,
        refrescar,
        () => pedirBytes(fetchImpl, FEED_URL, HOST_SEDE, MENSAJES_TABLON, ACEPTA_RSS),
        offline,
      );
    } catch (error) {
      if (error instanceof SinCache) throw new SourceError(MENSAJES_TABLON.sinCache);
      throw error;
    }
  }

  async function noticesList(opciones: OpcionesAvisos): Promise<RespuestaAvisos> {
    if (opciones.municipal && opciones.others) {
      throw new SourceError(
        'Los argumentos «municipal» y «others» son excluyentes: elige uno de los dos.',
      );
    }
    const since = fechaOpcional(opciones.since, 'since');
    const until = fechaOpcional(opciones.until, 'until');
    const grep = opciones.grep ?? '';
    validarLimite(opciones.limit, 'limit');
    const res = await descargar(opciones.refresh, opciones.offline);
    const feed = parsearFeed(res.body);
    const filtrados = feed.avisos.filter((aviso) => {
      if (opciones.municipal && aviso.categoria !== 'municipal') return false;
      if (opciones.others && aviso.categoria !== 'otros_organismos') return false;
      if ((since !== null || until !== null) && !enVentana(aviso, since, until)) return false;
      if (grep !== '' && !aviso.titulo.toLowerCase().includes(grep.toLowerCase())) return false;
      return true;
    });
    const total = filtrados.length;
    const limitados = opciones.limit > 0 ? filtrados.slice(0, opciones.limit) : filtrados;
    const meta = crearMeta(res.consultado, res.fromCache, total, AVISO_TERCEROS);
    if (feed.canal.publicado_en !== null) meta.publicado_en = feed.canal.publicado_en;
    return {
      schema_version: 1,
      consulta: {
        municipal: opciones.municipal,
        others: opciones.others,
        since,
        until,
        grep: grep === '' ? null : grep,
        limit: opciones.limit,
      },
      meta,
      avisos: limitados,
      atribucion: atribucion(FEED_URL, res.consultado),
    };
  }

  return { noticesList };
}
