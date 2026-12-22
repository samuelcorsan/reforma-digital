// Cliente de normativa y normativa urbanística del Ayuntamiento de Alicante:
// port de internal/source/normativa y internal/app/{regs,urban}.go de
// alicante-cli (https://github.com/aam9063/alicante-cli, MIT, v0.2.0, commit
// d94f25c). Solo lectura: el índice local de `regs sync` queda fuera del
// servidor, igual que regs_search y reg_show.
import { SourceError, type Fetch } from '@reforma-digital/mcp/comun';
import { crearCache, SinCache, type Descarga } from './cache';
import type { Atribucion, Meta } from './cita-tipos';
import {
  MENSAJE_CAMBIADO_DRAFTS,
  MENSAJE_CAMBIADO_NORMATIVA,
  MENSAJE_CAMBIADO_URBANISMO,
  parsearIniciativas,
  parsearListado,
  parsearUrbanismo,
  type EntradaDraft,
  type EntradaListado,
  type EntradaUrbanismo,
} from './normativa-parse';
import type {
  ClienteNormativa,
  FaseProyecto,
  Norma,
  OpcionesRegsDrafts,
  OpcionesRegsList,
  OpcionesUrban,
  Proyecto,
  RespuestaNormas,
  RespuestaProyectos,
  RespuestaUrbanismo,
  TipoNorma,
} from './normativa-tipos';

export const SOURCE_NORMATIVA =
  'Fuente: Ayuntamiento de Alicante, normativa municipal (www.alicante.es), reproducción libre para fines no lucrativos citando la fuente (aviso legal del portal y Ley 37/2007). Cítala al usar los datos.';

export const SOURCE_PROYECTOS =
  'Fuente: Ayuntamiento de Alicante, iniciativas normativas (w3.alicante.es), reproducción libre para fines no lucrativos citando la fuente (aviso legal del portal y Ley 37/2007). Cítala al usar los datos.';

const LISTADO_URL = 'https://www.alicante.es/es/normativa';
const URBANISMO_URL = 'https://www.alicante.es/es/contenidos/normativa-urbanistica-municipal';
const DRAFTS_URL = 'https://w3.alicante.es/ayuntamiento/iniciativas-normativas/';
const HOST_PORTAL = ['www.alicante.es'];
const HOST_PROYECTOS = ['w3.alicante.es'];

const LICENCIA =
  'Reproducción libre para fines no lucrativos citando la fuente (aviso legal del portal y Ley 37/2007)';
const TTL_LISTADO = 24 * 60 * 60 * 1000;
const TTL_URBANISMO = 24 * 60 * 60 * 1000;
const TTL_DRAFTS = 60 * 60 * 1000;

const AVISO_NORMATIVA =
  'La referencia de publicación (BOP) todavía no se verifica desde el listado: la versión oficial de cada norma es la publicada en el boletín.';
const AVISO_ANIO =
  'El listado del portal no lleva la fecha de publicación de las normas, así que year todavía no puede filtrar: la referencia del BOP llega con el PDF.';
const AVISO_DRAFTS =
  'La fecha que acompaña a la exposición pública es la del anuncio en el BOP, no el fin del periodo de alegaciones, que el listado no publica; las fechas se reproducen tal cual, sin corregir las incoherencias de la fuente, y la versión oficial de cada norma es la publicada en el boletín.';
const AVISO_URBANISMO =
  'La referencia de publicación (BOP) no sale del listado ni de la ficha urbanística: la versión oficial de cada norma es la publicada en el boletín.';

const MENSAJE_CAMBIADO_TIPO =
  'La web del Ayuntamiento ha cambiado: el listado de normativa trae un tipo de norma que esta versión no conoce.';
const MENSAJE_CAMBIADO_SECCION =
  'La web del Ayuntamiento ha cambiado: el listado de normativa urbanística trae una sección que esta versión no conoce.';

const AREAS = [
  'asociacionismo-y-participacion',
  'comercio-consumo-sanidad',
  'cultura-y-ocio',
  'deportes',
  'educacion',
  'el-ayuntamiento',
  'empleo-y-empresa',
  'espacios-urbanos',
  'fiestas-de-la-ciudad',
  'gente-joven',
  'hacienda',
  'la-ciudad',
  'limpieza-y-gestion-de-residuos',
  'medio-ambiente',
  'nuevas-tecnologias',
  'seguridad-ciudadana',
  'servicios-sociales',
  'trafico-y-transportes',
  'turismo',
  'urbanismo-y-vivienda',
] as const;

const TIPOS: readonly TipoNorma[] = [
  'ordenanza_fiscal',
  'ordenanza',
  'reglamento',
  'estatutos',
  'instruccion',
  'criterio_urbanistico',
  'decreto',
  'otra',
];

const TIPOS_URBANISMO: readonly TipoNorma[] = ['ordenanza', 'instruccion', 'criterio_urbanistico'];

const AREAS_SET = new Set<string>(AREAS);
const TIPOS_SET = new Set<string>(TIPOS);
const TIPOS_URBANISMO_SET = new Set<string>(TIPOS_URBANISMO);

const TABLA_TIPOS = new Map<string, { kind: TipoNorma; subkind: string }>([
  ['Ordenanzas fiscales\u0000Impuestos', { kind: 'ordenanza_fiscal', subkind: 'impuesto' }],
  ['Ordenanzas fiscales\u0000Tasas', { kind: 'ordenanza_fiscal', subkind: 'tasa' }],
  [
    'Ordenanzas fiscales\u0000Precios públicos',
    { kind: 'ordenanza_fiscal', subkind: 'precio_publico' },
  ],
  [
    'Ordenanzas fiscales\u0000Contribuciones especiales',
    { kind: 'ordenanza_fiscal', subkind: 'contribucion_especial' },
  ],
  ['Ordenanzas reguladoras\u0000', { kind: 'ordenanza', subkind: '' }],
  ['Reglamentos\u0000', { kind: 'reglamento', subkind: '' }],
  ['Estatutos\u0000', { kind: 'estatutos', subkind: '' }],
  ['Decretos y acuerdos\u0000', { kind: 'decreto', subkind: '' }],
  ['Instrucciones\u0000', { kind: 'instruccion', subkind: '' }],
  ['Otra normativa\u0000', { kind: 'otra', subkind: '' }],
]);

const TABLA_FASES = new Map<string, { stage: FaseProyecto; rank: number }>([
  ['aprobacion_inicial', { stage: 'aprobacion_inicial', rank: 1 }],
  ['exposicion_publica', { stage: 'exposicion_publica', rank: 2 }],
  ['aprobacion_definitiva', { stage: 'aprobacion_definitiva', rank: 3 }],
  ['publicacion_bop', { stage: 'aprobacion_definitiva', rank: 4 }],
]);

const TABLA_SECCIONES = new Map<string, TipoNorma>([
  ['Ordenanzas', 'ordenanza'],
  ['Instrucciones', 'instruccion'],
  ['Criterios interpretativos', 'criterio_urbanistico'],
]);

type MensajesPortal = {
  bloqueado: string;
  fuera: string;
  demasiadas: string;
  sinRespuesta: string;
  sinConexion: string;
  sinCache: string;
  cambiado: string;
};

const MENSAJES_NORMATIVA: MensajesPortal = {
  bloqueado: 'El portal bloqueó la consulta del listado de normativa.',
  fuera:
    'El listado de normativa lleva a un servidor ajeno al portal: la consulta se ha detenido antes de salir.',
  demasiadas: 'El portal pide esperar: el listado de normativa recibió demasiadas peticiones.',
  sinRespuesta: 'El portal no responde bien ahora mismo.',
  sinConexion: 'No hay conexión con el portal del Ayuntamiento ahora mismo.',
  sinCache: 'El modo sin red no tiene datos del listado de normativa en caché.',
  cambiado: MENSAJE_CAMBIADO_NORMATIVA,
};

const MENSAJES_URBANISMO: MensajesPortal = {
  ...MENSAJES_NORMATIVA,
  cambiado: MENSAJE_CAMBIADO_URBANISMO,
};

const MENSAJES_DRAFTS: MensajesPortal = {
  bloqueado: 'El portal bloqueó la consulta de los proyectos de reglamentos.',
  fuera:
    'El listado de iniciativas lleva a un servidor ajeno al portal: la consulta se ha detenido antes de salir.',
  demasiadas: 'El portal pide esperar: el listado de iniciativas recibió demasiadas peticiones.',
  sinRespuesta: 'El portal no responde bien ahora mismo.',
  sinConexion: 'No hay conexión con el portal del Ayuntamiento ahora mismo.',
  sinCache: 'El modo sin red no tiene datos del listado de iniciativas en caché.',
  cambiado: MENSAJE_CAMBIADO_DRAFTS,
};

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

function esHostPermitido(url: string, hosts: string[]): boolean {
  if (!URL.canParse(url)) return false;
  const host = new URL(url).hostname.toLowerCase();
  return hosts.some((permitido) => host === permitido);
}

async function pedirHtml(
  fetchImpl: Fetch,
  url: string,
  hosts: string[],
  mensajes: MensajesPortal,
): Promise<string> {
  let actual = url;
  for (let saltos = 0; saltos <= 5; saltos++) {
    let response: Response;
    try {
      response = await fetchImpl(actual, {
        headers: { Accept: 'text/html' },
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
    if (response.status === 403) throw new SourceError(mensajes.bloqueado);
    if (response.status === 429) throw new SourceError(mensajes.demasiadas);
    if (response.status >= 500) throw new SourceError(mensajes.sinRespuesta);
    if (!response.ok) throw new SourceError(mensajes.cambiado);
    let body: string;
    try {
      body = await response.text();
    } catch {
      throw new SourceError(mensajes.sinConexion);
    }
    if (esPaginaAntiBot(response, body)) throw new SourceError(mensajes.bloqueado);
    return body;
  }
  throw new SourceError(mensajes.cambiado);
}

function iso(ms: number): string {
  return new Date(ms).toISOString();
}

function edadSegundos(consultado: number, ahora: number): number {
  const edad = Math.floor((ahora - consultado) / 1000);
  return edad < 0 ? 0 : edad;
}

function crearMeta(consultadoMs: number, desdeCache: boolean, total: number, aviso: string): Meta {
  return {
    consultado: iso(consultadoMs),
    edad_segundos: edadSegundos(consultadoMs, Date.now()),
    desde_cache: desdeCache,
    total,
    aviso,
  };
}

function atribucion(url: string, consultadoMs: number): Atribucion {
  return {
    fuente: 'Ayuntamiento de Alicante',
    licencia: LICENCIA,
    url,
    consultado: iso(consultadoMs),
  };
}

function validarArea(area: string): void {
  if (area !== '' && !AREAS_SET.has(area)) {
    throw new SourceError(
      `El filtro «area» ${JSON.stringify(area)} no es una de las áreas del listado de normativa: las áreas documentadas son ${AREAS.join(', ')}.`,
    );
  }
}

function validarTipoListado(kind: string): void {
  if (kind !== '' && !TIPOS_SET.has(kind)) {
    throw new SourceError(
      `El filtro «kind» ${JSON.stringify(kind)} no es un tipo de la norma: los tipos válidos son ordenanza_fiscal, ordenanza, reglamento, estatutos, instruccion, criterio_urbanistico, decreto y otra.`,
    );
  }
}

function validarTipoUrbanismo(kind: string): void {
  if (kind !== '' && !TIPOS_URBANISMO_SET.has(kind)) {
    throw new SourceError(
      `El filtro «kind» ${JSON.stringify(kind)} no es un tipo que el listado urbanístico conteste: los tipos válidos son ordenanza, instruccion y criterio_urbanistico.`,
    );
  }
}

function validarAnio(year: number): void {
  if (year < 0) {
    throw new SourceError(
      'El argumento «year» no admite números negativos: usa un año (por ejemplo 2025) o no filtres por año.',
    );
  }
}

function validarLimite(limit: number): void {
  if (limit < 0) {
    throw new SourceError(
      'El argumento «limit» no admite números negativos: usa un número de resultados positivo, o cero para no limitar.',
    );
  }
}

function normaDeListado(entry: EntradaListado, area: string): Norma {
  const row = TABLA_TIPOS.get(`${entry.type}\u0000${entry.subtype}`);
  if (row === undefined) throw new SourceError(MENSAJE_CAMBIADO_TIPO);
  return {
    id: entry.id,
    url: null,
    titulo: entry.title,
    tipo: row.kind,
    subtipo: row.subkind === '' ? null : row.subkind,
    area: area === '' ? null : area,
    aprobado_por: null,
    aprobado_en: null,
    boletin: null,
    en_vigor_desde: null,
    pdf_url: null,
    sha256: null,
    articulos: null,
    publicacion_sin_verificar: true,
  };
}

function normaEnAnio(norma: Norma, year: number): boolean {
  if (norma.aprobado_en !== null && Number(norma.aprobado_en.slice(0, 4)) === year) return true;
  return norma.en_vigor_desde !== null && Number(norma.en_vigor_desde.slice(0, 4)) === year;
}

function coincideTexto(titulo: string, grep: string): boolean {
  return grep === '' || titulo.toLowerCase().includes(grep.toLowerCase());
}

function normaDeUrbanismo(entry: EntradaUrbanismo): Norma {
  const kind = TABLA_SECCIONES.get(entry.section);
  if (kind === undefined) throw new SourceError(MENSAJE_CAMBIADO_SECCION);
  return {
    id: `urban-${entry.slug}`,
    url: entry.url,
    titulo: entry.title,
    tipo: kind,
    subtipo: null,
    area: null,
    aprobado_por: null,
    aprobado_en: null,
    boletin: null,
    en_vigor_desde: null,
    pdf_url: null,
    sha256: null,
    articulos: null,
    publicacion_sin_verificar: true,
  };
}

function draftsId(title: string): string {
  let salida = '';
  let dash = false;
  for (const original of title.toLowerCase()) {
    let caracter = original;
    if (caracter === 'á') caracter = 'a';
    else if (caracter === 'é') caracter = 'e';
    else if (caracter === 'í') caracter = 'i';
    else if (caracter === 'ó') caracter = 'o';
    else if (caracter === 'ú') caracter = 'u';
    else if (caracter === 'ñ') caracter = 'n';
    else if (caracter === 'ü') caracter = 'u';
    if (/[\p{L}\p{Nd}]/u.test(caracter)) {
      salida += caracter;
      dash = true;
    } else if (dash) {
      salida += '-';
      dash = false;
    }
  }
  return salida.replace(/^-+|-+$/g, '');
}

function proyectoDeEntrada(entry: EntradaDraft): Proyecto {
  const mapeadas = entry.phases.map((phase) => {
    const row = TABLA_FASES.get(phase.class);
    if (row === undefined) throw new SourceError(MENSAJE_CAMBIADO_DRAFTS);
    return { row, phase };
  });
  const primera = mapeadas[0];
  if (primera === undefined) throw new SourceError(MENSAJE_CAMBIADO_DRAFTS);
  let actual = primera;
  for (const mapeada of mapeadas.slice(1)) {
    if (mapeada.row.rank >= actual.row.rank) actual = mapeada;
  }
  const exposicion = mapeadas.find((m) => m.phase.class === 'exposicion_publica');
  const plazo = exposicion === undefined ? null : exposicion.phase.date;
  let url = '';
  for (let i = mapeadas.length - 1; i >= 0; i--) {
    const mapeada = mapeadas[i];
    if (mapeada === undefined) continue;
    if (mapeada.row.rank > actual.row.rank || mapeada.phase.linkUrl === '') continue;
    url = mapeada.phase.linkUrl;
    break;
  }
  if (url === '') throw new SourceError(MENSAJE_CAMBIADO_DRAFTS);
  const inicial = mapeadas.find((m) => m.phase.class === 'aprobacion_inicial');
  const fechaInicial = inicial === undefined ? null : inicial.phase.date;
  let id = `proyecto-${draftsId(entry.title)}`;
  if (fechaInicial !== null) id += `-${fechaInicial}`;
  return {
    id,
    titulo: entry.title,
    fase: actual.row.stage,
    plazo,
    url,
  };
}

export function crearClienteNormativa(fetchImpl: Fetch): ClienteNormativa {
  const cache = crearCache();

  async function descargar(
    url: string,
    ttl: number,
    refrescar: boolean,
    offline: boolean,
    hosts: string[],
    mensajes: MensajesPortal,
  ): Promise<Descarga> {
    try {
      return await cache(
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

  async function regsList(opciones: OpcionesRegsList): Promise<RespuestaNormas> {
    const area = opciones.area ?? '';
    const kind = opciones.kind ?? '';
    const grep = opciones.grep ?? '';
    validarArea(area);
    validarTipoListado(kind);
    validarAnio(opciones.year);
    validarLimite(opciones.limit);
    const url = area === '' ? LISTADO_URL : `${LISTADO_URL}/${area}`;
    const res = await descargar(
      url,
      TTL_LISTADO,
      opciones.refresh,
      opciones.offline,
      HOST_PORTAL,
      MENSAJES_NORMATIVA,
    );
    const normas = parsearListado(res.body).map((entry) => normaDeListado(entry, area));
    const filtradas = normas.filter((norma) => {
      if (kind !== '' && norma.tipo !== kind) return false;
      if (opciones.year !== 0 && !normaEnAnio(norma, opciones.year)) return false;
      if (!coincideTexto(norma.titulo, grep)) return false;
      return true;
    });
    const total = filtradas.length;
    const limitadas = opciones.limit > 0 ? filtradas.slice(0, opciones.limit) : filtradas;
    const aviso = opciones.year === 0 ? AVISO_NORMATIVA : `${AVISO_NORMATIVA} ${AVISO_ANIO}`;
    return {
      schema_version: 1,
      consulta: {
        area: area === '' ? null : area,
        kind: kind === '' ? null : kind,
        year: opciones.year === 0 ? null : opciones.year,
        grep: grep === '' ? null : grep,
        limit: opciones.limit,
      },
      meta: crearMeta(res.consultado, res.fromCache, total, aviso),
      normas: limitadas,
      atribucion: atribucion(url, res.consultado),
    };
  }

  async function regsDrafts(opciones: OpcionesRegsDrafts): Promise<RespuestaProyectos> {
    const res = await descargar(
      DRAFTS_URL,
      TTL_DRAFTS,
      opciones.refresh,
      opciones.offline,
      HOST_PROYECTOS,
      MENSAJES_DRAFTS,
    );
    const entries = parsearIniciativas(res.body);
    const proyectos: Proyecto[] = [];
    const vistos = new Set<string>();
    let saltadas = 0;
    for (const entry of entries) {
      if (entry.phases.length === 0) {
        saltadas++;
        continue;
      }
      const proyecto = proyectoDeEntrada(entry);
      if (vistos.has(proyecto.id)) throw new SourceError(MENSAJE_CAMBIADO_DRAFTS);
      vistos.add(proyecto.id);
      proyectos.push(proyecto);
    }
    const aviso =
      saltadas > 0
        ? `${AVISO_DRAFTS} ${saltadas} iniciativas del listado no publican ninguna fase todavía, así que no se muestran.`
        : AVISO_DRAFTS;
    return {
      schema_version: 1,
      consulta: { refresh: opciones.refresh, offline: opciones.offline },
      meta: crearMeta(res.consultado, res.fromCache, proyectos.length, aviso),
      proyectos,
      atribucion: atribucion(DRAFTS_URL, res.consultado),
    };
  }

  async function urbanRegsSearch(opciones: OpcionesUrban): Promise<RespuestaUrbanismo> {
    const kind = opciones.kind ?? '';
    const grep = opciones.grep ?? '';
    validarTipoUrbanismo(kind);
    validarLimite(opciones.limit);
    const res = await descargar(
      URBANISMO_URL,
      TTL_URBANISMO,
      opciones.refresh,
      false,
      HOST_PORTAL,
      MENSAJES_URBANISMO,
    );
    const normas = parsearUrbanismo(res.body).map(normaDeUrbanismo);
    const filtradas = normas.filter((norma) => {
      if (kind !== '' && norma.tipo !== kind) return false;
      if (!coincideTexto(norma.titulo, grep)) return false;
      return true;
    });
    const total = filtradas.length;
    const limitadas = opciones.limit > 0 ? filtradas.slice(0, opciones.limit) : filtradas;
    return {
      schema_version: 1,
      consulta: {
        kind: kind === '' ? null : kind,
        grep: grep === '' ? null : grep,
        limit: opciones.limit,
      },
      meta: crearMeta(res.consultado, res.fromCache, total, AVISO_URBANISMO),
      normas: limitadas,
      atribucion: atribucion(URBANISMO_URL, res.consultado),
    };
  }

  return { regsList, regsDrafts, urbanRegsSearch };
}
