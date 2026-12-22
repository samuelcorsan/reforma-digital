// Parseo de las tres páginas de normativa del portal: los listados de
// internal/source/normativa/parse.go, drafts.go y parse_urban.go de
// alicante-cli (commit d94f25c). Una página que deja de encajar con la forma
// capturada lanza un error de «la web del Ayuntamiento ha cambiado»; nunca
// devuelve una lista más corta que parezca un dato.
import { SourceError } from '@reforma-digital/mcp/comun';
import { desescaparHTML } from './html';

export const MENSAJE_CAMBIADO_NORMATIVA =
  'La web del Ayuntamiento ha cambiado: el listado de normativa ya no responde como antes.';
export const MENSAJE_CAMBIADO_DRAFTS =
  'La web del Ayuntamiento ha cambiado: el listado de iniciativas ya no responde como antes.';
export const MENSAJE_CAMBIADO_URBANISMO =
  'La web del Ayuntamiento ha cambiado: el listado de normativa urbanística ya no responde como antes.';

export type EntradaListado = {
  id: string;
  group: string;
  type: string;
  subtype: string;
  slug: string;
  title: string;
  url: string;
};

type FaseDraft = {
  class: string;
  text: string;
  linkUrl: string;
  linkText: string;
  date: string | null;
};

export type EntradaDraft = {
  sectionH2: string;
  sectionH3: string;
  title: string;
  phases: FaseDraft[];
};

export type EntradaUrbanismo = {
  section: string;
  title: string;
  slug: string;
  url: string;
};

type Coincidencia = { inicio: number; fin: number; capturas: (string | undefined)[] };

const TIPOS_CONOCIDOS = new Set([
  'Ordenanzas fiscales',
  'Ordenanzas reguladoras',
  'Reglamentos',
  'Estatutos',
  'Decretos y acuerdos',
  'Instrucciones',
  'Otra normativa',
]);

const SECCIONES_URBANISMO = new Set(['Ordenanzas', 'Instrucciones', 'Criterios interpretativos']);

const GRUPO_CABECERA =
  /<h3><span class="lineage-item lineage-item-level-0">([\s\S]*?)<\/span>(?:<span class="hierarchical-select-item-separator">[\s\S]*?<\/span><span class="lineage-item lineage-item-level-1">([\s\S]*?)<\/span>)?<\/h3>/g;
const FILA_ID = /id="node-normativa-(\d+)"/;
const FILA_ABOUT = /about="([^"]*)"/;
const FILA_TITULO = /property="dc:title"><a href="([^"]+)">([\s\S]*?)<\/a>/;

const H2 = /<h2[^>]*>([\s\S]*?)<\/h2>/g;
const H3_TARJETA = /<h3 class="card-header"[^>]*>([\s\S]*?)<\/h3>/g;
const LI = /<li\b[^>]*>([\s\S]*?)<\/li>/g;
const ASUNTO = /<h4 class="asunto[^"]*">([\s\S]*?)<\/h4>/;
const PARRAFO_FASE = /<p\s+class="([^"]*)"[^>]*>([\s\S]*?)<\/p>/g;
const ENLACE = /<a\s[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/;
const DIA_BARRA = /(?:^|[^0-9])([0-9]{1,2})\/([0-9]{1,2})\/([0-9]{4})(?:[^0-9]|$)/;

const UL_URBANISMO = /<ul[^>]*>([\s\S]*?)<\/ul>/g;
const ANCLA_URBANISMO = /<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g;

function coincidencias(texto: string, re: RegExp): Coincidencia[] {
  const global = new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`);
  const salida: Coincidencia[] = [];
  let match: RegExpExecArray | null;
  while ((match = global.exec(texto)) !== null) {
    salida.push({
      inicio: match.index,
      fin: match.index + match[0].length,
      capturas: match.slice(1),
    });
    if (match[0].length === 0) global.lastIndex++;
  }
  return salida;
}

function quitarEtiquetas(valor: string): string {
  if (!valor.includes('<')) return valor;
  let salida = '';
  let profundidad = 0;
  for (const caracter of valor) {
    if (caracter === '<') profundidad++;
    else if (caracter === '>') {
      if (profundidad > 0) profundidad--;
    } else if (profundidad === 0) salida += caracter;
  }
  return salida;
}

function texto(valor: string): string {
  return desescaparHTML(quitarEtiquetas(valor)).trim();
}

function colapsar(valor: string): string {
  return quitarEtiquetas(desescaparHTML(valor)).replace(/\s+/g, ' ').trim();
}

function plegarEspacios(valor: string): string {
  return valor
    .split(/\s+/)
    .filter((trozo) => trozo !== '')
    .join(' ');
}

function absoluta(href: string): string {
  if (href.startsWith('http://') || href.startsWith('https://')) return href;
  return `https://www.alicante.es${href}`;
}

function slugDeNorma(href: string): string | null {
  const prefijo = '/es/normativa/';
  const limpio = href.trim();
  if (!limpio.startsWith(prefijo)) return null;
  const slug = limpio.slice(prefijo.length);
  if (slug === '' || slug.includes('/') || slug.includes('?')) return null;
  return slug;
}

function trozosLi(region: string): string[] {
  const marcas = coincidencias(region, /<li[^>]*>/g);
  return marcas.map((marca, indice) => {
    const siguiente = marcas[indice + 1];
    return region.slice(marca.fin, siguiente?.inicio ?? region.length);
  });
}

function parsearFila(chunk: string, kind0: string, kind1: string): EntradaListado {
  const roto = () => new SourceError(MENSAJE_CAMBIADO_NORMATIVA);
  const id = FILA_ID.exec(chunk);
  if (id === null) throw roto();
  const about = FILA_ABOUT.exec(chunk);
  if (about === null) throw roto();
  const titulo = FILA_TITULO.exec(chunk);
  if (titulo === null) throw roto();
  const idNodo = id[1];
  const alias = about[1];
  const href = titulo[1];
  const textoHref = titulo[2];
  if (
    idNodo === undefined ||
    alias === undefined ||
    href === undefined ||
    textoHref === undefined
  ) {
    throw roto();
  }
  const aboutSlug = slugDeNorma(alias);
  if (aboutSlug === null) throw roto();
  const hrefSlug = slugDeNorma(href);
  if (hrefSlug === null || hrefSlug !== aboutSlug) throw roto();
  return {
    id: `normativa-${idNodo}`,
    group: kind1 === '' ? kind0 : `${kind0} > ${kind1}`,
    type: kind0,
    subtype: kind1,
    slug: hrefSlug,
    title: texto(textoHref),
    url: absoluta(href),
  };
}

export function parsearListado(body: string): EntradaListado[] {
  const roto = () => new SourceError(MENSAJE_CAMBIADO_NORMATIVA);
  const cabeceras = coincidencias(body, GRUPO_CABECERA);
  if (cabeceras.length === 0) throw roto();
  const entradas: EntradaListado[] = [];
  for (const [indice, cabecera] of cabeceras.entries()) {
    const siguiente = cabeceras[indice + 1];
    const kind0 = texto(cabecera.capturas[0] ?? '');
    const kind1 = texto(cabecera.capturas[1] ?? '');
    if (!TIPOS_CONOCIDOS.has(kind0)) throw roto();
    const segmento = body.slice(cabecera.fin, siguiente?.inicio ?? body.length);
    let region = segmento;
    const inicioUl = segmento.indexOf('<ul');
    if (inicioUl >= 0) {
      const resto = segmento.slice(inicioUl);
      const finUl = resto.indexOf('</ul>');
      region = finUl >= 0 ? resto.slice(0, finUl) : resto;
    }
    for (const chunk of trozosLi(region)) {
      entradas.push(parsearFila(chunk, kind0, kind1));
    }
  }
  if (entradas.length === 0) throw roto();
  return entradas;
}

function diaDeTexto(valor: string): string | null {
  const match = DIA_BARRA.exec(valor);
  if (match === null) return null;
  const diaTexto = match[1];
  const mesTexto = match[2];
  const anioTexto = match[3];
  if (diaTexto === undefined || mesTexto === undefined || anioTexto === undefined) return null;
  const dia = Number(diaTexto);
  const mes = Number(mesTexto);
  const anio = Number(anioTexto);
  if (mes < 1 || mes > 12 || dia < 1) return null;
  const bisiesto = anio % 4 === 0 && (anio % 100 !== 0 || anio % 400 === 0);
  const diasMes = [31, bisiesto ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const maximo = diasMes[mes - 1];
  if (maximo === undefined || dia > maximo) return null;
  return `${anioTexto.padStart(4, '0')}-${mesTexto.padStart(2, '0')}-${diaTexto.padStart(2, '0')}`;
}

function parsearFase(classes: string, cuerpo: string): FaseDraft {
  const tokens = classes.split(/\s+/).filter((token) => token !== '');
  const portalClass = tokens[0];
  if (portalClass === undefined) throw new SourceError(MENSAJE_CAMBIADO_DRAFTS);
  const literal = colapsar(cuerpo);
  const enlace = ENLACE.exec(cuerpo);
  const fase: FaseDraft = {
    class: portalClass,
    text: literal,
    linkUrl: enlace === null ? '' : desescaparHTML(enlace[1] ?? ''),
    linkText: enlace === null ? '' : colapsar(enlace[2] ?? ''),
    date: diaDeTexto(literal),
  };
  return fase;
}

function parsearFilaDraft(interior: string): { title: string; phases: FaseDraft[] } {
  const roto = () => new SourceError(MENSAJE_CAMBIADO_DRAFTS);
  const asunto = ASUNTO.exec(interior);
  if (asunto === null) throw roto();
  const title = colapsar(asunto[1] ?? '');
  if (title === '') throw roto();
  const phases = coincidencias(interior, PARRAFO_FASE).map((parrafo) =>
    parsearFase(parrafo.capturas[0] ?? '', parrafo.capturas[1] ?? ''),
  );
  return { title, phases };
}

export function parsearIniciativas(body: string): EntradaDraft[] {
  const roto = () => new SourceError(MENSAJE_CAMBIADO_DRAFTS);
  const secciones = coincidencias(body, H2);
  if (secciones.length === 0) throw roto();
  const entradas: EntradaDraft[] = [];
  let filas = 0;
  let tarjetas = 0;
  for (const [indice, seccion] of secciones.entries()) {
    const siguiente = secciones[indice + 1];
    const segmento = body.slice(seccion.fin, siguiente?.inicio ?? body.length);
    const sectionH2 = colapsar(seccion.capturas[0] ?? '');
    const cards = coincidencias(segmento, H3_TARJETA);
    tarjetas += cards.length;
    for (const [indiceCard, card] of cards.entries()) {
      const siguienteCard = cards[indiceCard + 1];
      const sectionH3 = colapsar(card.capturas[0] ?? '');
      const cuerpoCard = segmento.slice(card.fin, siguienteCard?.inicio ?? segmento.length);
      for (const fila of coincidencias(cuerpoCard, LI)) {
        filas++;
        const { title, phases } = parsearFilaDraft(fila.capturas[0] ?? '');
        entradas.push({ sectionH2, sectionH3, title, phases });
      }
    }
  }
  if (tarjetas === 0) throw roto();
  if (filas === 0) throw roto();
  return entradas;
}

function urbanHref(href: string): string {
  const canonico = 'https://www.alicante.es';
  if (href.startsWith(`${canonico}/`)) return href.slice(canonico.length);
  return href;
}

function parsearFilaUrbanismo(chunk: string, section: string): EntradaUrbanismo {
  const roto = () => new SourceError(MENSAJE_CAMBIADO_URBANISMO);
  const anchors = coincidencias(chunk, ANCLA_URBANISMO);
  const primera = anchors[0];
  if (primera === undefined) throw roto();
  let slug = '';
  for (const anchor of anchors) {
    const hrefSlug = slugDeNorma(urbanHref(anchor.capturas[0] ?? ''));
    if (hrefSlug === null) throw roto();
    if (slug === '') slug = hrefSlug;
    else if (hrefSlug !== slug) throw roto();
  }
  return {
    section,
    title: plegarEspacios(texto(primera.capturas[1] ?? '')),
    slug,
    url: absoluta(primera.capturas[0] ?? ''),
  };
}

export function parsearUrbanismo(body: string): EntradaUrbanismo[] {
  const roto = () => new SourceError(MENSAJE_CAMBIADO_URBANISMO);
  const inicio = body.indexOf('field-name-body');
  if (inicio < 0) throw roto();
  let bloque = body.slice(inicio);
  const fin = bloque.indexOf('<div class="service-links">');
  if (fin >= 0) bloque = bloque.slice(0, fin);
  const cabeceras = coincidencias(bloque, H2);
  if (cabeceras.length === 0) throw roto();
  const entradas: EntradaUrbanismo[] = [];
  for (const [indice, cabecera] of cabeceras.entries()) {
    const siguiente = cabeceras[indice + 1];
    const section = texto(cabecera.capturas[0] ?? '');
    if (!SECCIONES_URBANISMO.has(section)) throw roto();
    const segmento = bloque.slice(cabecera.fin, siguiente?.inicio ?? bloque.length);
    for (const lista of coincidencias(segmento, UL_URBANISMO)) {
      for (const chunk of trozosLi(lista.capturas[0] ?? '')) {
        entradas.push(parsearFilaUrbanismo(chunk, section));
      }
    }
  }
  if (entradas.length === 0) throw roto();
  return entradas;
}
