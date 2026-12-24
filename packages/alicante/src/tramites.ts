// Catálogo de trámites, fichas y carpeta ciudadana del Ayuntamiento de Alicante: port de
// internal/source/tramites/{client,parse}.go, internal/source/sede/{client,carpeta}.go,
// internal/app/{procedures,access}.go y internal/mcp/tools_tramites.go de alicante-cli
// (https://github.com/aam9063/alicante-cli, MIT, v0.2.0, commit d94f25c). Solo lectura: el
// tramitador y la identificación los abre la persona, nunca este servidor.
import { SourceError, type Fetch } from '@reforma-digital/mcp/comun';
import { crearCache, type Descarga } from './cache';
import type { Atribucion, Meta } from './cita-tipos';
import { desescaparHTML } from './html';
import type {
  AuthTramite,
  ClienteTramites,
  DocumentoRef,
  EnlaceCarpeta,
  Handoff,
  OpcionesBusqueda,
  OpcionesEnlaceCarpeta,
  OpcionesVerTramite,
  RespuestaEnlaceCarpeta,
  RespuestaTramite,
  RespuestaTramites,
  Tramite,
} from './tramites-tipos';

const CATALOGO_URL = 'https://sedeelectronica.alicante.es/servicios.php';
const PORTAL_URL = 'https://www.alicante.es';
const CARPETA_URL = 'https://sedeelectronica.alicante.es/carpeta-ciudadana/';

export const SOURCE_TRAMITES =
  'Fuente: Ayuntamiento de Alicante, Sede Electrónica (sedeelectronica.alicante.es), catálogo y fichas de trámites, reproducción libre para fines no lucrativos citando la fuente (aviso legal del portal y Ley 37/2007). Cítala al usar los datos.';

export const SOURCE_CARPETA =
  'Fuente: Ayuntamiento de Alicante, Sede Electrónica (sedeelectronica.alicante.es), carpeta ciudadana, reproducción libre para fines no lucrativos citando la fuente (aviso legal del portal y Ley 37/2007). Cítala al usar los datos.';

const LICENCIA =
  'Reproducción libre para fines no lucrativos citando la fuente (aviso legal del portal y Ley 37/2007)';
const TTL_TRAMITES = 24 * 60 * 60 * 1000;
const TTL_CARPETA = 7 * 24 * 60 * 60 * 1000;
const HOSTS_TRAMITES = ['www.alicante.es', 'sedeelectronica.alicante.es'];
const HOSTS_CARPETA = ['sedeelectronica.alicante.es'];
const HOST_TRAMITADOR = 'bpm.alicante.es';
const HANDOFF_INSTRUCCIONES =
  'Abre este enlace e identifícate tú. Este programa no puede hacerlo por ti.';
const AVISO_CARPETA =
  'La identificación en la carpeta ciudadana es de la persona: este programa nunca la sigue (P-10).';

const CONTENIDOS_CARPETA = [
  'Tributos municipales',
  'Datos de empadronamiento',
  'Multas de tráfico',
  'Expedientes municipales y registro municipal de entrada y salida',
];

const MENSAJE_CAMBIADO_TRAMITES =
  'La web del Ayuntamiento ha cambiado: el catálogo y las fichas de trámites ya no responden como antes.';
const MENSAJE_CAMBIADO_CARPETA =
  'La web del Ayuntamiento ha cambiado: la carpeta ciudadana ya no responde como antes.';

type MensajesFuente = {
  bloqueado: string;
  demasiadas: string;
  sinRespuesta: string;
  sinConexion: string;
  fuera: string;
  cambiado: string;
};

const MENSAJES_TRAMITES: MensajesFuente = {
  bloqueado: 'La Sede Electrónica bloqueó la consulta de los trámites.',
  demasiadas:
    'La Sede Electrónica pide esperar: el catálogo de trámites recibió demasiadas peticiones.',
  sinRespuesta: 'La Sede Electrónica no responde bien ahora mismo.',
  sinConexion: 'No hay conexión con la Sede Electrónica ahora mismo.',
  fuera:
    'La consulta se detuvo: la Sede redirigió a un destino que este programa no lee, porque identificar y firmar lo haces tú.',
  cambiado: MENSAJE_CAMBIADO_TRAMITES,
};

const MENSAJES_CARPETA: MensajesFuente = {
  bloqueado: 'La Sede Electrónica bloqueó la consulta de la carpeta ciudadana.',
  demasiadas:
    'La Sede Electrónica pide esperar: la carpeta ciudadana recibió demasiadas peticiones.',
  sinRespuesta: 'La Sede Electrónica no responde bien ahora mismo.',
  sinConexion: 'No hay conexión con la Sede Electrónica ahora mismo.',
  fuera: 'La consulta se detuvo: la Sede redirigió a un host que este programa no consulta.',
  cambiado: MENSAJE_CAMBIADO_CARPETA,
};

type EntradaCatalogo = {
  id: string;
  titulo: string;
  area: string;
  url: string;
  tramitador: boolean;
};

type Ficha = {
  titulo: string;
  url: string;
  descripcion: string | null;
  documentos: DocumentoRef[] | null;
  lugares: string[] | null;
  enlaceOnline: string | null;
  tramitador: boolean;
  requiereCertificado: boolean | null;
};

const EPIGRAFE_RE =
  /<h3\s*>\s*<a\s+href="[^"]*"[^>]*data-epigrafe="([^"]*)"[^>]*>([\s\S]*?)<\/a\s*>\s*<\/h3\s*>/g;
const TRAMITE_RE = /<li\s+class="tramite"\s*>\s*<a\s+href="([^"]+)"[^>]*>([\s\S]*?)<\/a\s*>/g;
const NODE_PATH_RE = /\/node\/([0-9]+)$/;
const DC_TITLE_RE = /property="dc:title"\s+content="([^"]*)"/;
const CANONICAL_RE = /<link\s+rel="canonical"\s+href="([^"]+)"/;
const ANCLA_RE = /<a[^>]*?href="([^"]*)"[^>]*>([\s\S]*?)<\/a\s*>/g;
const LI_RE = /<li[^>]*>([\s\S]*?)<\/li\s*>/gi;
const ETIQUETAS_BLOQUE =
  /<\/?(?:h[1-6]|p|ul|ol|li|div|table|tr|td|th|blockquote|fieldset|legend|nav|article|section|aside|form|header|footer|main|figure)[^>]*>/gi;
const CUALQUIER_ETIQUETA = /<[^>]*>/g;
const CARPETA_LISTA_RE =
  /<h[23][^>]*>\s*¿Qué es la Carpeta Ciudadana\?\s*<\/h[23]\s*>[\s\S]*?<ul[^>]*>([\s\S]*?)<\/ul\s*>/i;

const MARCADORES_CAMPO = [
  'field-name-field-tramite-descripcion',
  'field-name-field-tramite-documentacion',
  'field-group-htabs-wrapper',
  'field-name-field-tramite-con-certificado',
  'field-name-field-tramite-enlace',
  'field-name-field-tramite-lugarpresentacion',
  'field-group-tramite-infocomp',
  'field-name-field-vista-info-complementaria',
  'field-name-field-enlace',
  'service-links',
];

function colapsar(valor: string): string {
  return valor
    .split(/\s+/)
    .filter((trozo) => trozo !== '')
    .join(' ');
}

function quitarEtiquetas(valor: string): string {
  return desescaparHTML(valor.replace(ETIQUETAS_BLOQUE, ' ').replace(CUALQUIER_ETIQUETA, ''));
}

function esIdNodo(id: string): boolean {
  return /^[0-9]+$/.test(id);
}

function esHostPermitido(url: string, hosts: string[]): boolean {
  if (!URL.canParse(url)) return false;
  const host = new URL(url).hostname.toLowerCase();
  return hosts.some((permitido) => host === permitido);
}

function esTramitador(url: string): boolean {
  if (!URL.canParse(url)) return false;
  return new URL(url).hostname === HOST_TRAMITADOR;
}

function idEntrada(href: string): string {
  try {
    const match = NODE_PATH_RE.exec(new URL(href).pathname);
    if (match !== null) return match[1] ?? href;
  } catch {
    // Un enlace que no es URL se conserva tal cual como identificador.
  }
  return href;
}

function parsearCatalogo(body: string): EntradaCatalogo[] {
  const epigrafes: { area: string; inicio: number; fin: number }[] = [];
  EPIGRAFE_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = EPIGRAFE_RE.exec(body)) !== null) {
    const area = colapsar(quitarEtiquetas(match[2] ?? ''));
    if (area === '') throw new SourceError(MENSAJE_CAMBIADO_TRAMITES);
    epigrafes.push({ area, inicio: match.index, fin: match.index + match[0].length });
  }
  if (epigrafes.length === 0) throw new SourceError(MENSAJE_CAMBIADO_TRAMITES);
  const entradas: EntradaCatalogo[] = [];
  for (const [indice, epigrafe] of epigrafes.entries()) {
    const siguiente = epigrafes[indice + 1];
    const fin = siguiente === undefined ? body.length : siguiente.inicio;
    const segmento = body.slice(epigrafe.fin, fin);
    TRAMITE_RE.lastIndex = 0;
    let tramite: RegExpExecArray | null;
    while ((tramite = TRAMITE_RE.exec(segmento)) !== null) {
      const href = desescaparHTML((tramite[1] ?? '').trim());
      const titulo = colapsar(quitarEtiquetas(tramite[2] ?? ''));
      if (href === '' || titulo === '') throw new SourceError(MENSAJE_CAMBIADO_TRAMITES);
      entradas.push({
        id: idEntrada(href),
        titulo,
        area: epigrafe.area,
        url: href,
        tramitador: esTramitador(href),
      });
    }
  }
  return entradas;
}

function recorteCampo(texto: string, marcador: string): string {
  let start = texto.indexOf(marcador);
  if (start < 0) return '';
  const etiqueta = texto.indexOf('<', start);
  if (etiqueta >= 0) start = etiqueta;
  const from = start;
  let end = texto.length;
  for (const candidato of MARCADORES_CAMPO) {
    const i = texto.indexOf(candidato, from);
    if (i >= 0 && i < end) {
      end = i;
      const j = texto.slice(start, end).lastIndexOf('<');
      if (j >= 0) end = start + j;
    }
  }
  return texto.slice(start, end);
}

function primerAncla(texto: string): RegExpExecArray | null {
  ANCLA_RE.lastIndex = 0;
  return ANCLA_RE.exec(texto);
}

function parsearFicha(body: string, fetchedURL: string): Ficha {
  const tituloMatch = DC_TITLE_RE.exec(body);
  const titulo = tituloMatch === null ? '' : colapsar(quitarEtiquetas(tituloMatch[1] ?? ''));
  if (titulo === '') throw new SourceError(MENSAJE_CAMBIADO_TRAMITES);
  let url = fetchedURL;
  const canonical = CANONICAL_RE.exec(body);
  if (canonical !== null) {
    const resuelta = desescaparHTML((canonical[1] ?? '').trim());
    if (resuelta !== '') url = resuelta;
  }

  let descripcion: string | null = null;
  const campoDescripcion = recorteCampo(body, 'field-name-field-tramite-descripcion');
  if (campoDescripcion !== '') {
    const texto = colapsar(quitarEtiquetas(campoDescripcion));
    if (texto !== '') descripcion = texto;
  }

  let documentos: DocumentoRef[] | null = null;
  const campoDocumentacion = recorteCampo(body, 'field-name-field-tramite-documentacion');
  if (campoDocumentacion !== '') {
    const refs: DocumentoRef[] = [];
    LI_RE.lastIndex = 0;
    let item: RegExpExecArray | null;
    while ((item = LI_RE.exec(campoDocumentacion)) !== null) {
      const inner = item[1] ?? '';
      const nombre = colapsar(quitarEtiquetas(inner));
      if (nombre === '') continue;
      let enlace: string | null = null;
      const ancla = primerAncla(inner);
      if (ancla !== null) {
        const href = desescaparHTML((ancla[1] ?? '').trim());
        if (href !== '') enlace = href;
      }
      refs.push({ titulo: nombre, url: enlace });
    }
    if (refs.length > 0) documentos = refs;
  }

  let lugares: string[] | null = null;
  const campoLugares = recorteCampo(body, 'field-name-field-tramite-lugarpresentacion');
  if (campoLugares !== '') {
    const nombres: string[] = [];
    ANCLA_RE.lastIndex = 0;
    let ancla: RegExpExecArray | null;
    while ((ancla = ANCLA_RE.exec(campoLugares)) !== null) {
      const nombre = colapsar(quitarEtiquetas(ancla[2] ?? ''));
      if (nombre !== '') nombres.push(nombre);
    }
    if (nombres.length > 0) lugares = nombres;
  }

  let enlaceOnline: string | null = null;
  let tramitador = false;
  const campoEnlace = recorteCampo(body, 'field-name-field-tramite-enlace');
  if (campoEnlace !== '') {
    const ancla = primerAncla(campoEnlace);
    if (ancla !== null) {
      const href = desescaparHTML((ancla[1] ?? '').trim());
      if (href !== '') {
        enlaceOnline = href;
        tramitador = esTramitador(href);
      }
    }
  }

  let requiereCertificado: boolean | null = null;
  const campoCertificado = recorteCampo(body, 'field-name-field-tramite-con-certificado');
  if (campoCertificado !== '') {
    requiereCertificado = colapsar(quitarEtiquetas(campoCertificado)).includes('Sí');
  }

  return {
    titulo,
    url,
    descripcion,
    documentos,
    lugares,
    enlaceOnline,
    tramitador,
    requiereCertificado,
  };
}

function plegarSeccion(valor: string): string {
  let salida = '';
  for (const caracter of valor.trim().toLowerCase()) {
    if (caracter === 'á') salida += 'a';
    else if (caracter === 'é') salida += 'e';
    else if (caracter === 'í') salida += 'i';
    else if (caracter === 'ó') salida += 'o';
    else if (caracter === 'ú' || caracter === 'ü') salida += 'u';
    else salida += caracter;
  }
  return salida;
}

function vocabularioCarpeta(contenidos: string[] | null): string {
  return (contenidos === null ? CONTENIDOS_CARPETA : contenidos).join('; ');
}

function coincidirSeccion(input: string, contenidos: string[] | null): string {
  const normalizado = plegarSeccion(input);
  if (normalizado === 'notificaciones') {
    throw new SourceError(
      'La página de la carpeta ciudadana no publica un apartado de notificaciones: solo enumera los cuatro contenidos que se pueden pedir con el argumento «seccion». No se inventa un enlace que la página no da.',
    );
  }
  if ([...normalizado].length < 4) {
    throw new SourceError(
      `«${input}» es demasiado corto para identificar una sección: escribe una palabra del contenido (por ejemplo «padron»). Los contenidos de la carpeta ciudadana son: ${vocabularioCarpeta(contenidos)}.`,
    );
  }
  if (contenidos === null) return '';
  const coincidencias = contenidos.filter((contenido) =>
    plegarSeccion(contenido).includes(normalizado),
  );
  if (coincidencias.length === 1) return coincidencias[0] ?? '';
  if (coincidencias.length === 0) {
    throw new SourceError(
      `La página de la carpeta ciudadana no nombra ninguna sección «${input}». Los contenidos que publica son: ${vocabularioCarpeta(contenidos)}.`,
    );
  }
  throw new SourceError(
    `La sección «${input}» encaja con varios contenidos de la página (${coincidencias.join(', ')}): usa una palabra que identifique un solo contenido.`,
  );
}

function accesoCarpeta(body: string): string {
  const indice = body.indexOf('Acceder a la Carpeta Ciudadana');
  if (indice < 0) throw new SourceError(MENSAJE_CAMBIADO_CARPETA);
  const start = body.lastIndexOf('<a ', indice);
  if (start < 0) throw new SourceError(MENSAJE_CAMBIADO_CARPETA);
  if (body.slice(start, indice).includes('</a>')) throw new SourceError(MENSAJE_CAMBIADO_CARPETA);
  const tag = /<a\s[^>]*>/i.exec(body.slice(start, indice));
  if (tag === null) throw new SourceError(MENSAJE_CAMBIADO_CARPETA);
  const href = /\shref="([^"]*)"/i.exec(tag[0]);
  if (href === null || (href[1] ?? '').trim() === '')
    throw new SourceError(MENSAJE_CAMBIADO_CARPETA);
  let resuelta: URL;
  try {
    resuelta = new URL((href[1] ?? '').trim(), CARPETA_URL);
  } catch {
    throw new SourceError(MENSAJE_CAMBIADO_CARPETA);
  }
  const base = new URL(CARPETA_URL);
  if (resuelta.protocol !== 'https:' || resuelta.hostname !== base.hostname) {
    throw new SourceError(MENSAJE_CAMBIADO_CARPETA);
  }
  return resuelta.toString();
}

function contenidosCarpeta(body: string): string[] {
  const seccion = CARPETA_LISTA_RE.exec(body);
  if (seccion === null) throw new SourceError(MENSAJE_CAMBIADO_CARPETA);
  const contenidos: string[] = [];
  LI_RE.lastIndex = 0;
  let item: RegExpExecArray | null;
  while ((item = LI_RE.exec(seccion[1] ?? '')) !== null) {
    let texto = colapsar(desescaparHTML(item[1] ?? ''));
    if (texto.endsWith('.')) texto = texto.slice(0, -1);
    if (texto === '') throw new SourceError(MENSAJE_CAMBIADO_CARPETA);
    contenidos.push(texto);
  }
  if (contenidos.length !== CONTENIDOS_CARPETA.length) {
    throw new SourceError(MENSAJE_CAMBIADO_CARPETA);
  }
  for (const [indice, esperado] of CONTENIDOS_CARPETA.entries()) {
    if (contenidos[indice] !== esperado) throw new SourceError(MENSAJE_CAMBIADO_CARPETA);
  }
  return contenidos;
}

function parsearCarpeta(body: string): { acceso: string; contenidos: string[] } {
  const acceso = accesoCarpeta(body);
  const contenidos = contenidosCarpeta(body);
  return { acceso, contenidos };
}

async function pedirHtml(
  fetchImpl: Fetch,
  url: string,
  hosts: string[],
  mensajes: MensajesFuente,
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
    try {
      return await response.text();
    } catch {
      throw new SourceError(mensajes.sinConexion);
    }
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

function atribucion(url: string, consultadoMs: number): Atribucion {
  return {
    fuente: 'Ayuntamiento de Alicante',
    licencia: LICENCIA,
    url,
    consultado: iso(consultadoMs),
  };
}

function autenticacion(
  enlace: string | null,
  tramitador: boolean,
  requiereCertificado: boolean | null,
): { auth: AuthTramite | null; handoff: Handoff | null } {
  if (enlace === null) return { auth: null, handoff: null };
  if (tramitador) {
    return {
      auth: 'clave',
      handoff: {
        requerido: true,
        nivel: 'alto',
        metodos: ['clave', 'certificado'],
        url: enlace,
        instrucciones: HANDOFF_INSTRUCCIONES,
      },
    };
  }
  if (requiereCertificado === true) return { auth: 'certificado', handoff: null };
  return { auth: null, handoff: null };
}

function tramiteDeCatalogo(entrada: EntradaCatalogo): Tramite {
  const enlace = entrada.tramitador ? entrada.url : null;
  const { auth, handoff } = autenticacion(enlace, entrada.tramitador, null);
  return {
    id: entrada.id,
    titulo: entrada.titulo,
    area: entrada.area,
    descripcion: null,
    documentos: null,
    lugares: null,
    enlace_online: enlace,
    auth,
    handoff,
  };
}

function tramiteDeFicha(entrada: EntradaCatalogo, ficha: Ficha): Tramite {
  // Una ficha sin enlace online es un trámite presencial: la CLI lo dice con auth «none», que en
  // este contrato es «ninguna». Las filas del catálogo sin tramitador no tienen ficha y su auth
  // sigue siendo null (la CLI tampoco llama a authAndHandoff en catalogProcedure).
  const { auth, handoff } =
    ficha.enlaceOnline === null
      ? { auth: 'ninguna' as const, handoff: null }
      : autenticacion(ficha.enlaceOnline, ficha.tramitador, ficha.requiereCertificado);
  return {
    id: entrada.id,
    titulo: ficha.titulo,
    area: entrada.area,
    descripcion: ficha.descripcion,
    documentos: ficha.documentos,
    lugares: ficha.lugares,
    enlace_online: ficha.enlaceOnline,
    auth,
    handoff,
  };
}

function contieneFold(pajar: string, aguja: string): boolean {
  return pajar.toLowerCase().includes(aguja.toLowerCase());
}

function validarLimite(limite: number): void {
  if (limite < 0) {
    throw new SourceError(
      'El argumento «limite» no admite números negativos: usa un número de resultados positivo, o cero para no limitar.',
    );
  }
}

type FichaResuelta = {
  ficha: Ficha;
  consultado: number | null;
  fromCache: boolean;
};

export function crearClienteTramites(fetchImpl: Fetch): ClienteTramites {
  const cache = crearCache();

  async function descargar(
    url: string,
    ttl: number,
    refrescar: boolean,
    hosts: string[],
    mensajes: MensajesFuente,
  ): Promise<Descarga> {
    return cache(url, ttl, refrescar, () => pedirHtml(fetchImpl, url, hosts, mensajes));
  }

  async function catalogo(refrescar: boolean) {
    const res = await descargar(
      CATALOGO_URL,
      TTL_TRAMITES,
      refrescar,
      HOSTS_TRAMITES,
      MENSAJES_TRAMITES,
    );
    return {
      entradas: parsearCatalogo(res.body),
      consultado: res.consultado,
      fromCache: res.fromCache,
    };
  }

  async function hoja(entrada: EntradaCatalogo, refrescar: boolean): Promise<FichaResuelta> {
    if (esIdNodo(entrada.id)) {
      const url = `${PORTAL_URL}/es/node/${entrada.id}`;
      const res = await descargar(url, TTL_TRAMITES, refrescar, HOSTS_TRAMITES, MENSAJES_TRAMITES);
      return {
        ficha: parsearFicha(res.body, url),
        consultado: res.consultado,
        fromCache: res.fromCache,
      };
    }
    if (!esHostPermitido(entrada.url, HOSTS_TRAMITES)) {
      return {
        ficha: {
          titulo: entrada.titulo,
          url: entrada.url,
          descripcion: null,
          documentos: null,
          lugares: null,
          enlaceOnline: entrada.url,
          tramitador: esTramitador(entrada.url),
          requiereCertificado: null,
        },
        consultado: null,
        fromCache: false,
      };
    }
    const res = await descargar(
      entrada.url,
      TTL_TRAMITES,
      refrescar,
      HOSTS_TRAMITES,
      MENSAJES_TRAMITES,
    );
    return {
      ficha: parsearFicha(res.body, entrada.url),
      consultado: res.consultado,
      fromCache: res.fromCache,
    };
  }

  async function buscar(opciones: OpcionesBusqueda): Promise<RespuestaTramites> {
    validarLimite(opciones.limite);
    const texto = opciones.texto === undefined ? '' : opciones.texto;
    const area = opciones.area === undefined ? '' : opciones.area;
    const grep = opciones.grep === undefined ? '' : opciones.grep;
    const res = await catalogo(opciones.refrescar);
    const filtradas = res.entradas.filter((entrada) => {
      if (area !== '' && !contieneFold(entrada.area, area)) return false;
      if (texto !== '' && !contieneFold(entrada.titulo, texto)) return false;
      if (grep !== '' && !contieneFold(entrada.titulo, grep)) return false;
      return true;
    });
    const total = filtradas.length;
    const limitadas =
      opciones.limite > 0 && filtradas.length > opciones.limite
        ? filtradas.slice(0, opciones.limite)
        : filtradas;
    return {
      schema_version: 1,
      consulta: {
        texto: texto === '' ? null : texto,
        area: area === '' ? null : area,
        grep: grep === '' ? null : grep,
        limite: opciones.limite,
      },
      meta: crearMeta(res.consultado, res.fromCache, total),
      tramites: limitadas.map(tramiteDeCatalogo),
      atribucion: atribucion(CATALOGO_URL, res.consultado),
    };
  }

  async function ver(opciones: OpcionesVerTramite): Promise<RespuestaTramite> {
    if (opciones.id === '') {
      throw new SourceError(
        'Indica el identificador del trámite (id): usa buscar_tramites para verlo.',
      );
    }
    const resCatalogo = await catalogo(opciones.refrescar);
    const entrada = resCatalogo.entradas.find((candidata) => candidata.id === opciones.id);
    if (entrada === undefined) {
      throw new SourceError(
        `No hay ningún trámite con el identificador «${opciones.id}» en el catálogo: usa buscar_tramites para ver los que hay.`,
      );
    }
    const resFicha = await hoja(entrada, opciones.refrescar);
    // La frescura es la de la ficha servida, no la del catálogo que se haya podido refrescar en
    // esta misma llamada: presentar una ficha de ayer como recién consultada sería mentir.
    const consultado = resFicha.consultado === null ? resCatalogo.consultado : resFicha.consultado;
    const desdeCache = resFicha.consultado === null ? resCatalogo.fromCache : resFicha.fromCache;
    return {
      schema_version: 1,
      consulta: { id: opciones.id },
      meta: crearMeta(consultado, desdeCache, 1),
      tramites: [tramiteDeFicha(entrada, resFicha.ficha)],
      atribucion: atribucion(resFicha.ficha.url, consultado),
    };
  }

  async function enlaceCarpeta(opciones: OpcionesEnlaceCarpeta): Promise<RespuestaEnlaceCarpeta> {
    coincidirSeccion(opciones.seccion, null);
    const res = await descargar(
      CARPETA_URL,
      TTL_CARPETA,
      opciones.refrescar,
      HOSTS_CARPETA,
      MENSAJES_CARPETA,
    );
    const { acceso, contenidos } = parsearCarpeta(res.body);
    const seccion = coincidirSeccion(opciones.seccion, contenidos);
    const enlace: EnlaceCarpeta = {
      id: 'carpeta-ciudadana',
      seccion,
      contenidos,
      handoff: {
        requerido: true,
        nivel: 'alto',
        metodos: ['clave', 'certificado'],
        url: acceso,
        instrucciones: HANDOFF_INSTRUCCIONES,
      },
    };
    return {
      schema_version: 1,
      consulta: { seccion: opciones.seccion },
      meta: crearMeta(res.consultado, res.fromCache, 1, AVISO_CARPETA),
      enlaces: [enlace],
      atribucion: atribucion(CARPETA_URL, res.consultado),
    };
  }

  return { buscar, ver, enlaceCarpeta };
}
