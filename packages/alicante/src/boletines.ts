// Cliente de los boletines oficiales del Ayuntamiento de Alicante: port de internal/source/boe,
// internal/source/dogv e internal/app/bulletin.go de alicante-cli
// (https://github.com/aam9063/alicante-cli, MIT, v0.2.0, commit d94f25c). Solo lectura: cada
// anuncio viaja como su referencia en el boletín; el texto se lee allí. El BOP depende del
// índice local de `regs sync`, que este servidor de solo lectura no construye.
import { SourceError, fold, type Fetch } from '@reforma-digital/mcp/comun';
import { crearCache, SinCache, type Descarga } from './cache';
import { hoyMadrid, sumarDias } from './fechas';
import { atribucionDe, crearMeta } from './meta';
import { pedirBytes, type MensajesPortal } from './portal';
import { parseFecha, validarLimite } from './validacion';
import {
  MENSAJE_CAMBIADO_BOE,
  MENSAJE_CAMBIADO_DOGV,
  parsearDepartamentos,
  parsearDiaDogv,
  parsearSumarioBoe,
  type ItemBoe,
} from './boletines-parse';
import type {
  AnuncioBoletin,
  BoletinPedido,
  ClienteBoletines,
  OpcionesBoletines,
  RespuestaBoletines,
} from './boletines-tipos';

export const SOURCE_BOLETINES =
  'Fuente: anuncios del Ayuntamiento de Alicante en el BOE (boe.es) y el DOGV (dogv.gva.es); cada anuncio es solo su referencia en el boletín, donde se lee el texto completo. Cítala al usar los datos.';

const BOE_SUMARIO_URL = 'https://www.boe.es/datosabiertos/api/boe/sumario';
const BOE_DEPARTAMENTOS_URL = 'https://www.boe.es/datosabiertos/api/datos-auxiliares/departamentos';
const DOGV_DIA_URL = 'https://dogv.gva.es/dogv-portal/dogv';
const DOGV_ANUNCIO_URL = 'https://dogv.gva.es/es/resultat-dogv?signatura=';
const HOST_BOE = ['www.boe.es'];
const HOST_DOGV = ['dogv.gva.es'];
const ACEPTA_JSON = 'application/json';

const TTL_BOE = 6 * 60 * 60 * 1000;
const TTL_DOGV = 6 * 60 * 60 * 1000;
const TTL_DEPARTAMENTOS = 24 * 60 * 60 * 1000;
const MAX_DIAS_RANGO = 7;

const EMISOR_BOE = 'Ayuntamiento de Alicante/Alacant';
const EMISOR_DOGV = 'Ayuntamiento de Alicante';
const TITULO_EMISOR_BOE = /del Ayuntamiento de Alicante(\/Alacant)?(?:[,;.)]|$)/i;
const DEPARTAMENTOS_EMISORES = new Set(['administracion local', 'ayuntamiento de alicante']);

const FUENTE_BOE = 'Agencia Estatal Boletín Oficial del Estado';
const FUENTE_DOGV = 'Diari Oficial de la Generalitat Valenciana';
const LICENCIA_BOE =
  'Reutilización permitida con cita de la fuente (Ley 37/2007 y licencia tipo de la AEBOE, Resolución de 27-06-2024), sin presentarla como oficial';
const LICENCIA_DOGV =
  'Sin licencia de reutilización declarada en el aviso legal del DOGV: publicación oficial de libre acceso con efectos informativos, citando número, fecha y fuente';
const CITA_BOE =
  'Fuente de los datos: Agencia Estatal Boletín Oficial del Estado. Los anuncios se muestran al vuelo y no se guardan en el equipo.';
const AVISO_LANG_DOGV =
  'Se sirve la edición en castellano (lang=es): el DOGV publica cada anuncio también en valenciano y aquí no se traduce ni se fusiona.';
const AVISO_AL_VUELO_DOGV = 'Los anuncios se muestran al vuelo y no se guardan en el equipo.';
const MENSAJE_BOP =
  'El BOP no se lista en origen: sus referencias solo están en el índice local de normativa que rellena `alicante regs sync`, y este servidor de solo lectura no lo ejecuta.';
const MENSAJE_FUTURO =
  'La fecha «since» no puede ser posterior a hoy: el recorrido va del pasado hacia hoy.';

type MensajesBoletin = MensajesPortal & { sinCache: string };

const MENSAJES_BOE: MensajesBoletin = {
  bloqueado: 'El BOE bloqueó la consulta del sumario.',
  fuera: 'El BOE lleva a un servidor ajeno al suyo: la consulta se ha detenido antes de salir.',
  demasiadas: 'El BOE pide esperar: la API de datos abiertos recibió demasiadas peticiones.',
  sinRespuesta: 'El BOE no responde bien ahora mismo.',
  sinConexion: 'No hay conexión con el BOE ahora mismo.',
  sinCache: 'El modo sin red no tiene datos del BOE en caché.',
  cambiado: MENSAJE_CAMBIADO_BOE,
};

const MENSAJES_DOGV: MensajesBoletin = {
  bloqueado: 'El DOGV bloqueó la consulta del número diario.',
  fuera: 'El DOGV lleva a un servidor ajeno al suyo: la consulta se ha detenido antes de salir.',
  demasiadas: 'El DOGV pide esperar: la API recibió demasiadas peticiones.',
  sinRespuesta: 'El DOGV no responde bien ahora mismo.',
  sinConexion: 'No hay conexión con el DOGV ahora mismo.',
  sinCache: 'El modo sin red no tiene datos del DOGV en caché.',
  cambiado: MENSAJE_CAMBIADO_DOGV,
};

type ConsultaBoletines = {
  bulletin: BoletinPedido;
  since: string | null;
  grep: string;
  limit: number;
};

type RangoFechas = { primero: string; ultimo: string; acotado: boolean };

type IdentidadBoletin = { fuente: string; licencia: string; url: string };

const IDENTIDAD_BOE: IdentidadBoletin = {
  fuente: FUENTE_BOE,
  licencia: LICENCIA_BOE,
  url: BOE_SUMARIO_URL,
};

const IDENTIDAD_DOGV: IdentidadBoletin = {
  fuente: FUENTE_DOGV,
  licencia: LICENCIA_DOGV,
  url: DOGV_DIA_URL,
};

function normalizarNombre(valor: string): string {
  return fold(valor)
    .split(/\s+/)
    .filter((parte) => parte !== '')
    .join(' ');
}

const EMISOR_DOGV_NORMALIZADO = normalizarNombre(EMISOR_DOGV);

function esEmisorBoe(item: ItemBoe, catalogo: Map<string, string>): boolean {
  const nombre = catalogo.get(item.codigoDepartamento);
  if (nombre === undefined) return false;
  if (!DEPARTAMENTOS_EMISORES.has(normalizarNombre(nombre))) return false;
  return TITULO_EMISOR_BOE.test(item.titulo);
}

function esEmisorDogv(organismo: string): boolean {
  return normalizarNombre(organismo) === EMISOR_DOGV_NORMALIZADO;
}

function fechaOpcional(valor: string | undefined, campo: string): string | null {
  if (valor === undefined || valor === '') return null;
  return parseFecha(valor, campo);
}

// El recorrido de --since se acota a los 7 días más recientes: la API sirve un día por
// petición y el tope se dice en el aviso.
function rangoBoletines(since: string | null): RangoFechas {
  const hoy = hoyMadrid(Date.now());
  if (since === null) return { primero: hoy, ultimo: hoy, acotado: false };
  if (since > hoy) throw new SourceError(MENSAJE_FUTURO);
  const corte = sumarDias(hoy, -(MAX_DIAS_RANGO - 1));
  if (since < corte) return { primero: corte, ultimo: hoy, acotado: true };
  return { primero: since, ultimo: hoy, acotado: false };
}

function avisoRangoBoe(rango: RangoFechas): string {
  let texto =
    rango.primero === rango.ultimo
      ? `Se consultó el sumario del BOE del ${rango.primero}. `
      : `Se consultaron los sumarios del BOE del ${rango.primero} al ${rango.ultimo}. `;
  if (rango.acotado) {
    texto +=
      'El rango since se acota a 7 días: la API del BOE sirve el sumario de un día por petición. ';
  }
  return `${texto}${CITA_BOE}`;
}

function avisoRangoDogv(rango: RangoFechas, diasSinNumero: number): string {
  let texto =
    rango.primero === rango.ultimo
      ? `Se consultó el DOGV del ${rango.primero}. `
      : `Se consultaron los números del DOGV del ${rango.primero} al ${rango.ultimo}. `;
  if (rango.acotado) {
    texto += 'El rango since se acota a 7 días: la API del DOGV sirve un número por día. ';
  }
  if (diasSinNumero > 0) {
    texto += `El DOGV no publicó número en ${diasSinNumero} de esos días (fin de semana o festivo): no hay anuncios que leer de ellos. `;
  }
  return `${texto}${AVISO_LANG_DOGV} ${AVISO_AL_VUELO_DOGV}`;
}

function respuestaBoletines(
  consulta: ConsultaBoletines,
  anuncios: AnuncioBoletin[],
  consultado: number,
  desdeCache: boolean,
  aviso: string,
  identidad: IdentidadBoletin,
): RespuestaBoletines {
  const aguja = consulta.grep.toLowerCase();
  const filtrados = anuncios.filter(
    (anuncio) => aguja === '' || anuncio.titulo.toLowerCase().includes(aguja),
  );
  const total = filtrados.length;
  const limitados = consulta.limit > 0 ? filtrados.slice(0, consulta.limit) : filtrados;
  return {
    schema_version: 1,
    consulta: {
      bulletin: consulta.bulletin,
      since: consulta.since,
      grep: consulta.grep === '' ? null : consulta.grep,
      limit: consulta.limit,
    },
    meta: crearMeta(consultado, desdeCache, total, aviso),
    anuncios: limitados,
    atribucion: atribucionDe(identidad.fuente, identidad.licencia, identidad.url, consultado),
  };
}

export function crearClienteBoletines(fetchImpl: Fetch): ClienteBoletines {
  const cache = crearCache<Uint8Array>();

  async function descargar(
    url: string,
    ttl: number,
    refrescar: boolean,
    offline: boolean,
    hosts: string[],
    mensajes: MensajesBoletin,
  ): Promise<Descarga<Uint8Array>> {
    try {
      return await cache(
        url,
        ttl,
        refrescar,
        () => pedirBytes(fetchImpl, url, hosts, mensajes, ACEPTA_JSON),
        offline,
      );
    } catch (error) {
      if (error instanceof SinCache) throw new SourceError(mensajes.sinCache);
      throw error;
    }
  }

  async function diaBoe(fecha: string, refrescar: boolean, offline: boolean) {
    const catalogoDescarga = await descargar(
      BOE_DEPARTAMENTOS_URL,
      TTL_DEPARTAMENTOS,
      refrescar,
      offline,
      HOST_BOE,
      MENSAJES_BOE,
    );
    const catalogo = parsearDepartamentos(catalogoDescarga.body);
    const url = `${BOE_SUMARIO_URL}/${fecha.replaceAll('-', '')}`;
    const descarga = await descargar(url, TTL_BOE, refrescar, offline, HOST_BOE, MENSAJES_BOE);
    const dia = parsearSumarioBoe(descarga.body);
    const fuenteUrl = `${BOE_SUMARIO_URL}/${dia.fecha.replaceAll('-', '')}`;
    const anuncios: AnuncioBoletin[] = [];
    for (const item of dia.items) {
      if (!esEmisorBoe(item, catalogo)) continue;
      const tipo = item.epigrafe === '' ? item.seccion : `${item.seccion} · ${item.epigrafe}`;
      anuncios.push({
        id: item.id,
        boletin: 'BOE',
        numero: dia.numero === '' ? null : dia.numero,
        fecha: dia.fecha,
        emisor: EMISOR_BOE,
        titulo: item.titulo,
        tipo: tipo === '' ? null : tipo,
        url: item.url,
        pdf_url: item.urlPdf === '' ? null : item.urlPdf,
        fuente_url: fuenteUrl,
      });
    }
    return {
      anuncios,
      consultado: descarga.consultado,
      fromCache: catalogoDescarga.fromCache && descarga.fromCache,
    };
  }

  async function diaDogv(fecha: string, refrescar: boolean, offline: boolean) {
    const url = `${DOGV_DIA_URL}?date=${fecha}&lang=es`;
    const descarga = await descargar(url, TTL_DOGV, refrescar, offline, HOST_DOGV, MENSAJES_DOGV);
    const dia = parsearDiaDogv(descarga.body);
    const anuncios: AnuncioBoletin[] = [];
    if (dia.noPublicacion) {
      return {
        anuncios,
        sinNumero: true,
        consultado: descarga.consultado,
        fromCache: descarga.fromCache,
      };
    }
    const fuenteUrl = `${DOGV_DIA_URL}?date=${dia.fecha}&lang=es`;
    for (const item of dia.items) {
      if (!esEmisorDogv(item.organismo)) continue;
      anuncios.push({
        id: item.id,
        boletin: 'DOGV',
        numero: dia.numero === '' ? null : dia.numero,
        fecha: dia.fecha,
        emisor: EMISOR_DOGV,
        titulo: item.titulo,
        tipo: item.tipo === '' ? null : item.tipo,
        url: `${DOGV_ANUNCIO_URL}${item.id}`,
        pdf_url: null,
        fuente_url: fuenteUrl,
      });
    }
    return {
      anuncios,
      sinNumero: false,
      consultado: descarga.consultado,
      fromCache: descarga.fromCache,
    };
  }

  async function boletinesBoe(
    consulta: ConsultaBoletines,
    rango: RangoFechas,
    refrescar: boolean,
    offline: boolean,
  ): Promise<RespuestaBoletines> {
    const anuncios: AnuncioBoletin[] = [];
    let consultado = 0;
    let desdeCache = true;
    for (let dia = rango.primero; dia <= rango.ultimo; dia = sumarDias(dia, 1)) {
      const res = await diaBoe(dia, refrescar, offline);
      anuncios.push(...res.anuncios);
      consultado = Math.max(consultado, res.consultado);
      desdeCache = desdeCache && res.fromCache;
    }
    return respuestaBoletines(
      consulta,
      anuncios,
      consultado,
      desdeCache,
      avisoRangoBoe(rango),
      IDENTIDAD_BOE,
    );
  }

  async function boletinesDogv(
    consulta: ConsultaBoletines,
    rango: RangoFechas,
    refrescar: boolean,
    offline: boolean,
  ): Promise<RespuestaBoletines> {
    const anuncios: AnuncioBoletin[] = [];
    let consultado = 0;
    let desdeCache = true;
    let diasSinNumero = 0;
    for (let dia = rango.primero; dia <= rango.ultimo; dia = sumarDias(dia, 1)) {
      const res = await diaDogv(dia, refrescar, offline);
      if (res.sinNumero) diasSinNumero++;
      anuncios.push(...res.anuncios);
      consultado = Math.max(consultado, res.consultado);
      desdeCache = desdeCache && res.fromCache;
    }
    return respuestaBoletines(
      consulta,
      anuncios,
      consultado,
      desdeCache,
      avisoRangoDogv(rango, diasSinNumero),
      IDENTIDAD_DOGV,
    );
  }

  async function bulletinList(opciones: OpcionesBoletines): Promise<RespuestaBoletines> {
    const bulletin = opciones.bulletin ?? 'boe';
    const since = fechaOpcional(opciones.since, 'since');
    const grep = opciones.grep ?? '';
    validarLimite(opciones.limit, 'limit');
    const rango = rangoBoletines(since);
    if (bulletin === 'bop') throw new SourceError(MENSAJE_BOP);
    const consulta: ConsultaBoletines = { bulletin, since, grep, limit: opciones.limit };
    if (bulletin === 'dogv') {
      return await boletinesDogv(consulta, rango, opciones.refresh, opciones.offline);
    }
    return await boletinesBoe(consulta, rango, opciones.refresh, opciones.offline);
  }

  return { bulletinList };
}
