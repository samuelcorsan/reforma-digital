// Cliente de la API anónima de cita previa del Ayuntamiento de Alicante
// (/citaprevia/api), port de internal/source/cita y internal/app/appointments.go
// de alicante-cli (https://github.com/aam9063/alicante-cli, MIT, v0.2.0,
// commit d94f25c). Solo lectura: reservar y anular quedan fuera del servidor.
import { decode, get, SourceError, type Fetch } from '@reforma-digital/mcp/comun';
import { TIPOS_DOCUMENTO } from './cita-tipos';
import type {
  Atribucion,
  Cita,
  ClienteCita,
  HuecoCita,
  Meta,
  OpcionesHuecos,
  OpcionesProximo,
  OpcionesServicios,
  OpcionesVerCita,
  RespuestaCita,
  RespuestaHuecos,
  RespuestaServicios,
  ServicioCita,
  TipoDocumento,
} from './cita-tipos';

export const API = 'https://citaprevia.alicante.es/citaprevia/api';

export const SOURCE =
  'Fuente: Ayuntamiento de Alicante, cita previa (citaprevia.alicante.es), reproducción libre para fines no lucrativos citando la fuente (aviso legal del portal y Ley 37/2007). Cítala al usar los datos.';

const ATRIBUCION = {
  fuente: 'Ayuntamiento de Alicante',
  licencia:
    'Reproducción libre para fines no lucrativos citando la fuente (aviso legal del portal y Ley 37/2007)',
  url: 'https://citaprevia.alicante.es/citaprevia/',
} as const;

const MENSAJE_CAMBIADO =
  'La web del Ayuntamiento ha cambiado: la API de cita previa ya no responde como antes.';
const TTL_LISTADO = 24 * 60 * 60 * 1000;
const TTL_HUECOS = 2 * 60 * 1000;
const MAX_DIAS = 31;
// El endpoint es público y la URL lleva la fecha que pida quien llama: sin tope, la caché del
// proceso crecería con cada fecha distinta que se pida.
const MAX_ENTRADAS_CACHE = 500;
const CORTE_TARDE = '14:00';

const ID_TIPO_DOCUMENTO: Record<TipoDocumento, string> = {
  NIF: '1',
  NIE: '2',
  PASAPORTE: '3',
  CIF: '4',
};

type Area = {
  id: string;
  nombre: string;
  oficina: string | null;
  telefono: string | null;
  correo: string | null;
};

type Gestion = {
  id_area: string;
  id_cola: string;
  nombre: string;
  descripcion: string | null;
  dias_anticipacion: number | null;
  requiere_motivo: boolean;
  solo_telefono: boolean;
};

type Apoyo = Record<string, unknown>;

type EntradaCache = { at: number; body: string };

type Descarga = {
  body: string;
  consultado: number;
  fromCache: boolean;
  cortesia?: string;
};

const esObjeto = (valor: unknown): valor is Apoyo =>
  typeof valor === 'object' && valor !== null && !Array.isArray(valor);

function cambiado(): SourceError {
  return new SourceError(MENSAJE_CAMBIADO);
}

/** Un campo de texto opcional del JSON: null/ausente es null; otro tipo es fuente cambiada. */
function texto(objeto: Apoyo, campo: string): string | null {
  const valor = objeto[campo];
  if (valor === undefined || valor === null) return null;
  if (typeof valor !== 'string') throw cambiado();
  return valor;
}

function booleano(objeto: Apoyo, campo: string): boolean {
  const valor = objeto[campo];
  if (valor === undefined || valor === null) return false;
  if (typeof valor !== 'boolean') throw cambiado();
  return valor;
}

function entero(objeto: Apoyo, campo: string): number | null {
  const valor = objeto[campo];
  if (valor === undefined || valor === null) return null;
  if (typeof valor !== 'number' || !Number.isInteger(valor)) throw cambiado();
  return valor;
}

function absText(valor: string | null): string | null {
  if (valor === null) return null;
  const limpio = valor.trim();
  if (limpio === '' || limpio === '.') return null;
  return limpio;
}

function areaOffice(objeto: Apoyo): string | null {
  const direccion = absText(texto(objeto, 'direccion'));
  if (direccion === null) return null;
  const postal = texto(objeto, 'codigoPostal');
  const codigo = postal === null ? '' : postal.trim();
  if (codigo === '' || codigo === '.') return direccion;
  return `${direccion}, ${codigo}`;
}

const TAGS_SALTO = /<br\s*\/?>|<\/p>|<p[^>]*>/gi;
const CUALQUIER_TAG = /<\/?[a-zA-Z][^>]*>/g;

function cleanHTML(valor: string): string {
  const conSaltos = valor.replace(TAGS_SALTO, '\n').replace(CUALQUIER_TAG, '');
  const decodificado = decode(conSaltos);
  const lineas = decodificado
    .split('\n')
    .map((linea) =>
      linea
        .split(/\s+/)
        .filter((trozo) => trozo !== '')
        .join(' '),
    )
    .filter((linea) => linea !== '');
  return lineas.join('\n');
}

function cleanHTMLPointer(valor: string): string | null {
  const limpio = cleanHTML(valor);
  if (limpio === '' || limpio === '.') return null;
  return limpio;
}

function parsearAreas(body: string): Area[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    throw cambiado();
  }
  if (!Array.isArray(parsed)) throw cambiado();
  const areas: Area[] = [];
  const vistos = new Set<string>();
  for (const elemento of parsed) {
    if (!esObjeto(elemento)) throw cambiado();
    const crudo = elemento;
    const id = (texto(crudo, 'id') ?? '').trim();
    if (id === '' || vistos.has(id)) throw cambiado();
    vistos.add(id);
    const nombre = (texto(crudo, 'nombre') ?? '').trim();
    if (nombre === '') throw cambiado();
    areas.push({
      id,
      nombre,
      oficina: areaOffice(crudo),
      telefono: absText(texto(crudo, 'telefono')),
      correo: absText(texto(crudo, 'email')),
    });
  }
  return areas;
}

function parsearGestiones(body: string, areaId: string): Gestion[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    throw cambiado();
  }
  if (!Array.isArray(parsed)) throw cambiado();
  const gestiones: Gestion[] = [];
  for (const elemento of parsed) {
    if (!esObjeto(elemento)) throw cambiado();
    const crudo = elemento;
    const id = (texto(crudo, 'id') ?? '').trim();
    if (id === '') throw cambiado();
    const idServicio = texto(crudo, 'idServicio');
    if (idServicio !== null && idServicio.trim() !== areaId) throw cambiado();
    const nombre = (texto(crudo, 'nombre') ?? '').trim();
    if (nombre === '') throw cambiado();
    const descripcion = texto(crudo, 'descripcion');
    gestiones.push({
      id_area: areaId,
      id_cola: id,
      nombre,
      descripcion: descripcion === null ? null : cleanHTMLPointer(descripcion),
      dias_anticipacion: entero(crudo, 'maxCitas'),
      requiere_motivo: booleano(crudo, 'motivo'),
      solo_telefono: booleano(crudo, 'colaRestringida'),
    });
  }
  return gestiones;
}

const HORA_COMPLETA = /^[0-9]{2}:[0-9]{2}:[0-9]{2}$/;

function parsearHuecos(body: string, areaId: string, queueId: string, fecha: string): HuecoCita[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    throw cambiado();
  }
  if (!Array.isArray(parsed)) throw cambiado();
  const huecos: HuecoCita[] = [];
  for (const elemento of parsed) {
    if (typeof elemento !== 'string') throw cambiado();
    const hora = elemento.trim();
    if (!HORA_COMPLETA.test(hora)) throw cambiado();
    const hm = hora.slice(0, 5);
    const sello = `${fecha.replaceAll('-', '')}-${hm.replaceAll(':', '')}`;
    huecos.push({
      id: `cita-hueco-${areaId}-${queueId}-${sello}`,
      id_area: areaId,
      id_cola: queueId,
      fecha,
      hora: hm,
    });
  }
  return huecos;
}

function primerNoVacio(a: string | null, b: string | null): string | null {
  for (const candidato of [a, b]) {
    if (candidato !== null) {
      const limpio = candidato.trim();
      if (limpio !== '') return limpio;
    }
  }
  return null;
}

function relojNormalizado(valor: string): string {
  const match = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(valor);
  if (match === null) return valor;
  const hora = Number(match[1]);
  const minuto = Number(match[2]);
  const segundo = match[3] === undefined ? 0 : Number(match[3]);
  if (hora > 23 || minuto > 59 || segundo > 59) return valor;
  return `${match[1]}:${match[2]}`;
}

function fechaValida(valor: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor);
  if (match === null) return null;
  const anio = Number(match[1]);
  const mes = Number(match[2]);
  const dia = Number(match[3]);
  if (mes < 1 || mes > 12 || dia < 1) return null;
  const bisiesto = (anio % 4 === 0 && anio % 100 !== 0) || anio % 400 === 0;
  const diasMes = [31, bisiesto ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const cupo = diasMes[mes - 1];
  if (cupo === undefined || dia > cupo) return null;
  return valor;
}

function parsearCita(body: string): Cita {
  const recortado = body.trim();
  if (recortado === '' || recortado === 'null') {
    return {
      id: 'cita',
      id_area: null,
      id_cola: null,
      codigo: null,
      fecha: null,
      hora: null,
      oficina: null,
      estado: null,
      documento_enmascarado: null,
    };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(recortado);
  } catch {
    throw cambiado();
  }
  if (!esObjeto(parsed)) throw cambiado();
  const crudo = parsed;
  const codigo = primerNoVacio(texto(crudo, 'codCita'), texto(crudo, 'codigoCita'));
  const idArea = primerNoVacio(texto(crudo, 'idServicio'), null);
  const idCola = primerNoVacio(texto(crudo, 'idCola'), null);
  const fechaCruda = texto(crudo, 'fecha');
  const fecha = fechaCruda === null ? null : fechaValida(fechaCruda.trim());
  const horaCruda = texto(crudo, 'hora');
  let hora: string | null = null;
  if (horaCruda !== null) {
    const limpia = horaCruda.trim();
    if (limpia !== '') hora = relojNormalizado(limpia);
  }
  const documento = texto(crudo, 'documento');
  const oficina = texto(crudo, 'oficina');
  const estado = texto(crudo, 'estado');
  return {
    id: codigo === null ? 'cita' : `cita-${codigo}`,
    id_area: idArea,
    id_cola: idCola,
    codigo,
    fecha,
    hora,
    oficina,
    estado,
    documento_enmascarado: documento === null ? null : maskDocument(documento),
  };
}

/** Enmascara un documento como MaskDocument de alicante-cli: *** + últimos cuatro alfanuméricos + *. */
export function maskDocument(documento: string): string {
  const alfanumericos: string[] = [];
  for (const caracter of documento.trim()) {
    const esLetra = (caracter >= 'a' && caracter <= 'z') || (caracter >= 'A' && caracter <= 'Z');
    const esDigito = caracter >= '0' && caracter <= '9';
    if (esLetra || esDigito) alfanumericos.push(caracter);
  }
  const conservar = Math.min(4, alfanumericos.length);
  return `***${alfanumericos.slice(alfanumericos.length - conservar).join('')}*`;
}

function parseDocumentType(raw: string): TipoDocumento {
  const normalizado = raw.trim().toUpperCase();
  for (const tipo of TIPOS_DOCUMENTO) {
    if (tipo === normalizado || ID_TIPO_DOCUMENTO[tipo] === normalizado) return tipo;
  }
  throw new SourceError(`El tipo de documento «${raw}» no vale: usa NIF, NIE, PASAPORTE o CIF.`);
}

function documentKind(documento: string, tipo?: string): TipoDocumento {
  if (tipo !== undefined && tipo.trim() !== '') return parseDocumentType(tipo);
  const doc = documento.trim().toUpperCase().replaceAll('-', '').replaceAll(' ', '');
  if (doc === '') {
    throw new SourceError(
      'Indica el documento con el que se reservó la cita. El tipo de documento no se puede adivinar sin él.',
    );
  }
  const primero = doc.slice(0, 1);
  if (primero === 'X' || primero === 'Y' || primero === 'Z') return 'NIE';
  if (primero >= '0' && primero <= '9') return 'NIF';
  throw new SourceError(
    'El documento no tiene la forma de un NIF ni de un NIE: indica tipo_documento (NIF, NIE, PASAPORTE o CIF).',
  );
}

function parseServicio(raw: string): { area: string; queue: string } {
  const normalizado = raw.trim().toUpperCase();
  const corte = normalizado.indexOf('-');
  if (corte === -1) {
    throw new SourceError(
      `El servicio ${JSON.stringify(raw)} no tiene la forma ÁREA-COLA (por ejemplo R-A, Sanciones de Tráfico).`,
    );
  }
  const area = normalizado.slice(0, corte).trim();
  const queue = normalizado.slice(corte + 1).trim();
  if (area === '' || queue === '') {
    throw new SourceError(
      `El servicio ${JSON.stringify(raw)} no tiene la forma ÁREA-COLA (por ejemplo R-A, Sanciones de Tráfico).`,
    );
  }
  return { area, queue };
}

function parseFecha(raw: string, campo: string): string {
  const fecha = fechaValida(raw);
  if (fecha === null) {
    throw new SourceError(
      `El argumento «${campo}» ${JSON.stringify(raw)} no es una fecha: usa el formato AAAA-MM-DD.`,
    );
  }
  return fecha;
}

function validarLimite(limite: number): void {
  if (limite < 0) {
    throw new SourceError(
      'El argumento «limite» no admite números negativos: usa un número de resultados positivo, o cero para no limitar.',
    );
  }
}

function cortar<T>(lista: T[], limite: number): T[] {
  if (limite <= 0 || lista.length <= limite) return lista;
  return lista.slice(0, limite);
}

function sumarDias(fecha: string, dias: number): string {
  const [anio, mes, dia] = fecha.split('-').map(Number);
  if (anio === undefined || mes === undefined || dia === undefined) throw cambiado();
  const instante = new Date(0);
  instante.setUTCFullYear(anio, mes - 1, dia + dias);
  const y = String(instante.getUTCFullYear()).padStart(4, '0');
  const m = String(instante.getUTCMonth() + 1).padStart(2, '0');
  const d = String(instante.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

const FORMATO_MADRID = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Madrid',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

function parteMadrid(tipo: 'year' | 'month' | 'day', ahoraMs: number): string {
  for (const parte of FORMATO_MADRID.formatToParts(new Date(ahoraMs))) {
    if (parte.type === tipo) return parte.value;
  }
  throw new Error(`no se pudo leer la parte ${tipo} de la fecha de Madrid`);
}

function hoyMadrid(ahoraMs: number): string {
  return `${parteMadrid('year', ahoraMs)}-${parteMadrid('month', ahoraMs)}-${parteMadrid('day', ahoraMs)}`;
}

function iso(ms: number): string {
  return new Date(ms).toISOString();
}

function edadSegundos(consultado: number, ahora: number): number {
  const edad = Math.floor((ahora - consultado) / 1000);
  return edad < 0 ? 0 : edad;
}

function duracionCortesia(transcurridoMs: number): string {
  const segundos = Math.floor(transcurridoMs / 1000);
  if (segundos < 60) return `${segundos} segundos`;
  return `${Math.floor(segundos / 60)} min ${segundos % 60} s`;
}

function avisoCortesia(transcurridoMs: number): string {
  return `Cortesía: la consulta de esta gestión se hizo hace ${duracionCortesia(transcurridoMs)}; se sirve esa respuesta y no se repite la petición antes de 2 minutos.`;
}

function redactarDatosPersonales(textoOriginal: string): string {
  return textoOriginal.replace(
    /("(?:documentoIdentidad|documento|telefono|correo)"\s*:\s*")[^"]*(")/g,
    '$1[[DATO_OCULTO]]$2',
  );
}

function mensajeJson(body: string): string {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    parsed = null;
  }
  if (!esObjeto(parsed)) return '';
  const mensaje = parsed.message;
  if (typeof mensaje !== 'string') return '';
  return redactarDatosPersonales(mensaje.trim());
}

function errorDeEstadoShow(status: number, body: string): SourceError {
  if (status === 400 || status === 404 || status === 409) {
    const mensaje = mensajeJson(body);
    const textoError =
      mensaje === ''
        ? 'La cita previa no reconoce esos datos.'
        : `La cita previa no reconoce esos datos: ${mensaje}.`;
    return new SourceError(textoError, status);
  }
  return new SourceError(MENSAJE_CAMBIADO, status);
}

function errorDeListado(error: unknown): SourceError {
  if (!(error instanceof SourceError)) {
    return new SourceError('La fuente no responde. Prueba más tarde.');
  }
  const status = error.status;
  if (status === undefined) return error;
  if (status === 429) {
    return new SourceError(
      'El servicio de cita previa pide esperar: recibió demasiadas peticiones.',
      status,
    );
  }
  if (status === 403) {
    return new SourceError('El servicio de cita previa bloqueó la consulta.', status);
  }
  if (status >= 500) {
    return new SourceError('El servicio de cita previa no responde bien ahora mismo.', status);
  }
  return new SourceError(MENSAJE_CAMBIADO, status);
}

function atribucion(consultadoMs: number): Atribucion {
  return { ...ATRIBUCION, consultado: iso(consultadoMs) };
}

function crearMeta(consultadoMs: number, desdeCache: boolean, total: number, aviso?: string): Meta {
  const meta: Meta = {
    consultado: iso(consultadoMs),
    edad_segundos: edadSegundos(consultadoMs, Date.now()),
    desde_cache: desdeCache,
    total,
  };
  if (aviso !== undefined) meta.aviso = aviso;
  return meta;
}

function areasDe(areas: Area[], areaId: string): Area[] {
  return areas.filter((area) => area.id === areaId);
}

function tieneArea(areas: Area[], areaId: string): boolean {
  return areas.some((area) => area.id === areaId);
}

function errorAreaDesconocida(asked: string, areas: Area[]): SourceError {
  const nombres = areas.map((area) => `${area.id} ${area.nombre}`).join(', ');
  return new SourceError(
    `El área de cita previa ${JSON.stringify(asked)} no existe. Las áreas con cita previa son: ${nombres}.`,
  );
}

function errorGestionDesconocida(area: string, queue: string, gestiones: Gestion[]): SourceError {
  if (gestiones.length === 0) {
    return new SourceError(
      `La gestión ${area}-${queue} de cita previa no existe. El área ${area} no tiene gestiones con cita previa (su listado /cola no devuelve ninguna).`,
    );
  }
  const nombres = gestiones.map((g) => `${area}-${g.id_cola} ${g.nombre}`).join(', ');
  return new SourceError(
    `La gestión ${area}-${queue} de cita previa no existe. Las gestiones del área ${area} son: ${nombres}.`,
  );
}

type Cliente = {
  areas: (refrescar: boolean) => Promise<{ areas: Area[]; consultado: number; fromCache: boolean }>;
  gestiones: (
    areaId: string,
    refrescar: boolean,
  ) => Promise<{ gestiones: Gestion[]; consultado: number; fromCache: boolean }>;
  huecos: (
    areaId: string,
    queueId: string,
    fecha: string,
    refrescar: boolean,
  ) => Promise<{
    huecos: HuecoCita[];
    consultado: number;
    fromCache: boolean;
    cortesia?: string;
  }>;
  consulta: (
    codigo: string,
    documentoTipo: TipoDocumento,
    documento: string,
  ) => Promise<{ body: string; consultado: number }>;
};

function crearCliente(fetchImpl: Fetch): Cliente {
  const cache = new Map<string, EntradaCache>();

  async function descargar(url: string, ttl: number, refrescar: boolean): Promise<Descarga> {
    const ahora = Date.now();
    const guardada = cache.get(url);
    if (!refrescar && guardada !== undefined && ahora - guardada.at < ttl) {
      const descarga: Descarga = {
        body: guardada.body,
        consultado: guardada.at,
        fromCache: true,
      };
      if (ttl === TTL_HUECOS) descarga.cortesia = avisoCortesia(ahora - guardada.at);
      return descarga;
    }
    const consultado = Date.now();
    let response: Response;
    try {
      response = await get(fetchImpl, url, 'application/json');
    } catch (error) {
      throw errorDeListado(error);
    }
    let body: string;
    try {
      body = await response.text();
    } catch {
      throw new SourceError('La fuente no responde. Prueba más tarde.');
    }
    cache.set(url, { at: consultado, body });
    for (const [clave, entrada] of cache) {
      if (consultado - entrada.at >= TTL_LISTADO) cache.delete(clave);
    }
    for (const clave of cache.keys()) {
      if (cache.size <= MAX_ENTRADAS_CACHE) break;
      cache.delete(clave);
    }
    return { body, consultado, fromCache: false };
  }

  async function areas(refrescar: boolean) {
    const res = await descargar(`${API}/servicio`, TTL_LISTADO, refrescar);
    return { areas: parsearAreas(res.body), consultado: res.consultado, fromCache: res.fromCache };
  }

  async function gestiones(areaId: string, refrescar: boolean) {
    const url = `${API}/cola?idServicio=${encodeURIComponent(areaId)}`;
    const res = await descargar(url, TTL_LISTADO, refrescar);
    return {
      gestiones: parsearGestiones(res.body, areaId),
      consultado: res.consultado,
      fromCache: res.fromCache,
    };
  }

  async function huecos(areaId: string, queueId: string, fecha: string, refrescar: boolean) {
    const url = `${API}/citas-disponibles?idServicio=${encodeURIComponent(areaId)}&idCola=${encodeURIComponent(queueId)}&fecha=${encodeURIComponent(fecha)}`;
    const res = await descargar(url, TTL_HUECOS, refrescar);
    return {
      huecos: parsearHuecos(res.body, areaId, queueId, fecha),
      consultado: res.consultado,
      fromCache: res.fromCache,
      cortesia: res.cortesia,
    };
  }

  async function consulta(codigo: string, documentoTipo: TipoDocumento, documento: string) {
    const url = `${API}/consultar-cita-previa?codigoCita=${encodeURIComponent(codigo)}&tipoDocumento=${encodeURIComponent(ID_TIPO_DOCUMENTO[documentoTipo])}&documentoIdentidad=${encodeURIComponent(documento)}`;
    const consultado = Date.now();
    try {
      const response = await fetchImpl(url, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(20_000),
      });
      const body = await response.text();
      if (!response.ok) throw errorDeEstadoShow(response.status, body);
      return { body, consultado };
    } catch (error) {
      if (error instanceof SourceError) throw error;
      throw new SourceError('La fuente no responde. Prueba más tarde.');
    }
  }

  return { areas, gestiones, huecos, consulta };
}

function primeroQueEncaja(huecos: HuecoCita[], manana: boolean, tarde: boolean): HuecoCita | null {
  for (const hueco of huecos) {
    if (manana && !(hueco.hora < CORTE_TARDE)) continue;
    if (tarde && !(hueco.hora >= CORTE_TARDE)) continue;
    return hueco;
  }
  return null;
}

type DiaRecorrido = { fecha: string; huecos: HuecoCita[] };

type ResultadoRecorrido = {
  horizonte: number;
  dias: DiaRecorrido[];
  consultado: number;
  desdeCache: boolean;
  cortesia?: string;
};

async function caminar(
  cliente: Cliente,
  area: string,
  queue: string,
  desde: string,
  hasta: string | null,
  refrescar: boolean,
  parar?: (dia: DiaRecorrido) => boolean,
): Promise<ResultadoRecorrido> {
  const areasRes = await cliente.areas(false);
  if (!tieneArea(areasRes.areas, area)) {
    throw errorAreaDesconocida(area, areasRes.areas);
  }
  const gestionesRes = await cliente.gestiones(area, refrescar);
  const gestion = gestionesRes.gestiones.find((g) => g.id_cola === queue);
  if (gestion === undefined) {
    throw errorGestionDesconocida(area, queue, gestionesRes.gestiones);
  }
  if (gestion.dias_anticipacion === null) {
    throw new SourceError(
      `La gestión ${area}-${queue} no declara su horizonte de cita previa (maxCitas), así que no se puede recorrer día a día sin inventar un límite.`,
    );
  }
  const horizonte = Math.min(gestion.dias_anticipacion, MAX_DIAS);
  const ultimoDia = sumarDias(hoyMadrid(Date.now()), horizonte);
  let consultado: number | undefined;
  let desdeCache = areasRes.fromCache && gestionesRes.fromCache;
  let cortesia: string | undefined;
  const dias: DiaRecorrido[] = [];

  for (let i = 0; i < horizonte; i++) {
    const fecha = sumarDias(desde, i);
    if (fecha > ultimoDia) break;
    if (hasta !== null && fecha > hasta) break;
    const res = await cliente.huecos(area, queue, fecha, refrescar);
    consultado = consultado === undefined ? res.consultado : Math.max(consultado, res.consultado);
    desdeCache = desdeCache && res.fromCache;
    if (res.cortesia !== undefined) cortesia = res.cortesia;
    const dia: DiaRecorrido = { fecha, huecos: res.huecos };
    if (dia.huecos.length > 0) dias.push(dia);
    if (parar !== undefined && parar(dia)) break;
  }

  const consultadoFinal =
    consultado === undefined ? Math.max(areasRes.consultado, gestionesRes.consultado) : consultado;
  return { horizonte, dias, consultado: consultadoFinal, desdeCache, cortesia };
}

export function crearClienteCita(fetchImpl: Fetch): ClienteCita {
  const cliente = crearCliente(fetchImpl);

  async function servicios(opciones: OpcionesServicios): Promise<RespuestaServicios> {
    validarLimite(opciones.limite);
    const areaPedida = opciones.area === undefined ? '' : opciones.area.trim().toUpperCase();
    const resAreas = await cliente.areas(opciones.refrescar);
    const areas = [...resAreas.areas].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    if (areaPedida !== '' && !tieneArea(areas, areaPedida)) {
      throw errorAreaDesconocida(areaPedida, areas);
    }
    const consultadas = areaPedida === '' ? areas : areasDe(areas, areaPedida);
    let consultado = resAreas.consultado;
    let desdeCache = resAreas.fromCache;
    const todos: ServicioCita[] = [];
    for (const area of consultadas) {
      const resGestiones = await cliente.gestiones(area.id, opciones.refrescar);
      consultado = Math.max(consultado, resGestiones.consultado);
      desdeCache = desdeCache && resGestiones.fromCache;
      for (const gestion of resGestiones.gestiones) {
        todos.push({
          id: `cita-${area.id}-${gestion.id_cola}`,
          id_area: area.id,
          id_cola: gestion.id_cola,
          area: area.nombre,
          nombre: gestion.nombre,
          descripcion: gestion.descripcion,
          oficina: area.oficina,
          telefono: area.telefono,
          correo: area.correo,
          solo_telefono: gestion.solo_telefono,
          dias_anticipacion: gestion.dias_anticipacion,
          requiere_motivo: gestion.requiere_motivo,
        });
      }
    }
    const total = todos.length;
    return {
      schema_version: 1,
      consulta: { area: areaPedida === '' ? null : areaPedida, limite: opciones.limite },
      meta: crearMeta(consultado, desdeCache, total),
      servicios: cortar(todos, opciones.limite),
      atribucion: atribucion(consultado),
    };
  }

  async function huecos(opciones: OpcionesHuecos): Promise<RespuestaHuecos> {
    validarLimite(opciones.limite);
    const { area, queue } = parseServicio(opciones.servicio);
    const fecha = parseFecha(opciones.fecha, 'fecha');
    const resAreas = await cliente.areas(false);
    if (!tieneArea(resAreas.areas, area)) {
      throw errorAreaDesconocida(area, resAreas.areas);
    }
    const res = await cliente.huecos(area, queue, fecha, opciones.refrescar);
    const total = res.huecos.length;
    const huecosCortados = cortar(res.huecos, opciones.limite);
    return {
      schema_version: 1,
      consulta: { servicio: `${area}-${queue}`, fecha, limite: opciones.limite },
      meta: crearMeta(res.consultado, res.fromCache, total, res.cortesia),
      huecos: huecosCortados,
      atribucion: atribucion(res.consultado),
    };
  }

  async function proximoHueco(opciones: OpcionesProximo): Promise<RespuestaHuecos> {
    const { area, queue } = parseServicio(opciones.servicio);
    const antesDe =
      opciones.antesDe === undefined || opciones.antesDe === ''
        ? null
        : parseFecha(opciones.antesDe, 'antes_de');
    if (opciones.manana && opciones.tarde) {
      throw new SourceError(
        'Los argumentos «manana» y «tarde» son excluyentes: elige uno de los dos.',
      );
    }
    const manana = sumarDias(hoyMadrid(Date.now()), 1);
    if (antesDe !== null && antesDe < manana) {
      throw new SourceError(
        `La fecha «antes_de» ${antesDe} es anterior al inicio de la búsqueda (el ${manana}). El primer día que se consulta es mañana.`,
      );
    }
    const recorrido = await caminar(
      cliente,
      area,
      queue,
      manana,
      antesDe,
      opciones.refrescar,
      (dia) => primeroQueEncaja(dia.huecos, opciones.manana, opciones.tarde) !== null,
    );
    let encontrado: HuecoCita | null = null;
    for (const dia of recorrido.dias) {
      const hueco = primeroQueEncaja(dia.huecos, opciones.manana, opciones.tarde);
      if (hueco !== null) {
        encontrado = hueco;
        break;
      }
    }
    let aviso: string | undefined;
    if (encontrado === null) {
      let que = 'hueco';
      if (opciones.manana) que = 'mañana con hueco';
      else if (opciones.tarde) que = 'tarde con hueco';
      aviso =
        antesDe !== null
          ? `No hay ${que} antes del ${antesDe} (antes_de).`
          : `No hay ${que} en el horizonte de la gestión (${recorrido.horizonte} días desde el ${manana}).`;
    } else if (recorrido.cortesia !== undefined) {
      aviso = recorrido.cortesia;
    }
    const lista = encontrado === null ? [] : [encontrado];
    return {
      schema_version: 1,
      consulta: {
        servicio: `${area}-${queue}`,
        antes_de: antesDe,
        manana: opciones.manana,
        tarde: opciones.tarde,
      },
      meta: crearMeta(recorrido.consultado, recorrido.desdeCache, lista.length, aviso),
      huecos: lista,
      atribucion: atribucion(recorrido.consultado),
    };
  }

  async function verCita(opciones: OpcionesVerCita): Promise<RespuestaCita> {
    const codigo = opciones.codigo.trim();
    if (codigo === '') {
      throw new SourceError('Indica el código de la cita (codigo).');
    }
    const documento = opciones.documento.trim();
    if (documento === '') {
      throw new SourceError('Indica el documento con el que se reservó la cita (documento).');
    }
    const tipo = documentKind(documento, opciones.tipoDocumento);
    const res = await cliente.consulta(codigo, tipo, documento);
    const cita = parsearCita(res.body);
    if (cita.documento_enmascarado === null) {
      cita.documento_enmascarado = maskDocument(documento);
    }
    return {
      schema_version: 1,
      consulta: { codigo, tipo_documento: tipo },
      meta: crearMeta(res.consultado, false, 1),
      citas: [cita],
      atribucion: atribucion(res.consultado),
    };
  }

  return { servicios, huecos, proximoHueco, verCita };
}
