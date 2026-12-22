// Cliente del bus urbano de Alicante: port de internal/source/movilidad/bus.go y de
// internal/app/bus.go de alicante-cli (https://github.com/aam9063/alicante-cli, MIT, v0.2.0,
// commit d94f25c). Solo lectura: los tiempos son el horario publicado del GTFS del conjunto
// 1392 del NAP, no llegadas en tiempo real; el NAP no publica GTFS-Realtime.
import { SourceError, type Fetch } from '@reforma-digital/mcp/comun';
import { crearCache, SinCache, type Descarga } from './cache';
import { horaMadrid, hoyMadrid } from './fechas';
import { atribucionDe, crearMeta } from './meta';
import { pedirBytes, type MensajesPortal, type OpcionesPortal } from './portal';
import { validarLimite } from './validacion';
import {
  MENSAJE_CAMBIADO_GTFS,
  parsearGtfs,
  type FeedGtfs,
  type ParadaGtfs,
  type RutaGtfs,
  type ViajeGtfs,
} from './ciudad-bus-parse';
import type {
  ClienteBus,
  LlegadaBus,
  OpcionesLlegadasBus,
  OpcionesParadasBus,
  OpcionesRutaBus,
  ParadaBus,
  RespuestaParadasBus,
  RespuestaLlegadasBus,
  RespuestaRutaBus,
  RutaBus,
} from './ciudad-bus-tipos';

export const SOURCE_BUS =
  'Fuente: horario del bus urbano de Alicante, conjunto 1392 «Autobuses urbanos de Alicante» del NAP, publicado por Vectalia / UTE MIA, con la atribución «Powered by MITRAMS» (https://nap.transportes.gob.es/ConjuntoDato/Detail/1392); las condiciones propias del operador no están publicadas. Cítala al usar los datos.';

const BUS_DATASET_URL = 'https://nap.transportes.gob.es/ConjuntoDato/Detail/1392';
const BUS_API_URL = 'https://nap.transportes.gob.es/api/v2/fichero/1607/descarga';
const HOST_NAP = ['nap.transportes.gob.es'];
const TTL_BUS = 7 * 24 * 60 * 60 * 1000;

const FUENTE_BUS =
  'Horario del bus urbano: conjunto 1392 del NAP, publicado por Vectalia / UTE MIA';
const LICENCIA_BUS =
  'Reutilización con la atribución «Powered by MITRAMS» y enlace al conjunto (https://nap.transportes.gob.es/ConjuntoDato/Detail/1392); las condiciones propias del operador no están publicadas';

const MENSAJE_CAMBIADO_NAP = 'El conjunto 1392 del NAP ya no responde como la captura documenta.';
const MENSAJE_SIN_CREDENCIAL =
  'Falta la credencial del bus urbano: define la variable ALICANTE_NAP_TOKEN con la clave del conjunto 1392 del NAP (https://nap.transportes.gob.es/ConjuntoDato/Detail/1392).';
const MENSAJE_CREDENCIAL_RECHAZADA =
  'El NAP rechazó la credencial del bus urbano: la clave de ALICANTE_NAP_TOKEN no es válida para el conjunto 1392 (HTTP 401).';

const AVISO_HORARIO =
  'Los tiempos son los del horario publicado (GTFS), no llegadas en tiempo real: el conjunto 1392 del NAP no publica GTFS-Realtime.';
const AVISO_LICENCIA =
  'El horario lo publica Vectalia / UTE MIA en el NAP; la reutilización lleva la atribución «Powered by MITRAMS» (https://nap.transportes.gob.es/ConjuntoDato/Detail/1392) y las condiciones propias del operador no están publicadas.';

type MensajesBus = MensajesPortal & { sinCache: string };

const MENSAJES_BUS: MensajesBus = {
  bloqueado: 'El servidor de la consulta bloqueó la petición del horario del bus urbano.',
  fuera: 'La URL de descarga que el NAP nombra apunta a otro host: no se sigue.',
  demasiadas:
    'El servidor de la consulta pide esperar: la del horario del bus recibió demasiadas peticiones.',
  sinRespuesta: 'El servidor de la consulta no responde bien ahora mismo.',
  sinConexion: 'No hay conexión con el servidor de la consulta ahora mismo.',
  sinCache: 'El modo sin red no tiene datos del horario del bus en caché.',
  cambiado: MENSAJE_CAMBIADO_NAP,
};

type Apoyo = Record<string, unknown>;

function esObjeto(valor: unknown): valor is Apoyo {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor);
}

function leerEnlaceDescarga(bytes: Uint8Array): string {
  let crudo: unknown;
  try {
    crudo = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    throw new SourceError(MENSAJE_CAMBIADO_NAP);
  }
  if (!esObjeto(crudo) || crudo['success'] !== true) {
    throw new SourceError(MENSAJE_CAMBIADO_NAP);
  }
  const data = crudo['data'];
  if (!esObjeto(data)) throw new SourceError(MENSAJE_CAMBIADO_NAP);
  const enlace = data['enlaceDescarga'];
  if (typeof enlace !== 'string' || enlace === '') {
    throw new SourceError(MENSAJE_CAMBIADO_NAP);
  }
  return enlace;
}

function hostDescarga(enlace: string): string {
  if (!URL.canParse(enlace)) throw new SourceError(MENSAJE_CAMBIADO_NAP);
  const url = new URL(enlace);
  if ((url.protocol !== 'http:' && url.protocol !== 'https:') || url.hostname === '') {
    throw new SourceError(MENSAJE_CAMBIADO_NAP);
  }
  return url.hostname.toLowerCase();
}

function nuloSiVacio(valor: string): string | null {
  return valor === '' ? null : valor;
}

function claveLinea(linea: string): string {
  if (/^[+-]?\d+$/.test(linea)) {
    const numero = Number.parseInt(linea, 10);
    if (Number.isSafeInteger(numero)) return String(numero).padStart(6, '0');
  }
  return linea;
}

function mapearRuta(ruta: RutaGtfs): RutaBus {
  return {
    id: ruta.id,
    nombre_corto: ruta.nombreCorto,
    nombre_largo: ruta.nombreLargo,
    color: nuloSiVacio(ruta.color),
    color_texto: nuloSiVacio(ruta.colorTexto),
  };
}

function mapearParada(parada: ParadaGtfs, feed: FeedGtfs): ParadaBus {
  const rutas: RutaBus[] = [];
  const vistas = new Set<string>();
  for (const paso of feed.pasos.get(parada.id) ?? []) {
    const viaje = feed.viajes.get(paso.viajeId);
    if (viaje === undefined) continue;
    if (vistas.has(viaje.rutaId)) continue;
    vistas.add(viaje.rutaId);
    const ruta = feed.indiceRutas.get(viaje.rutaId);
    if (ruta !== undefined) rutas.push(mapearRuta(ruta));
  }
  rutas.sort((a, b) => {
    const ka = claveLinea(a.nombre_corto);
    const kb = claveLinea(b.nombre_corto);
    if (ka === kb) return 0;
    return ka < kb ? -1 : 1;
  });
  return {
    id: parada.id,
    nombre: parada.nombre,
    latitud: parada.latitud,
    longitud: parada.longitud,
    zona: parada.zona,
    rutas,
  };
}

function coincideParada(nombre: string, texto: string): boolean {
  if (texto === '') return true;
  return nombre.toLowerCase().includes(texto.toLowerCase());
}

function resolverParada(feed: FeedGtfs, stop: string): ParadaGtfs {
  if (stop.trim() === '') {
    throw new SourceError(
      'Indica la parada: el argumento «stop» (el identificador que lista bus_stops).',
    );
  }
  const exacta = feed.indiceParadas.get(stop);
  if (exacta !== undefined) return exacta;
  const coincidencias = feed.paradas.filter((parada) => coincideParada(parada.nombre, stop));
  if (coincidencias.length === 0) {
    throw new SourceError(
      `Ninguna parada del horario del bus casa con «${stop}»: mira los identificadores en bus_stops.`,
    );
  }
  if (coincidencias.length === 1) {
    const unica = coincidencias[0];
    if (unica !== undefined) return unica;
  }
  throw new SourceError(
    `El texto «${stop}» casa con ${coincidencias.length} paradas del horario: indica el identificador exacto de bus_stops.`,
  );
}

function resolverRuta(feed: FeedGtfs, route: string): RutaGtfs {
  if (route.trim() === '') {
    throw new SourceError(
      'Indica la línea: el argumento «route» (el nombre corto de la línea, o el código de ruta del horario).',
    );
  }
  const exacta = feed.indiceRutas.get(route);
  if (exacta !== undefined) return exacta;
  const ids = feed.rutas
    .filter((ruta) => ruta.nombreCorto.toLowerCase() === route.toLowerCase())
    .map((ruta) => ruta.id);
  if (ids.length === 0) {
    throw new SourceError(
      `El código «${route}» no casa con ninguna línea del horario del bus: mira los códigos en bus_stops.`,
    );
  }
  if (ids.length > 1) {
    throw new SourceError(
      `El nombre corto «${route}» casa con ${ids.length} rutas del horario (${ids.join(', ')}): indica el código de ruta exacto.`,
    );
  }
  const encontrada = feed.indiceRutas.get(ids[0] ?? '');
  if (encontrada === undefined) throw new SourceError(MENSAJE_CAMBIADO_GTFS);
  return encontrada;
}

function parsearHora(valor: string): string {
  const limpio = valor.trim();
  const match = /^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/.exec(limpio);
  if (match === null) {
    throw new SourceError(
      `El argumento «at» ${JSON.stringify(valor)} no es una hora válida: usa el formato HH:MM.`,
    );
  }
  return `${match[1] ?? ''}:${match[2] ?? ''}`;
}

function minutosDeHora(hora: string): number {
  const [horas, minutos] = hora.split(':');
  return Number(horas ?? '0') * 60 + Number(minutos ?? '0');
}

function formatearHora(minutos: number): string {
  const horas = Math.floor(minutos / 60);
  const resto = minutos % 60;
  return `${String(horas).padStart(2, '0')}:${String(resto).padStart(2, '0')}`;
}

function serviciosDelDia(feed: FeedGtfs, ymd: string): Set<string> {
  const servicios = new Set<string>();
  for (const [id, dias] of feed.diasServicio) {
    if (dias.has(ymd)) servicios.add(id);
  }
  return servicios;
}

function hayServicioEseDia(feed: FeedGtfs, ymd: string): boolean {
  for (const dias of feed.diasServicio.values()) {
    if (dias.has(ymd)) return true;
  }
  return false;
}

function paradaTienePasosHoy(
  parada: ParadaGtfs,
  feed: FeedGtfs,
  serviciosHoy: Set<string>,
): boolean {
  for (const paso of feed.pasos.get(parada.id) ?? []) {
    const viaje = feed.viajes.get(paso.viajeId);
    if (viaje !== undefined && serviciosHoy.has(viaje.servicioId)) return true;
  }
  return false;
}

function construirLlegadas(
  parada: ParadaGtfs,
  feed: FeedGtfs,
  serviciosHoy: Set<string>,
  atMinutes: number,
): LlegadaBus[] {
  const llegadas: LlegadaBus[] = [];
  for (const paso of feed.pasos.get(parada.id) ?? []) {
    if (paso.minutosSalida < atMinutes) continue;
    const viaje = feed.viajes.get(paso.viajeId);
    if (viaje === undefined || !serviciosHoy.has(viaje.servicioId)) continue;
    const ruta = feed.indiceRutas.get(viaje.rutaId);
    llegadas.push({
      id: `${paso.viajeId}@${parada.id}@${paso.secuencia}`,
      parada_id: parada.id,
      parada_nombre: parada.nombre,
      viaje_id: paso.viajeId,
      linea: ruta === undefined ? '' : ruta.nombreCorto,
      destino: viaje.destino,
      hora_llegada: formatearHora(paso.minutosLlegada),
      hora_salida: formatearHora(paso.minutosSalida),
    });
  }
  llegadas.sort((a, b) => {
    if (a.hora_salida === b.hora_salida) return 0;
    return a.hora_salida < b.hora_salida ? -1 : 1;
  });
  return llegadas;
}

function paradasDeRuta(rutaId: string, feed: FeedGtfs): ParadaBus[] {
  const primeraSecuencia = new Map<string, number>();
  for (const [paradaId, pasos] of feed.pasos) {
    let minima: number | undefined = primeraSecuencia.get(paradaId);
    for (const paso of pasos) {
      const viaje: ViajeGtfs | undefined = feed.viajes.get(paso.viajeId);
      if (viaje === undefined || viaje.rutaId !== rutaId) continue;
      if (minima === undefined || paso.secuencia < minima) minima = paso.secuencia;
    }
    if (minima !== undefined) primeraSecuencia.set(paradaId, minima);
  }
  const ids = [...primeraSecuencia.keys()].sort((a, b) => {
    const sa = primeraSecuencia.get(a) ?? 0;
    const sb = primeraSecuencia.get(b) ?? 0;
    if (sa !== sb) return sa - sb;
    if (a === b) return 0;
    return a < b ? -1 : 1;
  });
  const paradas: ParadaBus[] = [];
  for (const id of ids) {
    const parada = feed.indiceParadas.get(id);
    if (parada !== undefined) paradas.push(mapearParada(parada, feed));
  }
  return paradas;
}

function avisoParadas(
  grep: string,
  grepVacio: boolean,
  limitReached: boolean,
  limit: number,
): string {
  const partes = [AVISO_HORARIO, AVISO_LICENCIA];
  if (grep !== '') {
    partes.push(`Filtro aplicado sobre lo leído: texto «${grep}» en el nombre de la parada.`);
    if (grepVacio) partes.push(`Ninguna parada del horario casa con «${grep}».`);
  }
  if (limitReached) {
    partes.push(`El límite pedido se alcanzó (limit ${limit}): la lectura se paró ahí.`);
  }
  return partes.join(' ');
}

function avisoLlegadas(
  feed: FeedGtfs,
  serviceYMD: string,
  atMinutes: number,
  atFromFlag: boolean,
  truncated: boolean,
  allPassed: boolean,
): string {
  const partes = [AVISO_HORARIO, AVISO_LICENCIA];
  const at = formatearHora(atMinutes);
  partes.push(
    atFromFlag
      ? `La hora de referencia es ${at} (la pedida con at).`
      : `La hora de referencia es ${at} (la del reloj).`,
  );
  const dia = `${serviceYMD.slice(0, 4)}-${serviceYMD.slice(4, 6)}-${serviceYMD.slice(6, 8)}`;
  partes.push(`El día de servicio es ${dia}, según el calendario del propio horario.`);
  if (feed.diasServicio.size > 0 && !hayServicioEseDia(feed, serviceYMD)) {
    partes.push('Hoy no hay servicio según el calendario del horario.');
  }
  if (allPassed) {
    partes.push('Todas las salidas de hoy en la parada quedan detrás de la hora de referencia.');
  }
  if (truncated) {
    partes.push('El límite pedido se alcanzó (limit): la lectura se paró ahí.');
  }
  return partes.join(' ');
}

function avisoRuta(ruta: RutaGtfs, limitReached: boolean): string {
  const partes = [AVISO_HORARIO, AVISO_LICENCIA];
  const nombre =
    ruta.nombreLargo === '' ? ruta.nombreCorto : `${ruta.nombreCorto} (${ruta.nombreLargo})`;
  partes.push(`Línea servida: ${nombre}.`);
  if (limitReached) {
    partes.push('El límite pedido se alcanzó (limit): la lectura se paró ahí.');
  }
  return partes.join(' ');
}

export function crearClienteBus(fetchImpl: Fetch): ClienteBus {
  const cache = crearCache<Uint8Array>();

  async function descargar(
    url: string,
    hosts: string[],
    accept: string,
    refresh: boolean,
    offline: boolean,
    opciones?: OpcionesPortal,
  ): Promise<Descarga<Uint8Array>> {
    try {
      return await cache(
        url,
        TTL_BUS,
        refresh,
        () => pedirBytes(fetchImpl, url, hosts, MENSAJES_BUS, accept, opciones),
        offline,
      );
    } catch (error) {
      if (error instanceof SinCache) throw new SourceError(MENSAJES_BUS.sinCache);
      throw error;
    }
  }

  async function cargarFeed(
    refresh: boolean,
    offline: boolean,
  ): Promise<{ feed: FeedGtfs; consultado: number; fromCache: boolean }> {
    const token = process.env.ALICANTE_NAP_TOKEN ?? '';
    if (token === '') throw new SourceError(MENSAJE_SIN_CREDENCIAL);
    const paso1 = await descargar(BUS_API_URL, HOST_NAP, 'application/json', refresh, offline, {
      headers: { ApiKey: token },
      mensaje401: MENSAJE_CREDENCIAL_RECHAZADA,
    });
    const enlace = leerEnlaceDescarga(paso1.body);
    const host = hostDescarga(enlace);
    const paso2 = await descargar(
      enlace,
      [host],
      'application/zip, application/octet-stream',
      refresh,
      offline,
    );
    return {
      feed: parsearGtfs(paso2.body),
      consultado: paso2.consultado,
      fromCache: paso2.fromCache,
    };
  }

  async function paradas(opciones: OpcionesParadasBus): Promise<RespuestaParadasBus> {
    const grep = opciones.grep ?? '';
    validarLimite(opciones.limit, 'limit');
    const { feed, consultado, fromCache } = await cargarFeed(opciones.refresh, opciones.offline);
    const filtradas = feed.paradas
      .filter((parada) => coincideParada(parada.nombre, grep))
      .map((parada) => mapearParada(parada, feed));
    filtradas.sort((a, b) => {
      const na = a.nombre.toLowerCase();
      const nb = b.nombre.toLowerCase();
      if (na === nb) return 0;
      return na < nb ? -1 : 1;
    });
    const total = filtradas.length;
    const limitadas = opciones.limit > 0 ? filtradas.slice(0, opciones.limit) : filtradas;
    const limitReached = opciones.limit > 0 && total > opciones.limit;
    const aviso = avisoParadas(grep, grep !== '' && total === 0, limitReached, opciones.limit);
    return {
      schema_version: 1,
      consulta: { grep: grep === '' ? null : grep, limit: opciones.limit },
      meta: crearMeta(consultado, fromCache, total, aviso),
      paradas: limitadas,
      atribucion: atribucionDe(FUENTE_BUS, LICENCIA_BUS, BUS_DATASET_URL, consultado),
    };
  }

  async function llegadas(opciones: OpcionesLlegadasBus): Promise<RespuestaLlegadasBus> {
    const atPedida = opciones.at;
    const at = atPedida !== undefined && atPedida !== '' ? parsearHora(atPedida) : null;
    validarLimite(opciones.limit, 'limit');
    const stop = opciones.stop;
    if (stop.trim() === '') {
      throw new SourceError(
        'Indica la parada: el argumento «stop» (el identificador que lista bus_stops).',
      );
    }
    const { feed, consultado, fromCache } = await cargarFeed(false, false);
    const parada = resolverParada(feed, stop);
    const ahora = Date.now();
    const serviceYMD = hoyMadrid(ahora).replaceAll('-', '');
    const atMinutes = at === null ? minutosDeHora(horaMadrid(ahora)) : minutosDeHora(at);
    const atFromFlag = at !== null;
    const serviciosHoy = serviciosDelDia(feed, serviceYMD);
    const deps = construirLlegadas(parada, feed, serviciosHoy, atMinutes);
    const total = deps.length;
    const truncated = opciones.limit > 0 && deps.length > opciones.limit;
    const servidas = truncated ? deps.slice(0, opciones.limit) : deps;
    const hasPassesToday = paradaTienePasosHoy(parada, feed, serviciosHoy);
    const allPassed = servidas.length === 0 && hasPassesToday;
    const aviso = avisoLlegadas(feed, serviceYMD, atMinutes, atFromFlag, truncated, allPassed);
    return {
      schema_version: 1,
      consulta: { stop, at, limit: opciones.limit },
      meta: crearMeta(consultado, fromCache, total, aviso),
      llegadas: servidas,
      atribucion: atribucionDe(FUENTE_BUS, LICENCIA_BUS, BUS_DATASET_URL, consultado),
    };
  }

  async function ruta(opciones: OpcionesRutaBus): Promise<RespuestaRutaBus> {
    const route = opciones.route;
    validarLimite(opciones.limit, 'limit');
    if (route.trim() === '') {
      throw new SourceError(
        'Indica la línea: el argumento «route» (el nombre corto de la línea, o el código de ruta del horario).',
      );
    }
    const { feed, consultado, fromCache } = await cargarFeed(false, false);
    const encontrada = resolverRuta(feed, route);
    const paradasRuta = paradasDeRuta(encontrada.id, feed);
    const total = paradasRuta.length;
    const limitadas = opciones.limit > 0 ? paradasRuta.slice(0, opciones.limit) : paradasRuta;
    const limitReached = opciones.limit > 0 && total > opciones.limit;
    return {
      schema_version: 1,
      consulta: { route, limit: opciones.limit },
      meta: crearMeta(consultado, fromCache, total, avisoRuta(encontrada, limitReached)),
      paradas: limitadas,
      atribucion: atribucionDe(FUENTE_BUS, LICENCIA_BUS, BUS_DATASET_URL, consultado),
    };
  }

  return { paradas, llegadas, ruta };
}
