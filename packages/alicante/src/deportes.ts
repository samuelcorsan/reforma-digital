// Cliente de deportes del Ayuntamiento de Alicante: port de internal/source/dep-web y de
// internal/app/sports_{facilities,calendar}.go de alicante-cli (https://github.com/aam9063/alicante-cli,
// MIT, v0.2.0, commit d94f25c). Solo lectura: la reserva es el paso de la persona y la fuente no
// publica estado de apertura en vivo.
import { SourceError, type Fetch } from '@reforma-digital/mcp/comun';
import { crearCache, SinCache, type Descarga } from './cache';
import { atribucion, crearMeta } from './meta';
import { pedirHtml, type MensajesPortal } from './portal';
import { validarLimite } from './validacion';
import {
  MENSAJE_CAMBIADO_DEPORTES,
  parsearActividades,
  parsearFicha,
  parsearGuia,
  parsearHorasNoticia,
  parsearTramitesCalendario,
  type EntradaHoras,
  type FichaCruda,
} from './deportes-parse';
import type {
  ClienteDeportes,
  EntradaCalendario,
  HorasInstalacion,
  Instalacion,
  OpcionesCalendario,
  OpcionesInstalaciones,
  RespuestaCalendario,
  RespuestaInstalaciones,
} from './deportes-tipos';

export const SOURCE_DEPORTES =
  'Fuente: Ayuntamiento de Alicante, deportes (www.alicante.es), reproducción libre para fines no lucrativos citando la fuente (aviso legal del portal y Ley 37/2007). Cítala al usar los datos.';

const GUIA_URL = 'https://www.alicante.es/es/equipamientos/deportes';
const FICHA_URL = 'https://www.alicante.es/es/equipamientos/';
const HORARIOS_URL =
  'https://www.alicante.es/es/noticias/horario-bano-libre-piscinas-municipales-4';
const ACTIVIDADES_URL =
  'https://www.alicante.es/es/contenidos/actividades-deportivas-municipales-cursos-y-actividades-fisicas';
const TRAMITES_URL = 'https://www.alicante.es/es/tramites/deportes';
const HOST_PORTAL = ['www.alicante.es'];
const TTL_DEPORTES = 24 * 60 * 60 * 1000;

const AUDIENCIAS = ['personas', 'menores', 'entidades'] as const;

const AVISO_OPEN_NOW =
  'La fuente no publica el estado de apertura en vivo de las instalaciones: open_now es null en todas y no se calcula. Lo que publica es el horario de cada ficha y, para las piscinas, la noticia de horarios con sus fechas de entrada en vigor (enlazada en cada instalación): https://www.alicante.es/es/noticias/horario-bano-libre-piscinas-municipales-4';
const AVISO_FILTROS_INSTALACIONES =
  'La fuente no ofrece filtrado en el origen: «kind» y «grep» se aplican sobre las fichas leídas de la guía.';
const AVISO_FUENTES_CALENDARIO = `Las ventanas de la temporada salen de la página de actividades deportivas municipales (${ACTIVIDADES_URL}) y los plazos de cada trámite del listado de la Concejalía (${TRAMITES_URL}). Cada entrada lleva su página.`;
const AVISO_FILTROS_CALENDARIO =
  'La fuente no ofrece filtrado en el origen: «season» y «for» se aplican sobre las entradas leídas.';

type MensajesDeportes = MensajesPortal & { sinCache: string };

const MENSAJES_DEPORTES: MensajesDeportes = {
  bloqueado: 'El portal bloqueó la consulta de las páginas de deportes.',
  fuera:
    'La página de deportes lleva a un servidor ajeno al portal: la consulta se ha detenido antes de salir.',
  demasiadas: 'El portal pide esperar: las páginas de deportes recibieron demasiadas peticiones.',
  sinRespuesta: 'El portal no responde bien ahora mismo.',
  sinConexion: 'No hay conexión con el portal del Ayuntamiento ahora mismo.',
  sinCache: 'El modo sin red no tiene páginas de deportes en caché.',
  cambiado: MENSAJE_CAMBIADO_DEPORTES,
};

const PALABRAS_COMUNES = new Set([
  'piscina',
  'piscinas',
  'municipal',
  'municipales',
  'complejo',
  'de',
  'del',
  'la',
  'el',
  'los',
  'las',
]);

function nuloSiVacio(valor: string): string | null {
  return valor === '' ? null : valor;
}

function normalizarNombre(valor: string): string {
  const plegado = valor
    .toLowerCase()
    .replace(/[áàä]/g, 'a')
    .replace(/[éèë]/g, 'e')
    .replace(/[íìï]/g, 'i')
    .replace(/[óòö]/g, 'o')
    .replace(/[úùü]/g, 'u')
    .replace(/[-_"“”«»',.:;()›]/g, ' ');
  return plegado
    .split(/\s+/)
    .filter((trozo) => trozo !== '')
    .join(' ');
}

function tokensDistintivos(nombre: string): string[] {
  return normalizarNombre(nombre)
    .split(' ')
    .filter((palabra) => palabra !== '' && !PALABRAS_COMUNES.has(palabra));
}

function instalacionDeFicha(ficha: FichaCruda, url: string): Instalacion {
  return {
    id: ficha.slug,
    url,
    nombre: ficha.titulo,
    tipo: nuloSiVacio(ficha.tipo),
    ruta_tipo: nuloSiVacio(ficha.rutaTipo),
    tipo_via: nuloSiVacio(ficha.tipoVia),
    calle: nuloSiVacio(ficha.calle),
    numero: nuloSiVacio(ficha.numero),
    codigo_postal: nuloSiVacio(ficha.codigoPostal),
    direccion: nuloSiVacio(ficha.direccion),
    url_guia: nuloSiVacio(ficha.urlGuia),
    latitud: ficha.latitud,
    longitud: ficha.longitud,
    horario: ficha.horario,
    url_horario: nuloSiVacio(ficha.urlHorario),
    horas: [],
    reservable_en_linea: ficha.reservableEnLinea,
    texto_reserva: nuloSiVacio(ficha.textoReserva),
    abierto_ahora: null,
  };
}

function entradaDeHoras(entrada: EntradaHoras): HorasInstalacion {
  return {
    instalacion: entrada.instalacion,
    espacio: nuloSiVacio(entrada.espacio),
    dias: nuloSiVacio(entrada.dias),
    franjas: entrada.franjas,
    estado: nuloSiVacio(entrada.estado),
    literal: entrada.literal,
    entrada_en_vigor: nuloSiVacio(entrada.entradaEnVigor),
  };
}

// La cabecera de la noticia y el nombre de la ficha se parecen: el título de la noticia va en
// mayúsculas y el de la ficha en minúsculas, y dos instalaciones comparten palabras («Monte
// Tossal», «Vía Parque»). La entrada se asigna solo a la instalación con más palabras distintivas
// en común, si el mejor es único y suma al menos dos; y una piscina solo casa con una ficha de
// tipo piscina. Un empate no asigna nada en vez de dar un horario equivocado.
function asignarHoras(instalaciones: Instalacion[], entradas: EntradaHoras[]): void {
  const tokens = instalaciones.map((instalacion) => tokensDistintivos(instalacion.nombre));
  const vistas = new Set<string>();
  for (const entrada of entradas) {
    if (vistas.has(entrada.instalacion)) continue;
    vistas.add(entrada.instalacion);
    const cabecera = tokensDistintivos(entrada.instalacion);
    if (cabecera.length === 0) continue;
    const nombraPiscina = normalizarNombre(entrada.instalacion).includes('piscina');
    let mejor = -1;
    let mejorPuntos = 0;
    let empates = 0;
    for (let i = 0; i < instalaciones.length; i++) {
      const instalacion = instalaciones[i];
      if (instalacion === undefined) continue;
      const tipo = instalacion.tipo;
      if (nombraPiscina && (tipo === null || !normalizarNombre(tipo).includes('piscina'))) {
        continue;
      }
      const suyos = tokens[i] ?? [];
      let puntos = 0;
      for (const palabra of cabecera) {
        if (suyos.includes(palabra)) puntos++;
      }
      if (puntos === 0) continue;
      if (puntos > mejorPuntos) {
        mejor = i;
        mejorPuntos = puntos;
        empates = 1;
      } else if (puntos === mejorPuntos) {
        empates++;
      }
    }
    if (mejor < 0 || mejorPuntos < 2 || empates !== 1) continue;
    const destino = instalaciones[mejor];
    if (destino === undefined) continue;
    destino.horas = entradas
      .filter((otra) => otra.instalacion === entrada.instalacion)
      .map(entradaDeHoras);
  }
}

function coincideInstalacion(instalacion: Instalacion, kind: string, grep: string): boolean {
  if (kind !== '') {
    const buscado = normalizarNombre(kind);
    const tipo = instalacion.tipo;
    const ruta = instalacion.ruta_tipo;
    if (
      (tipo === null || normalizarNombre(tipo) !== buscado) &&
      (ruta === null || !normalizarNombre(ruta).includes(buscado))
    ) {
      return false;
    }
  }
  if (grep !== '') {
    const aguja = grep.toLowerCase();
    const direccion = instalacion.direccion ?? '';
    const heno =
      `${instalacion.nombre} ${direccion} ${instalacion.horario.join(' ')}`.toLowerCase();
    if (!heno.includes(aguja)) return false;
  }
  return true;
}

// La fecha que una ventana no escribe se toma del año que la página nombra en la temporada;
// un mes o un día que no existen no son fecha y quedan fuera.
function slugCalendario(titulo: string): string {
  let salida = '';
  let ultimoGuion = true;
  for (const original of titulo.trim().toLowerCase()) {
    let caracter = original;
    if (caracter === 'á' || caracter === 'à' || caracter === 'ä') caracter = 'a';
    else if (caracter === 'é' || caracter === 'è' || caracter === 'ë') caracter = 'e';
    else if (caracter === 'í' || caracter === 'ì' || caracter === 'ï') caracter = 'i';
    else if (caracter === 'ó' || caracter === 'ò' || caracter === 'ö') caracter = 'o';
    else if (caracter === 'ú' || caracter === 'ù' || caracter === 'ü') caracter = 'u';
    else if (caracter === 'ñ') caracter = 'n';
    if (/[a-z0-9]/.test(caracter)) {
      salida += caracter;
      ultimoGuion = false;
    } else if (!ultimoGuion) {
      salida += '-';
      ultimoGuion = true;
    }
  }
  return salida.replace(/^-+|-+$/g, '');
}

function coincideCalendario(entrada: EntradaCalendario, season: string, para: string): boolean {
  if (para !== '' && entrada.para.length > 0 && !entrada.para.includes(para)) return false;
  if (season !== '') {
    if (entrada.temporada !== null && entrada.temporada === season) return true;
    const partes = season.split('-');
    if (partes.length !== 2) return false;
    for (const dia of [entrada.desde, entrada.hasta]) {
      if (dia === null || dia.length < 4) continue;
      const anio = dia.slice(0, 4);
      if (anio === partes[0] || anio === partes[1]) return true;
    }
    return false;
  }
  return true;
}

function claveOrden(entrada: EntradaCalendario): string {
  if (entrada.desde !== null) return `0${entrada.desde}`;
  if (entrada.hasta !== null) return `0${entrada.hasta}`;
  return '1';
}

export function crearClienteDeportes(fetchImpl: Fetch): ClienteDeportes {
  const cache = crearCache();

  async function descargar(
    url: string,
    opciones: { refresh: boolean; offline: boolean },
  ): Promise<Descarga> {
    try {
      return await cache(
        url,
        TTL_DEPORTES,
        opciones.refresh,
        () => pedirHtml(fetchImpl, url, HOST_PORTAL, MENSAJES_DEPORTES),
        opciones.offline,
      );
    } catch (error) {
      if (error instanceof SinCache) throw new SourceError(MENSAJES_DEPORTES.sinCache);
      throw error;
    }
  }

  async function instalaciones(opciones: OpcionesInstalaciones): Promise<RespuestaInstalaciones> {
    const kind = opciones.kind ?? '';
    const grep = opciones.grep ?? '';
    const limite = opciones.limit;
    validarLimite(limite, 'limit');
    const guiaRes = await descargar(GUIA_URL, opciones);
    const filas = parsearGuia(guiaRes.body);
    const cargadas: Instalacion[] = [];
    let enlazaNoticia = false;
    for (const fila of filas) {
      const url = `${FICHA_URL}${fila.slug}`;
      const fichaRes = await descargar(url, opciones);
      const ficha = parsearFicha(fichaRes.body, fila.slug);
      if (ficha.urlHorario !== '') enlazaNoticia = true;
      cargadas.push(instalacionDeFicha(ficha, url));
    }
    if (enlazaNoticia) {
      const noticiaRes = await descargar(HORARIOS_URL, opciones);
      const noticia = parsearHorasNoticia(noticiaRes.body);
      asignarHoras(cargadas, noticia.entradas);
    }
    const filtradas = cargadas.filter((instalacion) =>
      coincideInstalacion(instalacion, kind, grep),
    );
    const total = filtradas.length;
    const limitadas = limite > 0 ? filtradas.slice(0, limite) : filtradas;
    const avisos: string[] = [];
    if (opciones.open_now) avisos.push(AVISO_OPEN_NOW);
    if (kind !== '' || grep !== '') avisos.push(AVISO_FILTROS_INSTALACIONES);
    const aviso = avisos.length === 0 ? undefined : avisos.join(' ');
    return {
      schema_version: 1,
      consulta: {
        kind: kind === '' ? null : kind,
        open_now: opciones.open_now,
        grep: grep === '' ? null : grep,
        limit: limite,
      },
      meta: crearMeta(guiaRes.consultado, guiaRes.fromCache, total, aviso),
      instalaciones: limitadas,
      atribucion: atribucion(GUIA_URL, guiaRes.consultado),
    };
  }

  async function calendario(opciones: OpcionesCalendario): Promise<RespuestaCalendario> {
    const season = opciones.season ?? '';
    const para = opciones.for ?? '';
    if (para !== '' && !AUDIENCIAS.some((audiencia) => audiencia === para)) {
      throw new SourceError(`El argumento «for» debe ser uno de: ${AUDIENCIAS.join(', ')}.`);
    }
    if (season !== '' && !/^[0-9]{4}-[0-9]{4}$/.test(season)) {
      throw new SourceError('El argumento «season» debe tener la forma AAAA-AAAA, como 2026-2027.');
    }
    const actividadesRes = await descargar(ACTIVIDADES_URL, opciones);
    const actividades = parsearActividades(actividadesRes.body);
    const tramitesRes = await descargar(TRAMITES_URL, opciones);
    const tramites = parsearTramitesCalendario(tramitesRes.body);
    const entradas: EntradaCalendario[] = [];
    for (const ventana of actividades.ventanas) {
      entradas.push({
        id: `ventana-${ventana.tipo}-${slugCalendario(ventana.titulo)}`,
        tipo: ventana.tipo,
        titulo: ventana.titulo,
        para: ventana.para,
        temporada: nuloSiVacio(ventana.temporada),
        desde: nuloSiVacio(ventana.desde),
        hasta: nuloSiVacio(ventana.hasta),
        texto: ventana.texto,
        url: ACTIVIDADES_URL,
      });
    }
    for (const fila of tramites) {
      entradas.push({
        id: `tramite-${slugCalendario(fila.titulo)}`,
        tipo: 'tramite',
        titulo: fila.titulo,
        para: fila.para,
        temporada: null,
        desde: nuloSiVacio(fila.desde),
        hasta: nuloSiVacio(fila.hasta),
        texto: fila.plazo,
        url: fila.url,
      });
    }
    const filtradas = entradas.filter((entrada) => coincideCalendario(entrada, season, para));
    const ordenadas = [...filtradas].sort((a, b) => {
      const ka = claveOrden(a);
      const kb = claveOrden(b);
      if (ka !== kb) return ka < kb ? -1 : 1;
      if (a.titulo === b.titulo) return 0;
      return a.titulo < b.titulo ? -1 : 1;
    });
    const consultado = Math.min(actividadesRes.consultado, tramitesRes.consultado);
    const desdeCache = actividadesRes.fromCache && tramitesRes.fromCache;
    const avisos = [AVISO_FUENTES_CALENDARIO];
    if (season !== '' || para !== '') avisos.push(AVISO_FILTROS_CALENDARIO);
    return {
      schema_version: 1,
      consulta: {
        season: season === '' ? null : season,
        for: para === '' ? null : para,
      },
      meta: crearMeta(consultado, desdeCache, ordenadas.length, avisos.join(' ')),
      entradas: ordenadas,
      atribucion: atribucion(ACTIVIDADES_URL, consultado),
    };
  }

  return { instalaciones, calendario };
}
