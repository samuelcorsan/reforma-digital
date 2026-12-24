// Cliente de la API anónima de cita previa del Ayuntamiento de Alicante
// (/citaprevia/api), port de internal/source/cita y internal/app/appointments.go
// de alicante-cli (https://github.com/aam9063/alicante-cli, MIT, v0.2.0,
// commit d94f25c). Solo lectura: reservar y anular quedan fuera del servidor.
import { get, SourceError, type Fetch } from '@reforma-digital/mcp/comun';
import { cleanHTMLPointer } from './html';
import type {
  Atribucion,
  ClienteCita,
  HuecoCita,
  Meta,
  OpcionesHuecos,
  OpcionesProximo,
  OpcionesServicios,
  RespuestaHuecos,
  RespuestaServicios,
  ServicioCita,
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
// El endpoint es público y la URL lleva la fecha que pida quien llama: sin tope, la caché del
// proceso crecería con cada fecha distinta que se pida.
const MAX_ENTRADAS_CACHE = 500;
const CORTE_TARDE = '14:00';
// Tope de días que recorre proximo_hueco en una llamada: el horizonte de algunas gestiones
// supera los 250 días y una web pública no puede lanzar cientos de peticiones seguidas.
const MAX_DIAS_PROXIMO = 31;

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

  return { areas, gestiones, huecos };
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
  ultimoDia: string;
  dias: DiaRecorrido[];
  consultado: number;
  desdeCache: boolean;
  cortesia?: string;
  soloTelefono: boolean;
  ultimaFecha: string | null;
  diasConsultados: number;
};

async function caminar(
  cliente: Cliente,
  area: string,
  queue: string,
  desde: string,
  hasta: string | null,
  topeDias: number,
  parar?: (dia: DiaRecorrido) => boolean,
): Promise<ResultadoRecorrido> {
  const areasRes = await cliente.areas(false);
  if (!tieneArea(areasRes.areas, area)) {
    throw errorAreaDesconocida(area, areasRes.areas);
  }
  const gestionesRes = await cliente.gestiones(area, false);
  const gestion = gestionesRes.gestiones.find((g) => g.id_cola === queue);
  if (gestion === undefined) {
    throw errorGestionDesconocida(area, queue, gestionesRes.gestiones);
  }
  if (gestion.dias_anticipacion === null) {
    throw new SourceError(
      `La gestión ${area}-${queue} no declara su horizonte de cita previa (maxCitas), así que no se puede recorrer día a día sin inventar un límite.`,
    );
  }
  const horizonte = gestion.dias_anticipacion;
  const ultimoDia = sumarDias(hoyMadrid(Date.now()), horizonte);
  let consultado: number | undefined;
  let desdeCache = areasRes.fromCache && gestionesRes.fromCache;
  let cortesia: string | undefined;
  const dias: DiaRecorrido[] = [];
  let ultimaFecha: string | null = null;
  let diasConsultados = 0;

  for (let i = 0; i < horizonte && i < topeDias; i++) {
    const fecha = sumarDias(desde, i);
    if (fecha > ultimoDia) break;
    if (hasta !== null && fecha > hasta) break;
    const res = await cliente.huecos(area, queue, fecha, false);
    consultado = consultado === undefined ? res.consultado : Math.max(consultado, res.consultado);
    desdeCache = desdeCache && res.fromCache;
    if (res.cortesia !== undefined) cortesia = res.cortesia;
    ultimaFecha = fecha;
    diasConsultados++;
    const dia: DiaRecorrido = { fecha, huecos: res.huecos };
    if (dia.huecos.length > 0) dias.push(dia);
    if (parar !== undefined && parar(dia)) break;
  }

  const consultadoFinal =
    consultado === undefined ? Math.max(areasRes.consultado, gestionesRes.consultado) : consultado;
  return {
    horizonte,
    ultimoDia,
    dias,
    consultado: consultadoFinal,
    desdeCache,
    cortesia,
    soloTelefono: gestion.solo_telefono,
    ultimaFecha,
    diasConsultados,
  };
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
    const hoy = hoyMadrid(Date.now());
    if (fecha < hoy) {
      throw new SourceError(
        `La fecha ${fecha} ya ha pasado: hoy en Madrid es ${hoy}. Elige un día a partir de hoy.`,
      );
    }
    const resAreas = await cliente.areas(false);
    if (!tieneArea(resAreas.areas, area)) {
      throw errorAreaDesconocida(area, resAreas.areas);
    }
    const resGestiones = await cliente.gestiones(area, opciones.refrescar);
    const gestion = resGestiones.gestiones.find((g) => g.id_cola === queue);
    if (gestion === undefined) {
      throw errorGestionDesconocida(area, queue, resGestiones.gestiones);
    }
    const avisos: string[] = [];
    if (gestion.dias_anticipacion !== null) {
      const ultimoDia = sumarDias(hoy, gestion.dias_anticipacion);
      if (fecha > ultimoDia) {
        avisos.push(
          `La fecha ${fecha} supera el horizonte de la gestión ${area}-${queue} (${gestion.dias_anticipacion} días, hasta el ${ultimoDia}).`,
        );
      }
    }
    const res = await cliente.huecos(area, queue, fecha, opciones.refrescar);
    if (res.cortesia !== undefined) avisos.push(res.cortesia);
    const consultado = Math.max(resAreas.consultado, resGestiones.consultado, res.consultado);
    const desdeCache = resAreas.fromCache && resGestiones.fromCache && res.fromCache;
    const total = res.huecos.length;
    const huecosCortados = cortar(res.huecos, opciones.limite);
    const aviso = avisos.length === 0 ? undefined : avisos.join(' ');
    return {
      schema_version: 1,
      consulta: { servicio: `${area}-${queue}`, fecha, limite: opciones.limite },
      meta: crearMeta(consultado, desdeCache, total, aviso),
      huecos: huecosCortados,
      atribucion: atribucion(consultado),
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
    const desde =
      opciones.desde === undefined || opciones.desde === ''
        ? manana
        : parseFecha(opciones.desde, 'desde');
    if (desde < manana) {
      throw new SourceError(
        `La fecha «desde» ${desde} es anterior al inicio de la búsqueda (el ${manana}). El primer día que se consulta es mañana.`,
      );
    }
    if (antesDe !== null && antesDe < desde) {
      const inicio = desde === manana ? 'mañana' : `el ${desde}`;
      throw new SourceError(
        `La fecha «antes_de» ${antesDe} es anterior al inicio de la búsqueda (el ${desde}). El primer día que se consulta es ${inicio}.`,
      );
    }
    const recorrido = await caminar(
      cliente,
      area,
      queue,
      desde,
      antesDe,
      MAX_DIAS_PROXIMO,
      (dia) => primeroQueEncaja(dia.huecos, opciones.manana, opciones.tarde) !== null,
    );
    if (desde > recorrido.ultimoDia) {
      throw new SourceError(
        `La fecha «desde» ${desde} está más allá del horizonte de la gestión ${area}-${queue} (${recorrido.horizonte} días, hasta el ${recorrido.ultimoDia}).`,
      );
    }
    let encontrado: HuecoCita | null = null;
    for (const dia of recorrido.dias) {
      const hueco = primeroQueEncaja(dia.huecos, opciones.manana, opciones.tarde);
      if (hueco !== null) {
        encontrado = hueco;
        break;
      }
    }
    const avisos: string[] = [];
    if (recorrido.soloTelefono) {
      avisos.push(`La gestión ${area}-${queue} no se reserva en línea: es solo por teléfono.`);
    }
    if (encontrado === null) {
      let que = 'hueco';
      if (opciones.manana) que = 'mañana con hueco';
      else if (opciones.tarde) que = 'tarde con hueco';
      const finRango =
        antesDe !== null && antesDe < recorrido.ultimoDia ? antesDe : recorrido.ultimoDia;
      const topeAlcanzado =
        recorrido.diasConsultados === MAX_DIAS_PROXIMO &&
        recorrido.ultimaFecha !== null &&
        recorrido.ultimaFecha < finRango;
      if (topeAlcanzado && recorrido.ultimaFecha !== null) {
        const siguiente = sumarDias(recorrido.ultimaFecha, 1);
        avisos.push(
          `No hay ${que} hasta el ${recorrido.ultimaFecha}: se han mirado ${MAX_DIAS_PROXIMO} días por llamada. Para seguir, llama otra vez con «desde»: ${siguiente}.`,
        );
      } else if (antesDe !== null && antesDe <= recorrido.ultimoDia) {
        avisos.push(`No hay ${que} antes del ${antesDe} (antes_de).`);
      } else if (desde === manana) {
        avisos.push(
          `No hay ${que} en el horizonte de la gestión (${recorrido.horizonte} días desde el ${manana}).`,
        );
      } else {
        avisos.push(
          `No hay ${que} entre el ${desde} y el ${finRango}: el horizonte de la gestión llega hasta el ${recorrido.ultimoDia}.`,
        );
      }
    } else if (recorrido.cortesia !== undefined) {
      avisos.push(recorrido.cortesia);
    }
    const aviso = avisos.length === 0 ? undefined : avisos.join(' ');
    const lista = encontrado === null ? [] : [encontrado];
    return {
      schema_version: 1,
      consulta: {
        servicio: `${area}-${queue}`,
        antes_de: antesDe,
        desde,
        manana: opciones.manana,
        tarde: opciones.tarde,
      },
      meta: crearMeta(recorrido.consultado, recorrido.desdeCache, lista.length, aviso),
      huecos: lista,
      atribucion: atribucion(recorrido.consultado),
    };
  }

  return { servicios, huecos, proximoHueco };
}
