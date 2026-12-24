// Parseo de las páginas de deportes del portal: port de internal/source/dep-web/{parse,parse_hours,calendar}.go
// de alicante-cli (commit d94f25c). Una página que deja de encajar con la forma capturada lanza
// el error de «la web del Ayuntamiento ha cambiado»; nunca devuelve una lista más corta que
// parezca un dato.
import { SourceError } from '@reforma-digital/mcp/comun';
import { desescaparHTML } from './html';
import { absoluta, coincidencias, texto } from './parseo';

export const MENSAJE_CAMBIADO_DEPORTES =
  'La web del Ayuntamiento ha cambiado: las páginas de deportes ya no responden como antes.';

function roto(): never {
  throw new SourceError(MENSAJE_CAMBIADO_DEPORTES);
}

// Una página cortada a mitad sirve una lista más corta que parece un dato: solo se
// acepta una página completa.
function exigirPaginaCompleta(body: string): void {
  if (!/<\/html>/i.test(body)) roto();
}

function colapsar(valor: string): string {
  return texto(valor)
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function lineasRicas(bloque: string): string[] {
  const conSaltos = bloque.replace(/<\/?(?:p|li|ul|ol|div|h[1-6]|br)\b[^>]*\/?>/gi, '\n');
  const sinEtiquetas = conSaltos.replace(/<[^>]*>/g, '');
  const decodificado = desescaparHTML(sinEtiquetas).replace(/\u00a0/g, ' ');
  return decodificado
    .split('\n')
    .map((linea) => linea.replace(/\s+/g, ' ').trim())
    .filter((linea) => linea !== '');
}

export type GuiaEntrada = { slug: string; titulo: string };

export type FichaCruda = {
  slug: string;
  titulo: string;
  tipo: string;
  rutaTipo: string;
  tipoVia: string;
  calle: string;
  numero: string;
  codigoPostal: string;
  direccion: string;
  urlGuia: string;
  latitud: number | null;
  longitud: number | null;
  horario: string[];
  urlHorario: string;
  textoReserva: string;
  reservableEnLinea: boolean | null;
};

export type EntradaHoras = {
  instalacion: string;
  espacio: string;
  dias: string;
  franjas: string[];
  estado: string;
  literal: string;
  entradaEnVigor: string;
};

export type HorasNoticia = {
  titulo: string;
  publicadoEn: string;
  actualizadoEn: string;
  entradas: EntradaHoras[];
};

type VentanaCalendario = {
  tipo: string;
  titulo: string;
  para: string[];
  desde: string;
  hasta: string;
  temporada: string;
  texto: string;
};

export type CalendarioActividades = {
  temporada: string;
  ventanas: VentanaCalendario[];
};

export type FilaTramite = {
  titulo: string;
  url: string;
  plazo: string;
  desde: string;
  hasta: string;
  para: string[];
};

const RE_FILA_GUIA =
  /<div class="field field-name-title field-type-ds[^"]*"[^>]*>[\s\S]*?<a href="([^"]*\/es\/equipamientos\/[a-z0-9-]+)">\s*([\s\S]*?)\s*<\/a>/g;

export function parsearGuia(body: string): GuiaEntrada[] {
  exigirPaginaCompleta(body);
  const salida: GuiaEntrada[] = [];
  const vistos = new Set<string>();
  for (const marca of coincidencias(body, RE_FILA_GUIA)) {
    const href = desescaparHTML(marca.capturas[0] ?? '');
    const corte = href.lastIndexOf('/es/equipamientos/');
    if (corte < 0) continue;
    const slug = href.slice(corte + '/es/equipamientos/'.length);
    if (slug === '' || slug === 'deportes' || vistos.has(slug)) continue;
    vistos.add(slug);
    salida.push({ slug, titulo: colapsar(marca.capturas[1] ?? '') });
  }
  if (salida.length === 0) roto();
  return salida;
}

const RE_TITULO_PAGINA = /<h1[^>]*id="page-title"[^>]*>([\s\S]*?)<\/h1>/;
const RE_TIPO = /field-name-field-equipamiento-tipo[^"]*"[^>]*>([\s\S]*?<\/div>)<\/div><\/div>/;
const RE_ITEM_TIPO = /<div class="field-item[^"]*">([\s\S]*?)<\/div>/g;
const RE_LINAJE = /<span class="lineage-item lineage-item-level-(\d+)">([^<]*)<\/span>/g;
const RE_GUIA_URBANA =
  /field-name-field-ubicacion-guia-urbana[^"]*"[^>]*>([\s\S]*?)(<\/div><\/div><\/div>|<div class="group-right)/;
const RE_ENLACE_GUIA = /<a[^>]+href="([^"]+)"/;
const RE_HORARIO =
  /field-name-field-equipamiento-horario[^"]*"[^>]*>([\s\S]*?)(<div class="field-collection-container|<div class="service-links|<\/article>)/;
const RE_DESCRIPCION =
  /field-name-field-equipamiento-descripcion[^"]*"[^>]*>([\s\S]*?)(<div class="field-collection-container|<div class="field field-name-|<div class="service-links|<\/article>)/;
const RE_ENLACE = /<a[^>]+href="([^"]+)"/g;
const RE_FRASE_RESERVA = /Lugar y forma de reserva:[^.]*\./;
const RE_RESERVA_OFICINAS = /en las oficinas/i;
const RE_RESERVA_ONLINE = /en l[íi]nea|online/i;

function campoRegex(campo: string): RegExp {
  return new RegExp(
    `<div class="field field-name-${campo}[^"]*"[^>]*>[\\s\\S]*?<div class="field-item[^"]*">([\\s\\S]*?)</div>`,
  );
}

const RE_TIPO_VIA = campoRegex('field-ubicacion-tipocalle');
const RE_CALLE = campoRegex('field-ubicacion-calle');
const RE_NUMERO = campoRegex('field-ubicacion-numero');
const RE_CP = campoRegex('field-ubicacion-codigo-postal');

function valorCampo(body: string, re: RegExp): string {
  const match = re.exec(body);
  return match === null ? '' : colapsar(match[1] ?? '');
}

function tipoDe(body: string): { tipo: string; rutaTipo: string } {
  const segmento = RE_TIPO.exec(body);
  if (segmento === null) return { tipo: '', rutaTipo: '' };
  const items = coincidencias(segmento[1] ?? '', RE_ITEM_TIPO);
  const ultimo = items[items.length - 1];
  if (ultimo === undefined) return { tipo: '', rutaTipo: '' };
  const ruta: string[] = [];
  for (const item of coincidencias(ultimo.capturas[0] ?? '', RE_LINAJE)) {
    if (Number.isNaN(Number(item.capturas[0]))) continue;
    ruta.push(colapsar(item.capturas[1] ?? ''));
  }
  const hoja = ruta[ruta.length - 1];
  if (hoja === undefined) return { tipo: '', rutaTipo: '' };
  return { tipo: hoja, rutaTipo: ruta.join(' › ') };
}

function coordenada(valor: string | null): number | null {
  if (valor === null || valor.trim() === '') return null;
  const numero = Number(valor);
  return Number.isFinite(numero) ? numero : null;
}

function coordenadas(href: string): { latitud: number | null; longitud: number | null } {
  if (!URL.canParse(href)) return { latitud: null, longitud: null };
  const url = new URL(href);
  const latitud = coordenada(url.searchParams.get('lat'));
  const longitud = coordenada(url.searchParams.get('lon'));
  if (latitud === null || longitud === null) return { latitud: null, longitud: null };
  return { latitud, longitud };
}

function componerDireccion(partes: {
  tipoVia: string;
  calle: string;
  numero: string;
  codigoPostal: string;
}): string {
  const direccion = [partes.tipoVia, partes.calle, partes.numero]
    .filter((parte) => parte !== '')
    .join(' ');
  if (direccion === '') return '';
  return partes.codigoPostal === '' ? direccion : `${direccion}, ${partes.codigoPostal}`;
}

export function parsearFicha(body: string, slug: string): FichaCruda {
  exigirPaginaCompleta(body);
  if (!body.includes('node-type-equipamientos')) roto();
  if (!body.includes('field-name-field-equipamiento-tipo')) roto();
  const tituloMatch = RE_TITULO_PAGINA.exec(body);
  const titulo = tituloMatch === null ? '' : colapsar(tituloMatch[1] ?? '');
  if (titulo === '') roto();
  const tipo = tipoDe(body);
  const tipoVia = valorCampo(body, RE_TIPO_VIA);
  const calle = valorCampo(body, RE_CALLE);
  const numero = valorCampo(body, RE_NUMERO);
  const codigoPostal = valorCampo(body, RE_CP);
  const ficha: FichaCruda = {
    slug,
    titulo,
    tipo: tipo.tipo,
    rutaTipo: tipo.rutaTipo,
    tipoVia,
    calle,
    numero,
    codigoPostal,
    direccion: componerDireccion({ tipoVia, calle, numero, codigoPostal }),
    urlGuia: '',
    latitud: null,
    longitud: null,
    horario: [],
    urlHorario: '',
    textoReserva: '',
    reservableEnLinea: null,
  };
  const guia = RE_GUIA_URBANA.exec(body);
  if (guia !== null) {
    const enlace = RE_ENLACE_GUIA.exec(guia[1] ?? '');
    if (enlace !== null) {
      const href = desescaparHTML(enlace[1] ?? '');
      ficha.urlGuia = href;
      const coords = coordenadas(href);
      ficha.latitud = coords.latitud;
      ficha.longitud = coords.longitud;
    }
  }
  const horario = RE_HORARIO.exec(body);
  if (horario !== null) {
    let contenido = horario[1] ?? '';
    const inicioItems = contenido.indexOf('<div class="field-items"');
    if (inicioItems >= 0) contenido = contenido.slice(inicioItems);
    ficha.horario = lineasRicas(contenido);
    for (const enlace of coincidencias(contenido, RE_ENLACE)) {
      const href = desescaparHTML(enlace.capturas[0] ?? '');
      if (!href.startsWith('http') && !href.startsWith('/')) continue;
      ficha.urlHorario = href.startsWith('/') ? `https://www.alicante.es${href}` : href;
      break;
    }
  }
  const descripcion = RE_DESCRIPCION.exec(body);
  if (descripcion !== null) {
    const frase = RE_FRASE_RESERVA.exec(colapsar(descripcion[1] ?? ''));
    if (frase !== null) {
      const oracion = frase[0];
      ficha.textoReserva = oracion;
      if (RE_RESERVA_OFICINAS.test(oracion)) ficha.reservableEnLinea = false;
      else if (RE_RESERVA_ONLINE.test(oracion)) ficha.reservableEnLinea = true;
    }
  }
  return ficha;
}

const RE_BLOQUE_NOTICIA = /<(h2|h3|li|p)\b[^>]*>|<\/(h2|h3|li|p)>/gi;
const RE_DIAS =
  /^((?:lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo)s?(?:\s+(?:y|a)\s+(?:lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo)s?)*)\b/i;
const RE_FRANJA = /(\d{1,2}):(\d{2})\s*h?\s*a\s*(\d{1,2}):(\d{2})/g;
const RE_CERRADA = /cerrad[oa]/i;
const RE_FECHA_EFECTIVA = /a partir del (\d{1,2}) de ([a-záéíóú]+)/i;
const MESES = new Map<string, number>([
  ['enero', 1],
  ['febrero', 2],
  ['marzo', 3],
  ['abril', 4],
  ['mayo', 5],
  ['junio', 6],
  ['julio', 7],
  ['agosto', 8],
  ['septiembre', 9],
  ['setiembre', 9],
  ['octubre', 10],
  ['noviembre', 11],
  ['diciembre', 12],
]);

const MESES_CORTOS = new Map<string, number>([
  ['ene', 1],
  ['feb', 2],
  ['mar', 3],
  ['abr', 4],
  ['may', 5],
  ['jun', 6],
  ['jul', 7],
  ['ago', 8],
  ['sept', 9],
  ['sep', 9],
  ['oct', 10],
  ['nov', 11],
  ['dic', 12],
]);

type Bloque = { tag: string; texto: string };

function bloquesNoticia(body: string): Bloque[] {
  const salida: Bloque[] = [];
  const pila: { tag: string; inicio: number }[] = [];
  for (const marca of coincidencias(body, RE_BLOQUE_NOTICIA)) {
    const entero = body.slice(marca.inicio, marca.fin);
    const cierre = entero.startsWith('</');
    const tag = (marca.capturas[cierre ? 1 : 0] ?? '').toLowerCase();
    if (tag === '') continue;
    if (!cierre) {
      pila.push({ tag, inicio: marca.fin });
      continue;
    }
    for (let j = pila.length - 1; j >= 0; j--) {
      const abierto = pila[j];
      if (abierto === undefined || abierto.tag !== tag) continue;
      const limpio = colapsar(body.slice(abierto.inicio, marca.inicio));
      if (limpio !== '') salida.push({ tag, texto: limpio });
      pila.length = j;
      break;
    }
  }
  return salida;
}

function resolverFechaEfectiva(dia: string, mes: string, sello: string): string {
  const numeroDia = Number.parseInt(dia, 10);
  if (Number.isNaN(numeroDia)) return '';
  const numeroMes = MESES.get(mes.toLowerCase());
  if (numeroMes === undefined) return '';
  const anio = sello.length < 4 ? '' : sello.slice(0, 4);
  if (anio === '') return '';
  return `${anio}-${String(numeroMes).padStart(2, '0')}-${String(numeroDia).padStart(2, '0')}`;
}

function entradasDeHoras(
  bloques: Bloque[],
  selloAnio: string,
): { entradas: EntradaHoras[]; ambiguas: string[] } {
  const entradas: EntradaHoras[] = [];
  const ambiguas: string[] = [];
  const marcadas = new Set<string>();
  const lineasSinFecha = new Set<string>();
  let instalacion = '';
  let espacio = '';
  let vigencia = '';
  for (const bloque of bloques) {
    switch (bloque.tag) {
      case 'h2':
        instalacion = bloque.texto.trim().replace(/:$/, '');
        espacio = '';
        vigencia = '';
        break;
      case 'h3':
        espacio = bloque.texto.trim().replace(/:$/, '');
        break;
      case 'p': {
        const fecha = RE_FECHA_EFECTIVA.exec(bloque.texto);
        if (fecha !== null) {
          vigencia = resolverFechaEfectiva(fecha[1] ?? '', fecha[2] ?? '', selloAnio);
          if (lineasSinFecha.has(instalacion) && !marcadas.has(instalacion)) {
            marcadas.add(instalacion);
            ambiguas.push(instalacion);
          }
        }
        break;
      }
      case 'li': {
        const entrada: EntradaHoras = {
          instalacion,
          espacio,
          dias: '',
          franjas: [],
          estado: '',
          literal: bloque.texto,
          entradaEnVigor: vigencia,
        };
        const dias = RE_DIAS.exec(bloque.texto);
        if (dias !== null) entrada.dias = dias[0];
        for (const marca of coincidencias(bloque.texto, RE_FRANJA)) {
          const capturas = marca.capturas;
          entrada.franjas.push(
            `${capturas[0] ?? ''}:${capturas[1] ?? ''}-${capturas[2] ?? ''}:${capturas[3] ?? ''}`,
          );
        }
        if (RE_CERRADA.test(bloque.texto)) entrada.estado = 'cerrada';
        if (entrada.dias !== '' || entrada.franjas.length > 0 || entrada.estado !== '') {
          if (vigencia === '') lineasSinFecha.add(instalacion);
          entradas.push(entrada);
        }
        break;
      }
      default:
        break;
    }
  }
  return { entradas, ambiguas };
}

const RE_CUERPO_NOTICIA =
  /field-name-field-noticia-contenido[^"]*"[^>]*>([\s\S]*?)<div class="service-links/;
const RE_PUBLICADO = /<meta property="og:updated_time" content="([^"]+)"/;
const RE_CAMBIADO =
  /views-field-changed[\s\S]*?<span class="field-content">([0-9]{2})\/([0-9]{2})\/([0-9]{4})<\/span>/;

export function parsearHorasNoticia(body: string): HorasNoticia {
  exigirPaginaCompleta(body);
  if (!body.includes('node-type-noticias')) roto();
  const tituloMatch = RE_TITULO_PAGINA.exec(body);
  const titulo = tituloMatch === null ? '' : colapsar(tituloMatch[1] ?? '');
  if (titulo === '') roto();
  const publicado = RE_PUBLICADO.exec(body);
  const publicadoEn = publicado === null ? '' : (publicado[1] ?? '');
  const cambiado = RE_CAMBIADO.exec(body);
  const actualizadoEn =
    cambiado === null ? '' : `${cambiado[3] ?? ''}-${cambiado[2] ?? ''}-${cambiado[1] ?? ''}`;
  const cuerpo = RE_CUERPO_NOTICIA.exec(body);
  if (cuerpo === null) roto();
  const { entradas, ambiguas } = entradasDeHoras(bloquesNoticia(cuerpo[1] ?? ''), publicadoEn);
  if (ambiguas.length > 0) roto();
  if (entradas.length === 0) roto();
  return { titulo, publicadoEn, actualizadoEn, entradas };
}

const DIAS_SEMANA =
  '(?:(?:lunes|martes|miércoles|miercoles|jueves|viernes|sábado|sabado|domingo)\\s+)?';
const RE_TEMPORADA = /Temporada de invierno\s+(\d{4}-\d{4})/i;
const RE_PREINSCRIPCION = new RegExp(
  `Preinscripción online\\s*:\\s*del\\s+${DIAS_SEMANA}(\\d{1,2})\\s+de\\s+([a-záéíóú]+)\\s+al\\s+${DIAS_SEMANA}(\\d{1,2})\\s+de\\s+([a-záéíóú]+)\\s+(\\d{4})`,
  'i',
);
const RE_SORTEO = new RegExp(
  `Sorteo\\s*:\\s*${DIAS_SEMANA}(\\d{1,2})\\s+de\\s+([a-záéíóú]+)\\s+(\\d{4})`,
  'i',
);
const RE_PAGO = new RegExp(
  `Pago\\s*:\\s*del\\s+${DIAS_SEMANA}(\\d{1,2})\\s+de\\s+([a-záéíóú]+)\\s+al\\s+${DIAS_SEMANA}(\\d{1,2})\\s+de\\s+([a-záéíóú]+)`,
  'i',
);
const RE_VACANTES_ADULTO = new RegExp(
  `Adulto\\s*:\\s*a partir del\\s+${DIAS_SEMANA}(\\d{1,2})\\s+de\\s+([a-záéíóú]+)\\s+(\\d{4})`,
  'i',
);
const RE_VACANTES_MENORES = new RegExp(
  `Menores\\s*:\\s*a partir del\\s+${DIAS_SEMANA}(\\d{1,2})\\s+de\\s+([a-záéíóú]+)\\s+(\\d{4})`,
  'i',
);
const RE_VERANO = /CALENDARIO DE VERANO\s+(\d{4})/i;
const RE_MATRICULA = new RegExp(
  `Matriculación online\\s*:\\s*desde el\\s+${DIAS_SEMANA}(\\d{1,2})\\s+de\\s+([a-záéíóú]+)`,
  'i',
);

function diaDe(dia: string, palabraMes: string, anioTexto: string): string {
  const numeroDia = Number.parseInt(dia, 10);
  if (Number.isNaN(numeroDia) || numeroDia < 1 || numeroDia > 31) return '';
  const nombreMes = palabraMes.trim().toLowerCase();
  const mes = MESES.get(nombreMes) ?? MESES_CORTOS.get(nombreMes);
  if (mes === undefined) return '';
  const anio = Number.parseInt(anioTexto, 10);
  if (Number.isNaN(anio) || anio < 2000 || anio > 2100) return '';
  const fecha = new Date(Date.UTC(anio, mes - 1, numeroDia));
  if (fecha.getUTCDate() !== numeroDia || fecha.getUTCMonth() !== mes - 1) return '';
  return `${anio}-${String(mes).padStart(2, '0')}-${String(numeroDia).padStart(2, '0')}`;
}

const RE_CUERPO_CONTENIDOS = /field-name-body[^"]*"[^>]*>([\s\S]*?)<\/div><\/div><\/div>/;

export function parsearActividades(body: string): CalendarioActividades {
  exigirPaginaCompleta(body);
  if (!body.includes('node-type-contenidos')) roto();
  const cuerpo = RE_CUERPO_CONTENIDOS.exec(body);
  if (cuerpo === null) roto();
  const textoPlano = colapsar(lineasRicas(cuerpo[1] ?? '').join(' '));
  const temporadaMatch = RE_TEMPORADA.exec(textoPlano);
  const temporada = temporadaMatch === null ? '' : (temporadaMatch[1] ?? '');
  if (temporada === '') roto();
  const anioTemporada = temporada.slice(0, 4);
  const ventanas: VentanaCalendario[] = [];
  const anadir = (
    tipo: string,
    titulo: string,
    para: string[],
    desde: string,
    hasta: string,
    literal: string,
  ) => {
    ventanas.push({
      tipo,
      titulo,
      para,
      desde,
      hasta,
      temporada,
      texto: colapsar(literal),
    });
  };
  const preinscripcion = RE_PREINSCRIPCION.exec(textoPlano);
  if (preinscripcion !== null) {
    anadir(
      'preinscripcion',
      'Preinscripción online',
      [],
      diaDe(preinscripcion[1] ?? '', preinscripcion[2] ?? '', preinscripcion[5] ?? ''),
      diaDe(preinscripcion[3] ?? '', preinscripcion[4] ?? '', preinscripcion[5] ?? ''),
      preinscripcion[0],
    );
  }
  const sorteo = RE_SORTEO.exec(textoPlano);
  if (sorteo !== null) {
    const dia = diaDe(sorteo[1] ?? '', sorteo[2] ?? '', sorteo[3] ?? '');
    anadir('sorteo', 'Sorteo', [], dia, dia, sorteo[0]);
  }
  const pago = RE_PAGO.exec(textoPlano);
  if (pago !== null) {
    anadir(
      'pago',
      'Pago',
      [],
      diaDe(pago[1] ?? '', pago[2] ?? '', anioTemporada),
      diaDe(pago[3] ?? '', pago[4] ?? '', anioTemporada),
      pago[0],
    );
  }
  const vacantesAdulto = RE_VACANTES_ADULTO.exec(textoPlano);
  if (vacantesAdulto !== null) {
    anadir(
      'vacantes',
      'Vacantes online: adulto',
      ['personas'],
      diaDe(vacantesAdulto[1] ?? '', vacantesAdulto[2] ?? '', vacantesAdulto[3] ?? ''),
      '',
      vacantesAdulto[0],
    );
  }
  const vacantesMenores = RE_VACANTES_MENORES.exec(textoPlano);
  if (vacantesMenores !== null) {
    anadir(
      'vacantes',
      'Vacantes online: menores',
      ['menores'],
      diaDe(vacantesMenores[1] ?? '', vacantesMenores[2] ?? '', vacantesMenores[3] ?? ''),
      '',
      vacantesMenores[0],
    );
  }
  const verano = RE_VERANO.exec(textoPlano);
  if (verano !== null) {
    const anio = verano[1] ?? '';
    const matricula = RE_MATRICULA.exec(textoPlano);
    if (matricula !== null) {
      ventanas.push({
        tipo: 'matriculacion',
        titulo: `Matriculación online (verano ${anio})`,
        para: [],
        desde: diaDe(matricula[1] ?? '', matricula[2] ?? '', anio),
        hasta: '',
        temporada: anio,
        texto: colapsar(matricula[0]),
      });
    }
  }
  if (ventanas.length === 0) roto();
  return { temporada, ventanas };
}

const RE_TITULO_FILA = /views-field-title[\s\S]*?<a href="([^"]+)"[^>]*>([^<]+)<\/a>/;
const RE_PLAZO_FILA =
  /views-field-field-tramite-plazo[\s\S]*?<div class="field-content">([\s\S]*?)<\/div>/;
const RE_RANGO_PLAZO =
  /De\s+(\d{1,2})\s+([a-záéíóú]+)\s+(\d{4})\s+hasta\s+(\d{1,2})\s+([a-záéíóú]+)\s+(\d{4})/i;

function audienciaDe(titulo: string): string[] {
  const plegado = titulo.toLowerCase();
  const salida: string[] = [];
  if (plegado.includes('entidad') || plegado.includes('equipo') || plegado.includes('club')) {
    salida.push('entidades');
  }
  if (plegado.includes('menor') || plegado.includes('escolar')) salida.push('menores');
  return salida;
}

function parsearTramitesLista(body: string): FilaTramite[] {
  exigirPaginaCompleta(body);
  const partes = body.split('views-row-inner');
  if (partes.length < 2) roto();
  const salida: FilaTramite[] = [];
  for (const segmento of partes.slice(1)) {
    const tituloMatch = RE_TITULO_FILA.exec(segmento);
    if (tituloMatch === null) continue;
    const titulo = colapsar(tituloMatch[2] ?? '');
    const fila: FilaTramite = {
      titulo,
      url: absoluta(tituloMatch[1] ?? ''),
      plazo: '',
      desde: '',
      hasta: '',
      para: audienciaDe(titulo),
    };
    const plazoMatch = RE_PLAZO_FILA.exec(segmento);
    if (plazoMatch !== null) {
      fila.plazo = colapsar(plazoMatch[1] ?? '');
      const rango = RE_RANGO_PLAZO.exec(fila.plazo);
      if (rango !== null) {
        fila.desde = diaDe(rango[1] ?? '', rango[2] ?? '', rango[3] ?? '');
        fila.hasta = diaDe(rango[4] ?? '', rango[5] ?? '', rango[6] ?? '');
      }
    }
    salida.push(fila);
  }
  if (salida.length === 0) roto();
  return salida;
}

export function parsearTramitesCalendario(body: string): FilaTramite[] {
  exigirPaginaCompleta(body);
  const filas = parsearTramitesLista(body).filter((fila) => fila.plazo !== '');
  if (filas.length === 0) roto();
  return filas.sort((a, b) => {
    if (a.desde !== b.desde) return a.desde < b.desde ? -1 : 1;
    if (a.titulo === b.titulo) return 0;
    return a.titulo < b.titulo ? -1 : 1;
  });
}
