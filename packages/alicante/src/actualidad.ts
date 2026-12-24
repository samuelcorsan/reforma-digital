// Cliente de las noticias y la agenda del portal del Ayuntamiento de Alicante: port de
// internal/source/web/{client,parse_news,parse_agenda}.go e internal/app/news.go de
// alicante-cli (https://github.com/aam9063/alicante-cli, MIT, v0.2.0, commit d94f25c). Solo
// lectura: el listado de noticias se recorre una página por petición y con tope de páginas.
import { SourceError, type Fetch } from '@reforma-digital/mcp/comun';
import { crearCache, SinCache, type Descarga } from './cache';
import { atribucion, crearMeta } from './meta';
import { pedirHtml, type MensajesPortal } from './portal';
import { parseFecha, validarLimite } from './validacion';
import {
  MENSAJE_CAMBIADO_ACTUALIDAD,
  parsearAgenda,
  parsearPaginaNoticias,
  type PaginaNoticias,
} from './actualidad-parse';
import type {
  ClienteActualidad,
  Evento,
  Noticia,
  OpcionesEvents,
  OpcionesNews,
  RespuestaEventos,
  RespuestaNoticias,
} from './actualidad-tipos';

export const SOURCE_NOTICIAS =
  'Fuente: Ayuntamiento de Alicante, noticias (www.alicante.es), reproducción libre para fines no lucrativos citando la fuente (aviso legal del portal y Ley 37/2007). Cítala al usar los datos.';

export const SOURCE_AGENDA =
  'Fuente: Ayuntamiento de Alicante, agenda (www.alicante.es), reproducción libre para fines no lucrativos citando la fuente (aviso legal del portal y Ley 37/2007). Cítala al usar los datos.';

const NOTICIAS_URL = 'https://www.alicante.es/es/noticias';
const AGENDA_URL = 'https://www.alicante.es/es/agenda';
const HOST_PORTAL = ['www.alicante.es'];
const TTL_NOTICIAS = 15 * 60 * 1000;
const TTL_AGENDA = 6 * 60 * 60 * 1000;
const MAX_PAGINAS = 10;
// La captura del listado trae 32 filas por página: el límite pide las páginas que necesita.
const FILAS_POR_PAGINA = 32;

type MensajesActualidad = MensajesPortal & { sinCache: string };

const MENSAJES_NOTICIAS: MensajesActualidad = {
  bloqueado: 'El portal del Ayuntamiento bloqueó la consulta de noticias.',
  fuera:
    'Las noticias llevan a un servidor ajeno al portal: la consulta se ha detenido antes de salir.',
  demasiadas:
    'El portal del Ayuntamiento pide esperar: las noticias recibieron demasiadas peticiones.',
  sinRespuesta: 'El portal del Ayuntamiento no responde bien ahora mismo.',
  sinConexion: 'No hay conexión con el portal del Ayuntamiento ahora mismo.',
  sinCache: 'El modo sin red no tiene noticias en caché.',
  cambiado: MENSAJE_CAMBIADO_ACTUALIDAD,
};

const MENSAJES_AGENDA: MensajesActualidad = {
  bloqueado: 'El portal del Ayuntamiento bloqueó la consulta de la agenda.',
  fuera:
    'La agenda lleva a un servidor ajeno al portal: la consulta se ha detenido antes de salir.',
  demasiadas: 'El portal del Ayuntamiento pide esperar: la agenda recibió demasiadas peticiones.',
  sinRespuesta: 'El portal del Ayuntamiento no responde bien ahora mismo.',
  sinConexion: 'No hay conexión con el portal del Ayuntamiento ahora mismo.',
  sinCache: 'El modo sin red no tiene datos de la agenda en caché.',
  cambiado: MENSAJE_CAMBIADO_ACTUALIDAD,
};

type FeedNoticias = {
  noticias: Noticia[];
  paginas_leidas: number;
  paginas_total: number;
  truncado: boolean;
  consultado: number;
  fromCache: boolean;
};

function paginasPara(limit: number): number {
  if (limit <= 0) return 1;
  const paginas = Math.ceil(limit / FILAS_POR_PAGINA);
  return paginas > MAX_PAGINAS ? MAX_PAGINAS : paginas;
}

function fechaOpcional(valor: string | undefined, campo: string): string | null {
  if (valor === undefined || valor === '') return null;
  return parseFecha(valor, campo);
}

function avisoNoticias(leidas: number, total: number, truncado: boolean): string {
  if (truncado) {
    return `Se leyeron ${leidas} de ${total} páginas de la lista de noticias: una página posterior no se pudo leer. Vuelve a intentarlo más tarde.`;
  }
  if (total <= leidas) return 'La lista de noticias no anuncia más páginas que las leídas.';
  return `Se leyeron ${leidas} de ${total} páginas de la lista de noticias: el resto sigue en el portal (sube «limit» para leer más).`;
}

function coincideGrep(campos: (string | null)[], grep: string): boolean {
  if (grep === '') return true;
  const aguja = grep.toLowerCase();
  return campos.some((campo) => campo !== null && campo.toLowerCase().includes(aguja));
}

function enVentanaNoticia(noticia: Noticia, since: string | null, until: string | null): boolean {
  if (noticia.publicada_en === null) return false;
  const dia = noticia.publicada_en.slice(0, 10);
  if (since !== null && dia < since) return false;
  if (until !== null && dia > until) return false;
  return true;
}

// Un evento ocupa [empieza_en, termina_en] y la ventana son días completos inclusive: un
// evento largo que empezó antes sigue perteneciendo a la ventana. Un evento sin ninguna fecha
// no se puede colocar y solo pasa cuando no se pide ventana.
function seSolapa(evento: Evento, since: string | null, until: string | null): boolean {
  if (evento.empieza_en === null && evento.termina_en === null) return false;
  const inicio = evento.empieza_en === null ? evento.termina_en : evento.empieza_en;
  const fin = evento.termina_en === null ? evento.empieza_en : evento.termina_en;
  if (inicio === null || fin === null) return false;
  const diaInicio = inicio.slice(0, 10);
  const diaFin = fin.slice(0, 10);
  if (until !== null && diaInicio > until) return false;
  if (since !== null && diaFin < since) return false;
  return true;
}

function ordenarEventos(eventos: Evento[]): Evento[] {
  return [...eventos].sort((a, b) => {
    if (a.empieza_en === null && b.empieza_en === null) return 0;
    if (a.empieza_en === null) return 1;
    if (b.empieza_en === null) return -1;
    return Date.parse(a.empieza_en) - Date.parse(b.empieza_en);
  });
}

export function crearClienteActualidad(fetchImpl: Fetch): ClienteActualidad {
  const cache = crearCache();

  async function descargar(
    url: string,
    ttl: number,
    refrescar: boolean,
    offline: boolean,
    mensajes: MensajesActualidad,
  ): Promise<Descarga> {
    try {
      return await cache(
        url,
        ttl,
        refrescar,
        () => pedirHtml(fetchImpl, url, HOST_PORTAL, mensajes),
        offline,
      );
    } catch (error) {
      if (error instanceof SinCache) throw new SourceError(mensajes.sinCache);
      throw error;
    }
  }

  async function traerNoticias(opciones: OpcionesNews): Promise<FeedNoticias> {
    const paginas = paginasPara(opciones.limit);
    const feed: FeedNoticias = {
      noticias: [],
      paginas_leidas: 0,
      paginas_total: 0,
      truncado: false,
      consultado: 0,
      fromCache: false,
    };
    for (let pagina = 0; pagina < paginas; pagina++) {
      const url = pagina === 0 ? NOTICIAS_URL : `${NOTICIAS_URL}?page=${pagina}`;
      let res: Descarga;
      let parseo: PaginaNoticias;
      try {
        res = await descargar(
          url,
          TTL_NOTICIAS,
          opciones.refresh,
          opciones.offline,
          MENSAJES_NOTICIAS,
        );
        parseo = parsearPaginaNoticias(res.body);
      } catch (error) {
        if (pagina === 0) throw error;
        // Una página posterior que no se puede leer cierra el recorrido con lo que ya hay y
        // deja que el aviso diga la verdad sobre la profundidad alcanzada.
        feed.truncado = true;
        break;
      }
      feed.noticias.push(...parseo.noticias);
      feed.paginas_leidas = pagina + 1;
      if (parseo.paginas_total > feed.paginas_total) feed.paginas_total = parseo.paginas_total;
      if (pagina === 0) {
        feed.consultado = res.consultado;
        feed.fromCache = res.fromCache;
      }
      if (parseo.paginas_total > 0 && pagina + 1 >= parseo.paginas_total) break;
    }
    return feed;
  }

  async function news(opciones: OpcionesNews): Promise<RespuestaNoticias> {
    const since = fechaOpcional(opciones.since, 'since');
    const until = fechaOpcional(opciones.until, 'until');
    const grep = opciones.grep ?? '';
    validarLimite(opciones.limit, 'limit');
    const feed = await traerNoticias(opciones);
    const filtradas = feed.noticias.filter((noticia) => {
      if ((since !== null || until !== null) && !enVentanaNoticia(noticia, since, until)) {
        return false;
      }
      return coincideGrep([noticia.titulo, noticia.entradilla], grep);
    });
    const total = filtradas.length;
    const limitadas = opciones.limit > 0 ? filtradas.slice(0, opciones.limit) : filtradas;
    return {
      schema_version: 1,
      consulta: { since, until, grep: grep === '' ? null : grep, limit: opciones.limit },
      meta: crearMeta(
        feed.consultado,
        feed.fromCache,
        total,
        avisoNoticias(feed.paginas_leidas, feed.paginas_total, feed.truncado),
      ),
      noticias: limitadas,
      atribucion: atribucion(NOTICIAS_URL, feed.consultado),
    };
  }

  async function events(opciones: OpcionesEvents): Promise<RespuestaEventos> {
    const since = fechaOpcional(opciones.since, 'since');
    const until = fechaOpcional(opciones.until, 'until');
    const grep = opciones.grep ?? '';
    validarLimite(opciones.limit, 'limit');
    const res = await descargar(
      AGENDA_URL,
      TTL_AGENDA,
      opciones.refresh,
      opciones.offline,
      MENSAJES_AGENDA,
    );
    const eventos = parsearAgenda(res.body);
    const filtrados: Evento[] = [];
    for (const evento of eventos) {
      if ((since !== null || until !== null) && !seSolapa(evento, since, until)) continue;
      if (!coincideGrep([evento.titulo, evento.descripcion], grep)) continue;
      filtrados.push(evento);
    }
    const total = filtrados.length;
    const limitados = opciones.limit > 0 ? filtrados.slice(0, opciones.limit) : filtrados;
    return {
      schema_version: 1,
      consulta: { since, until, grep: grep === '' ? null : grep, limit: opciones.limit },
      meta: crearMeta(res.consultado, res.fromCache, total),
      eventos: ordenarEventos(limitados),
      atribucion: atribucion(AGENDA_URL, res.consultado),
    };
  }

  return { news, events };
}
