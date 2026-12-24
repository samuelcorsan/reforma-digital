// Cliente de la tanda de dinero del Ayuntamiento de Alicante: port de internal/source/
// {tributos,sede,transparencia} y de internal/app/{budget,taxes,holidays}.go de alicante-cli
// (https://github.com/aam9063/alicante-cli, MIT, v0.2.0, commit d94f25c). Solo lectura: los
// documentos se sirven enlazados tal como los publica la fuente, sin extraer importes de PDF ni
// calcular nada.
import { SourceError, type Fetch } from '@reforma-digital/mcp/comun';
import { crearCache, SinCache, type Descarga } from './cache';
import { hoyMadrid } from './fechas';
import { atribucion, crearMeta } from './meta';
import { esHostPermitido, pedirHtml, type MensajesPortal } from './portal';
import { validarLimite } from './validacion';
import {
  MENSAJE_CAMBIADO_HABILES,
  MENSAJE_CAMBIADO_TRANSPARENCIA,
  MENSAJE_CAMBIADO_TRIBUTOS,
  elegirPaginaEjercicio,
  parsearInhabiles,
  parsearListadoPresupuestos,
  parsearModificaciones,
  parsearPaginaEjercicio,
  parsearTributos,
} from './dinero-parse';
import type {
  ClienteDinero,
  DocumentoPresupuesto,
  OpcionesInhabiles,
  OpcionesPresupuesto,
  OpcionesTributos,
  RespuestaInhabiles,
  RespuestaPresupuesto,
  RespuestaTributos,
} from './dinero-tipos';

export const SOURCE_PRESUPUESTO =
  'Fuente: Ayuntamiento de Alicante, portal de gobierno abierto (www.alicante.es), reproducción libre para fines no lucrativos citando la fuente (aviso legal del portal y Ley 37/2007). Cítala al usar los datos.';

export const SOURCE_TRIBUTOS =
  'Fuente: Ayuntamiento de Alicante, calendario del contribuyente (www.alicante.es), reproducción libre para fines no lucrativos citando la fuente (aviso legal del portal y Ley 37/2007). Cítala al usar los datos.';

export const SOURCE_INHABILES =
  'Fuente: Ayuntamiento de Alicante, calendario de días inhábiles (sedeelectronica.alicante.es), reproducción libre para fines no lucrativos citando la fuente (aviso legal del portal y Ley 37/2007). Cítala al usar los datos.';

const PRESUPUESTOS_URL =
  'https://www.alicante.es/es/gobierno-abierto/transparencia/presupuestos-y-rendici%C3%B3n-de-cuentas/presupuestos-con-descripci%C3%B3n-de-las-principales-partidas-presupuestarias';
const MODIFICACIONES_URL =
  'https://www.alicante.es/es/gobierno-abierto/transparencia/presupuestos-y-rendici%C3%B3n-de-cuentas/modificaciones-presupuestarias';
const TRIBUTOS_URL = 'https://www.alicante.es/es/contenidos/calendario-del-contribuyente';
const INHABILES_URL = 'https://sedeelectronica.alicante.es/inhabiles.php';
const HOST_PORTAL = ['www.alicante.es'];
const HOST_SEDE = ['sedeelectronica.alicante.es'];
const TTL_PRESUPUESTO = 6 * 60 * 60 * 1000;
const TTL_TRIBUTOS = 7 * 24 * 60 * 60 * 1000;
const TTL_INHABILES = 7 * 24 * 60 * 60 * 1000;

const AVISO_PRESUPUESTO_PREFIJO =
  'La herramienta sirve la documentación del ejercicio y las modificaciones de crédito tal como las publica el portal, cada una con su enlace. ';
const AVISO_PRESUPUESTO_IMPORTES =
  'Los importes por capítulos se leen en el PDF enlazado de cada resumen: este servidor no los extrae. ';
const AVISO_PRESUPUESTO_COLA = 'No se calcula nada: ni desviaciones, ni porcentajes de ejecución.';
const AVISO_PRESUPUESTO =
  AVISO_PRESUPUESTO_PREFIJO + AVISO_PRESUPUESTO_IMPORTES + AVISO_PRESUPUESTO_COLA;

type MensajesDinero = MensajesPortal & { sinCache: string; fuera: string };

const MENSAJES_PRESUPUESTO: MensajesDinero = {
  bloqueado: 'El Ayuntamiento bloqueó la consulta del portal de gobierno abierto.',
  fuera:
    'La consulta del presupuesto lleva a un servidor ajeno al portal: se ha detenido antes de salir.',
  demasiadas:
    'El Ayuntamiento pide esperar: el portal de gobierno abierto recibió demasiadas peticiones.',
  sinRespuesta: 'El Ayuntamiento no responde bien ahora mismo.',
  sinConexion: 'No hay conexión con el Ayuntamiento ahora mismo.',
  sinCache: 'El modo sin red no tiene datos del presupuesto en caché.',
  cambiado: MENSAJE_CAMBIADO_TRANSPARENCIA,
};

const MENSAJES_TRIBUTOS: MensajesDinero = {
  bloqueado: 'El Ayuntamiento bloqueó la consulta del calendario del contribuyente.',
  fuera:
    'El calendario del contribuyente lleva a un servidor ajeno al portal: se ha detenido antes de salir.',
  demasiadas:
    'El Ayuntamiento pide esperar: la página del calendario recibió demasiadas peticiones.',
  sinRespuesta: 'El Ayuntamiento no responde bien ahora mismo.',
  sinConexion: 'No hay conexión con el Ayuntamiento ahora mismo.',
  sinCache: 'El modo sin red no tiene datos del calendario del contribuyente en caché.',
  cambiado: MENSAJE_CAMBIADO_TRIBUTOS,
};

const MENSAJES_INHABILES: MensajesDinero = {
  bloqueado: 'La Sede Electrónica bloqueó la consulta del calendario de días inhábiles.',
  fuera: 'La consulta se detuvo: la Sede redirigió a un host que este programa no consulta.',
  demasiadas:
    'La Sede Electrónica pide esperar: el calendario de días inhábiles recibió demasiadas peticiones.',
  sinRespuesta: 'La Sede Electrónica no responde bien ahora mismo.',
  sinConexion: 'No hay conexión con la Sede Electrónica ahora mismo.',
  sinCache: 'El modo sin red no tiene datos del calendario de días inhábiles en caché.',
  cambiado: MENSAJE_CAMBIADO_HABILES,
};

function validarAnio(anio: number): void {
  if (anio < 0 || anio > 2999) {
    throw new SourceError(
      `El argumento «year» espera un año de cuatro cifras (AAAA): ${anio} no lo es.`,
    );
  }
}

function validarHostDocumentos(documentos: DocumentoPresupuesto[]): void {
  for (const documento of documentos) {
    if (!esHostPermitido(documento.url, HOST_PORTAL)) {
      throw new SourceError(MENSAJES_PRESUPUESTO.fuera);
    }
  }
}

function masReciente(a: Descarga, b: Descarga): Descarga {
  return b.consultado > a.consultado ? b : a;
}

function avisoPresupuesto(pedido: number, servido: number): string {
  if (pedido <= 0) {
    return `Sin year se sirve el ejercicio ${servido}, el más reciente que el portal publica. ${AVISO_PRESUPUESTO}`;
  }
  return AVISO_PRESUPUESTO;
}

function avisoTributos(anio: number, regla: string): string {
  const textoRegla =
    regla === '' ? 'la página no lleva la regla de traslado al día hábil posterior.' : regla;
  return `El calendario se publica recurrente («de cada año»): las fechas se sirven con el año ${anio}. Regla publicada por la fuente: ${textoRegla} Esta herramienta no computa vencimientos ni traslada fechas por festivos; eso lo hace \`deadline_compute\` (PLZ-01).`;
}

function coberturaAnios(anios: number[]): string {
  if (anios.length === 1) return `solo tiene publicado el calendario de ${anios[0] ?? ''}`;
  return `los calendarios publicados son los de ${anios.join(', ')}`;
}

export function crearClienteDinero(fetchImpl: Fetch): ClienteDinero {
  const cacheHtml = crearCache();

  async function descargarHtml(
    url: string,
    ttl: number,
    refrescar: boolean,
    offline: boolean,
    hosts: string[],
    mensajes: MensajesDinero,
  ): Promise<Descarga> {
    try {
      return await cacheHtml(
        url,
        ttl,
        refrescar,
        () => pedirHtml(fetchImpl, url, hosts, mensajes),
        offline,
      );
    } catch (error) {
      if (error instanceof SinCache) throw new SourceError(mensajes.sinCache);
      throw error;
    }
  }

  async function presupuesto(opciones: OpcionesPresupuesto): Promise<RespuestaPresupuesto> {
    const year = opciones.year;
    validarLimite(opciones.limit, 'limit');
    validarAnio(year);
    const grep = opciones.grep ?? '';
    const listadoRes = await descargarHtml(
      PRESUPUESTOS_URL,
      TTL_PRESUPUESTO,
      opciones.refresh,
      opciones.offline,
      HOST_PORTAL,
      MENSAJES_PRESUPUESTO,
    );
    const entradas = parsearListadoPresupuestos(listadoRes.body);
    let anioServido = year;
    if (anioServido <= 0) {
      anioServido = entradas.reduce(
        (mayor, entrada) => (entrada.ejercicio > mayor ? entrada.ejercicio : mayor),
        0,
      );
      if (anioServido === 0) {
        throw new SourceError(MENSAJE_CAMBIADO_TRANSPARENCIA);
      }
    }
    let documentos: DocumentoPresupuesto[] = [];
    let actualizado: string | null = null;
    let fresca: Descarga = listadoRes;
    const publicado = entradas.some((entrada) => entrada.ejercicio === anioServido);
    if (publicado) {
      const pageURL = elegirPaginaEjercicio(entradas, anioServido);
      if (pageURL === '') throw new SourceError(MENSAJE_CAMBIADO_TRANSPARENCIA);
      const ejercicioRes = await descargarHtml(
        pageURL,
        TTL_PRESUPUESTO,
        opciones.refresh,
        opciones.offline,
        HOST_PORTAL,
        MENSAJES_PRESUPUESTO,
      );
      const ejercicio = parsearPaginaEjercicio(ejercicioRes.body, pageURL, anioServido);
      actualizado = ejercicio.actualizado;
      validarHostDocumentos(ejercicio.documentos);
      documentos = ejercicio.documentos;
      fresca = masReciente(fresca, ejercicioRes);
      const modsRes = await descargarHtml(
        MODIFICACIONES_URL,
        TTL_PRESUPUESTO,
        opciones.refresh,
        opciones.offline,
        HOST_PORTAL,
        MENSAJES_PRESUPUESTO,
      );
      documentos = documentos.concat(parsearModificaciones(modsRes.body, anioServido));
      fresca = masReciente(fresca, modsRes);
    }
    const filtrados = documentos.filter(
      (documento) => grep === '' || documento.titulo.toLowerCase().includes(grep.toLowerCase()),
    );
    const total = filtrados.length;
    const limitados = opciones.limit > 0 ? filtrados.slice(0, opciones.limit) : filtrados;
    const meta = crearMeta(
      fresca.consultado,
      fresca.fromCache,
      total,
      avisoPresupuesto(year, anioServido),
    );
    if (actualizado !== null) meta.publicado_en = actualizado;
    return {
      schema_version: 1,
      consulta: {
        year: year === 0 ? null : year,
        grep: grep === '' ? null : grep,
        limit: opciones.limit,
      },
      meta,
      documentos: limitados,
      atribucion: atribucion(PRESUPUESTOS_URL, fresca.consultado),
    };
  }

  async function tributos(opciones: OpcionesTributos): Promise<RespuestaTributos> {
    const year = opciones.year;
    validarLimite(opciones.limit, 'limit');
    validarAnio(year);
    const grep = opciones.grep ?? '';
    const res = await descargarHtml(
      TRIBUTOS_URL,
      TTL_TRIBUTOS,
      opciones.refresh,
      opciones.offline,
      HOST_PORTAL,
      MENSAJES_TRIBUTOS,
    );
    const anioServido = year <= 0 ? Number(hoyMadrid(res.consultado).slice(0, 4)) : year;
    const calendario = parsearTributos(res.body, anioServido);
    const filtrados = calendario.periodos.filter(
      (periodo) => grep === '' || periodo.tributo.toLowerCase().includes(grep.toLowerCase()),
    );
    const total = filtrados.length;
    const limitados = opciones.limit > 0 ? filtrados.slice(0, opciones.limit) : filtrados;
    const meta = crearMeta(
      res.consultado,
      res.fromCache,
      total,
      avisoTributos(anioServido, calendario.regla),
    );
    if (calendario.actualizado !== null) meta.publicado_en = calendario.actualizado;
    return {
      schema_version: 1,
      consulta: {
        year: year === 0 ? null : year,
        grep: grep === '' ? null : grep,
        limit: opciones.limit,
      },
      meta,
      periodos: limitados,
      atribucion: atribucion(TRIBUTOS_URL, res.consultado),
    };
  }

  async function inhabiles(opciones: OpcionesInhabiles): Promise<RespuestaInhabiles> {
    const year = opciones.year;
    const grep = opciones.grep ?? '';
    validarLimite(opciones.limit, 'limit');
    const res = await descargarHtml(
      INHABILES_URL,
      TTL_INHABILES,
      opciones.refresh,
      opciones.offline,
      HOST_SEDE,
      MENSAJES_INHABILES,
    );
    const calendario = parsearInhabiles(res.body);
    if (year !== 0 && !calendario.anios.includes(year)) {
      throw new SourceError(
        `El calendario de días inhábiles publicado no incluye el año ${year}: ${coberturaAnios(calendario.anios)}. No se puede decir si una fecha de ese año es hábil.`,
      );
    }
    const filtrados = calendario.dias.filter((dia) => {
      if (year !== 0 && Number(dia.fecha.slice(0, 4)) !== year) return false;
      return grep === '' || dia.nombre.toLowerCase().includes(grep.toLowerCase());
    });
    const total = filtrados.length;
    const limitados = opciones.limit > 0 ? filtrados.slice(0, opciones.limit) : filtrados;
    return {
      schema_version: 1,
      consulta: {
        year: year === 0 ? null : year,
        grep: grep === '' ? null : grep,
        limit: opciones.limit,
      },
      meta: crearMeta(
        res.consultado,
        res.fromCache,
        total,
        `años publicados: ${calendario.anios.join(', ')}`,
      ),
      dias: limitados,
      atribucion: atribucion(INHABILES_URL, res.consultado),
    };
  }

  return { presupuesto, tributos, inhabiles };
}
