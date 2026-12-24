// Parseo del feed RSS del tablón de anuncios y edictos: port de
// internal/source/edictos/parse.go de alicante-cli (https://github.com/aam9063/alicante-cli,
// MIT, v0.2.0, commit d94f25c). Honra la codificación que declara el XML (el feed es
// ISO-8859-1 y un parser que asumiera UTF-8 serviría mojibake), lee del título el expediente
// cuando lo trae y descarta la descripción del edicto: los datos de terceros se muestran al
// vuelo y no se guardan. Un feed que deja de encajar con la forma documentada lanza un error
// de «la web del Ayuntamiento ha cambiado».
import { SourceError } from '@reforma-digital/mcp/comun';
import { desescaparHTML } from './html';
import { fechaValida } from './validacion';
import type { Aviso, CategoriaAviso } from './tablon-tipos';

export const MENSAJE_CAMBIADO_TABLON =
  'La web del Ayuntamiento ha cambiado: el tablón de edictos ya no responde como antes.';

const DECLARACION_XML = /<\?xml[^>]*encoding="([^"]+)"/;
const NOMBRE_ETIQUETA = /^[^\s/>]+/;

const CATEGORIA_MUNICIPAL = 'Edictos Municipales';
const CATEGORIA_OTROS = 'Edictos publicados por otros organismos';

const CAMPOS_ITEM = new Set(['title', 'description', 'link', 'guid', 'category', 'pubdate']);

// Las familias de expediente observadas en el feed: prefijo de área con dígitos opcionales,
// año 20xx, correlativo y sufijo de notificación opcional; y la familia con barras. Lo que no
// encaje en ellas no es un expediente y sale null, nunca inventado.
const EXPEDIENTE_SIMPLE = /\b[A-Z]{1,4}[0-9]{0,2}-?20[0-9]{2}[0-9]{3,}(?:-[0-9]{1,4}\/[0-9]{2})?\b/;
const EXPEDIENTE_BARRAS = /\b[A-Z]{1,6}\/20[0-9]{2}(?:\/[0-9]{1,4}){2,}\b/;

const MESES_INGLES: readonly string[] = [
  'jan',
  'feb',
  'mar',
  'apr',
  'may',
  'jun',
  'jul',
  'aug',
  'sep',
  'oct',
  'nov',
  'dec',
];

// Las formas de pubDate que publica el feed, de la más específica a la más general: la
// observada es la RFC 1123 con zona numérica («Thu, 10 Dec 2026 00:00:00 +0100»).
const RFC1123Z =
  /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun), (\d{2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{4}) (\d{2}):(\d{2}):(\d{2}) ([+-])(\d{2})(\d{2})$/;
const RFC1123 =
  /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun), (\d{2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{4}) (\d{2}):(\d{2}):(\d{2}) (UTC|GMT)$/;
const RFC3339 = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(Z|[+-]\d{2}:\d{2})$/;
const RFC822 =
  /^(\d{2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{2}) (\d{2}):(\d{2}) (UTC|GMT)$/;
const ZONA_NUMERICA = /^([+-])(\d{2}):(\d{2})$/;

function cambiado(detalle: string): SourceError {
  const error = new SourceError(MENSAJE_CAMBIADO_TABLON);
  error.cause = detalle;
  return error;
}

function captura(m: RegExpExecArray, indice: number): string {
  const valor = m[indice];
  if (valor === undefined) throw cambiado('el XML del tablón no se pudo leer');
  return valor;
}

function latin1(bytes: Uint8Array): string {
  let salida = '';
  for (const byte of bytes) salida += String.fromCharCode(byte);
  return salida;
}

// Bajo una declaración Latin-1, un par 0xC2/0xC3 seguido de un byte de continuación delata
// bytes UTF-8: el parser para en vez de transcodificar a ciegas y servir «AprobaciÃ³n».
function pareceUtf8(bytes: Uint8Array): boolean {
  for (let i = 0; i + 1 < bytes.length; i++) {
    const actual = bytes[i];
    const siguiente = bytes[i + 1];
    if (actual === undefined || siguiente === undefined) continue;
    if ((actual === 0xc2 || actual === 0xc3) && siguiente >= 0x80 && siguiente <= 0xbf) {
      return true;
    }
  }
  return false;
}

function decodificar(bytes: Uint8Array): string {
  const cabecera = latin1(bytes.subarray(0, 512));
  const declaracion = DECLARACION_XML.exec(cabecera);
  const original = declaracion === null ? '' : captura(declaracion, 1);
  const declarada = declaracion === null ? 'utf-8' : original.toLowerCase();
  if (declarada === 'iso-8859-1' || declarada === 'iso8859-1' || declarada === 'latin1') {
    if (pareceUtf8(bytes)) {
      throw cambiado(
        'el cuerpo declara ISO-8859-1 pero trae bytes de UTF-8: la codificación ya no coincide con lo declarado',
      );
    }
    return latin1(bytes);
  }
  if (declarada === 'utf-8' || declarada === 'utf8' || declarada === '') {
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      throw cambiado('el cuerpo declara UTF-8 pero trae bytes que no lo son');
    }
  }
  throw cambiado(`codificación declarada no soportada: "${original}"`);
}

function zonaValida(signo: string, horas: string, minutos: string): string | null {
  const hora = Number(horas);
  const minuto = Number(minutos);
  if (hora > 23 || minuto > 59) return null;
  if (hora === 0 && minuto === 0) return 'Z';
  const prefijo = signo === '-' ? '-' : '+';
  return `${prefijo}${String(hora).padStart(2, '0')}:${String(minuto).padStart(2, '0')}`;
}

function instanteDe(
  anio: number,
  mes: number,
  dia: number,
  hora: number,
  minuto: number,
  segundo: number,
  zona: string | null,
): string | null {
  if (zona === null) return null;
  const fecha = `${String(anio).padStart(4, '0')}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
  if (fechaValida(fecha) === null) return null;
  if (hora > 23 || minuto > 59 || segundo > 59) return null;
  return `${fecha}T${String(hora).padStart(2, '0')}:${String(minuto).padStart(2, '0')}:${String(segundo).padStart(2, '0')}${zona}`;
}

function mesIngles(nombre: string): number {
  return MESES_INGLES.indexOf(nombre.toLowerCase()) + 1;
}

function ilegible(texto: string): SourceError {
  return cambiado(`pubDate ilegible en el tablón: "${texto}"`);
}

// Una fecha vacía es una fecha ausente (null en el modelo); una que no encaja en ninguna de
// las formas observadas para el parseo en vez de inventar un instante.
function parsearPubDate(texto: string): string | null {
  if (texto === '') return null;
  const conZonaNumerica = RFC1123Z.exec(texto);
  if (conZonaNumerica !== null) {
    const valor = instanteDe(
      Number(captura(conZonaNumerica, 4)),
      mesIngles(captura(conZonaNumerica, 3)),
      Number(captura(conZonaNumerica, 2)),
      Number(captura(conZonaNumerica, 5)),
      Number(captura(conZonaNumerica, 6)),
      Number(captura(conZonaNumerica, 7)),
      zonaValida(
        captura(conZonaNumerica, 8),
        captura(conZonaNumerica, 9),
        captura(conZonaNumerica, 10),
      ),
    );
    if (valor === null) throw ilegible(texto);
    return valor;
  }
  const conZonaUtc = RFC1123.exec(texto);
  if (conZonaUtc !== null) {
    const valor = instanteDe(
      Number(captura(conZonaUtc, 4)),
      mesIngles(captura(conZonaUtc, 3)),
      Number(captura(conZonaUtc, 2)),
      Number(captura(conZonaUtc, 5)),
      Number(captura(conZonaUtc, 6)),
      Number(captura(conZonaUtc, 7)),
      'Z',
    );
    if (valor === null) throw ilegible(texto);
    return valor;
  }
  const iso = RFC3339.exec(texto);
  if (iso !== null) {
    const zonaCruda = captura(iso, 7);
    let zona: string | null = 'Z';
    if (zonaCruda !== 'Z') {
      const partes = ZONA_NUMERICA.exec(zonaCruda);
      zona =
        partes === null
          ? null
          : zonaValida(captura(partes, 1), captura(partes, 2), captura(partes, 3));
    }
    const valor = instanteDe(
      Number(captura(iso, 1)),
      Number(captura(iso, 2)),
      Number(captura(iso, 3)),
      Number(captura(iso, 4)),
      Number(captura(iso, 5)),
      Number(captura(iso, 6)),
      zona,
    );
    if (valor === null) throw ilegible(texto);
    return valor;
  }
  const corta = RFC822.exec(texto);
  if (corta !== null) {
    const anioCorto = Number(captura(corta, 3));
    const anio = anioCorto >= 69 ? 1900 + anioCorto : 2000 + anioCorto;
    const valor = instanteDe(
      anio,
      mesIngles(captura(corta, 2)),
      Number(captura(corta, 1)),
      Number(captura(corta, 4)),
      Number(captura(corta, 5)),
      0,
      'Z',
    );
    if (valor === null) throw ilegible(texto);
    return valor;
  }
  throw ilegible(texto);
}

function mapearCategoria(texto: string): CategoriaAviso {
  if (texto === CATEGORIA_MUNICIPAL) return 'municipal';
  if (texto === CATEGORIA_OTROS) return 'otros_organismos';
  throw cambiado(`categoría desconocida en el tablón: "${texto}"`);
}

function extraerExpediente(titulo: string): string | null {
  let mejor: string | null = null;
  let mejorEn = -1;
  for (const patron of [EXPEDIENTE_SIMPLE, EXPEDIENTE_BARRAS]) {
    const coincide = patron.exec(titulo);
    if (coincide === null) continue;
    const encontrado = captura(coincide, 0);
    if (mejorEn < 0 || coincide.index < mejorEn) {
      mejorEn = coincide.index;
      mejor = encontrado;
    }
  }
  return mejor;
}

type ItemCrudo = {
  title: string;
  link: string;
  guid: string;
  category: string;
  pubDate: string;
};

type CanalTablon = { titulo: string; publicado_en: string | null };

export type FeedTablon = { canal: CanalTablon; avisos: Aviso[] };

function itemVacio(): ItemCrudo {
  return { title: '', link: '', guid: '', category: '', pubDate: '' };
}

function construirAviso(item: ItemCrudo): Aviso {
  const tituloCrudo = item.title.trim();
  if (tituloCrudo === '') throw cambiado('un item del tablón no tiene título');
  const titulo = tituloCrudo
    .split(/\s+/)
    .filter((trozo) => trozo !== '')
    .join(' ');
  if (titulo === '') throw cambiado('un item del tablón no tiene título');
  const link = item.link.trim();
  const guidCrudo = item.guid.trim();
  const guid = guidCrudo === '' ? link : guidCrudo;
  if (link === '' && guid === '') {
    throw cambiado(`el item "${titulo}" no tiene enlace ni guid`);
  }
  const categoria = mapearCategoria(item.category.trim());
  const publicado = parsearPubDate(item.pubDate.trim());
  return {
    id: guid,
    titulo,
    categoria,
    publicado_en: publicado,
    url: link,
    expediente: extraerExpediente(titulo),
    titulo_original: tituloCrudo,
  };
}

function finDeEtiqueta(texto: string, desde: number): number {
  let comilla = '';
  for (let j = desde; j < texto.length; j++) {
    const caracter = texto.charAt(j);
    if (comilla !== '') {
      if (caracter === comilla) comilla = '';
      continue;
    }
    if (caracter === '"' || caracter === "'") {
      comilla = caracter;
      continue;
    }
    if (caracter === '>') return j;
  }
  return -1;
}

export function parsearFeed(bytes: Uint8Array): FeedTablon {
  const texto = decodificar(bytes);
  const canal: CanalTablon = { titulo: '', publicado_en: null };
  const avisos: Aviso[] = [];
  const pila: string[] = [];
  let tituloCanal = '';
  let pubCanal = '';
  let enItem = 0;
  let campoActual = '';
  let item = itemVacio();
  let hayItem = false;
  const estado = { terminado: false };
  let indice = 0;

  const vaciar = (): void => {
    if (!hayItem) return;
    avisos.push(construirAviso(item));
    item = itemVacio();
    hayItem = false;
    campoActual = '';
  };

  const acumular = (textoCrudo: string): void => {
    if (textoCrudo === '') return;
    if (campoActual === 'title' && enItem > 0) item.title += textoCrudo;
    else if (campoActual === 'title') tituloCanal += textoCrudo;
    else if (campoActual === 'pubdate' && enItem > 0) item.pubDate += textoCrudo;
    else if (campoActual === 'pubdate') pubCanal += textoCrudo;
    else if (enItem > 0) {
      if (campoActual === 'link') item.link += textoCrudo;
      else if (campoActual === 'guid') item.guid += textoCrudo;
      else if (campoActual === 'category') item.category += textoCrudo;
    }
  };

  const cerrar = (nombre: string): void => {
    if (pila[pila.length - 1] !== nombre) throw cambiado('el XML del tablón no se pudo leer');
    pila.pop();
    if (campoActual === nombre) campoActual = '';
    if (nombre === 'item' && enItem > 0) {
      hayItem = true;
      enItem = 0;
      vaciar();
      return;
    }
    if (nombre === 'channel' && enItem === 0) {
      canal.titulo = tituloCanal.trim();
      canal.publicado_en = parsearPubDate(pubCanal.trim());
      estado.terminado = true;
    }
  };

  const abrir = (nombre: string, autocierre: boolean): void => {
    pila.push(nombre);
    if (nombre === 'item') enItem = pila.length;
    else if (enItem > 0 && CAMPOS_ITEM.has(nombre)) campoActual = nombre;
    else if (
      enItem === 0 &&
      pila.length >= 2 &&
      pila[pila.length - 2] === 'channel' &&
      (nombre === 'title' || nombre === 'pubdate')
    ) {
      campoActual = nombre;
    }
    if (autocierre) cerrar(nombre);
  };

  const procesarEtiqueta = (interior: string): void => {
    const limpio = interior.trim();
    if (limpio === '') throw cambiado('el XML del tablón no se pudo leer');
    if (limpio.startsWith('/')) {
      const nombre = NOMBRE_ETIQUETA.exec(limpio.slice(1));
      if (nombre === null) throw cambiado('el XML del tablón no se pudo leer');
      cerrar(captura(nombre, 0).toLowerCase());
      return;
    }
    const autocierre = limpio.endsWith('/');
    const cuerpo = autocierre ? limpio.slice(0, -1) : limpio;
    const nombre = NOMBRE_ETIQUETA.exec(cuerpo);
    if (nombre === null) throw cambiado('el XML del tablón no se pudo leer');
    abrir(captura(nombre, 0).toLowerCase(), autocierre);
  };

  while (indice < texto.length && !estado.terminado) {
    const inicio = texto.indexOf('<', indice);
    if (inicio < 0) {
      acumular(desescaparHTML(texto.slice(indice)));
      break;
    }
    if (inicio > indice) acumular(desescaparHTML(texto.slice(indice, inicio)));
    if (texto.startsWith('<?', inicio)) {
      const fin = texto.indexOf('?>', inicio + 2);
      if (fin < 0) throw cambiado('el XML del tablón no se pudo leer');
      indice = fin + 2;
      continue;
    }
    if (texto.startsWith('<!--', inicio)) {
      const fin = texto.indexOf('-->', inicio + 4);
      if (fin < 0) throw cambiado('el XML del tablón no se pudo leer');
      indice = fin + 3;
      continue;
    }
    if (texto.startsWith('<![CDATA[', inicio)) {
      const fin = texto.indexOf(']]>', inicio + 9);
      if (fin < 0) throw cambiado('el XML del tablón no se pudo leer');
      acumular(texto.slice(inicio + 9, fin));
      indice = fin + 3;
      continue;
    }
    if (texto.startsWith('<!', inicio)) {
      const fin = texto.indexOf('>', inicio + 2);
      if (fin < 0) throw cambiado('el XML del tablón no se pudo leer');
      indice = fin + 1;
      continue;
    }
    const fin = finDeEtiqueta(texto, inicio + 1);
    if (fin < 0) throw cambiado('el XML del tablón no se pudo leer');
    const interior = texto.slice(inicio + 1, fin);
    indice = fin + 1;
    procesarEtiqueta(interior);
  }

  if (!estado.terminado) throw cambiado('el XML del tablón no se pudo leer');
  if (canal.titulo === '' && avisos.length === 0) {
    throw cambiado('el XML del tablón no contiene ningún canal');
  }
  return { canal, avisos };
}
