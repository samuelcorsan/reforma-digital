// Parseo de las páginas de dinero del Ayuntamiento de Alicante: port de
// internal/source/{tributos,sede,transparencia}/parse.go de alicante-cli
// (https://github.com/aam9063/alicante-cli, MIT, v0.2.0, commit d94f25c). Una página que
// deja de encajar con la forma capturada, o que llega incompleta, lanza un error de «la web
// del Ayuntamiento ha cambiado»; nunca devuelve una lista más corta que parezca un dato.
import { SourceError } from '@reforma-digital/mcp/comun';
import { desescaparHTML } from './html';
import { coincidencias, texto } from './parseo';
import { fechaValida } from './validacion';
import type {
  AmbitoInhabil,
  DiaInhabil,
  DocumentoPresupuesto,
  PeriodoTributo,
} from './dinero-tipos';

export const MENSAJE_CAMBIADO_TRIBUTOS =
  'La web del Ayuntamiento ha cambiado: la página «Calendario del contribuyente» ya no responde como antes.';
export const MENSAJE_CAMBIADO_HABILES =
  'La web del Ayuntamiento ha cambiado: el calendario de días inhábiles ya no responde como antes.';
export const MENSAJE_CAMBIADO_TRANSPARENCIA =
  'La web del Ayuntamiento ha cambiado: el portal de gobierno abierto ya no responde como antes.';

export type EntradaListadoPresupuesto = {
  titulo: string;
  url: string;
  ejercicio: number;
};

export type CalendarioTributario = {
  regla: string;
  actualizado: string | null;
  periodos: PeriodoTributo[];
};

export type CalendarioInhabiles = {
  anios: number[];
  dias: DiaInhabil[];
};

export type PaginaEjercicio = {
  documentos: DocumentoPresupuesto[];
  actualizado: string | null;
};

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
  ['octubre', 10],
  ['noviembre', 11],
  ['diciembre', 12],
]);

function errorCambiado(mensaje: string, detalle: string): SourceError {
  const error = new SourceError(mensaje);
  error.cause = detalle;
  return error;
}

function exigirHtmlCompleto(body: string, mensaje: string): void {
  if (!/<\/html\s*>/i.test(body)) {
    throw errorCambiado(mensaje, 'la página HTML llega incompleta: no termina en </html>');
  }
}

function colapsar(valor: string): string {
  return texto(valor).replace(/\s+/g, ' ').trim();
}

function dosDigitos(valor: number): string {
  return String(valor).padStart(2, '0');
}

function fechaDeProsa(dia: string, mes: string, anio: string): string | null {
  const numeroMes = MESES.get(mes.trim().toLowerCase());
  if (numeroMes === undefined) return null;
  const numeroDia = Number(dia.trim());
  const numeroAnio = Number(anio.trim());
  if (!Number.isInteger(numeroDia) || !Number.isInteger(numeroAnio)) return null;
  const iso = `${String(numeroAnio).padStart(4, '0')}-${dosDigitos(numeroMes)}-${dosDigitos(numeroDia)}`;
  return fechaValida(iso) === null ? null : iso;
}

function fechaEspaniola(valor: string): string | null {
  const m = /^(\d{1,2}) de ([a-záéíóúüñ]+) de (\d{4})$/i.exec(valor.trim());
  if (m === null) return null;
  const dia = m[1];
  const mes = m[2];
  const anio = m[3];
  if (dia === undefined || mes === undefined || anio === undefined) return null;
  return fechaDeProsa(dia, mes, anio);
}

function selloCET(dia: string, mes: string, anio: string): string {
  return `${anio}-${mes}-${dia}T00:00:00+01:00`;
}

function plegar(letra: string): string {
  switch (letra) {
    case 'á':
      return 'a';
    case 'é':
      return 'e';
    case 'í':
      return 'i';
    case 'ó':
      return 'o';
    case 'ú':
      return 'u';
    case 'ñ':
      return 'n';
    case 'ü':
      return 'u';
    case 'ç':
      return 'c';
    default:
      return letra;
  }
}

function slug(valor: string): string {
  let salida = '';
  let guion = true;
  for (const original of valor.toLowerCase()) {
    const caracter = plegar(original);
    if (/[\p{L}\p{Nd}]/u.test(caracter)) {
      salida += caracter;
      guion = false;
    } else if (!guion) {
      salida += '-';
      guion = true;
    }
  }
  return salida.replace(/^-+|-+$/g, '');
}

const TABLA_TRIBUTARIA = /<table[^>]*summary="Calendario tributario"[^>]*>([\s\S]*?)<\/table>/;
const CUERPO_TABLA = /<tbody>([\s\S]*?)<\/tbody>/;
const FILA_TABLA = /<tr[^>]*>([\s\S]*?)<\/tr>/g;
const CELDA_TABLA = /<td[^>]*>([\s\S]*?)<\/td>/g;
const REGLA_TRASLADO = /Cuando coincida[^<]*se trasladará al día hábil posterior\.?/;
const ACTUALIZADO = /Última actualización:\s*(?:<[^>]*>|\s|&nbsp;)*?(\d{2})\/(\d{2})\/(\d{4})/;
const CABECERA_ESPECIAL = /<h2>Sistemas especiales de pago[^<]*<\/h2>/;
const LISTA_ESPECIAL = /<ul>([\s\S]*?)<\/ul>/;
const ITEM_ESPECIAL = /<li[^>]*>([\s\S]*?)<\/li>/g;
const PERIODO_TRIBUTO = /Del (\d{1,2}) de ([a-z]+) al (\d{1,2}) de ([a-z]+)/i;
const CARGO_TRIBUTO = /fecha de cargo ser[áa] el (\d{1,2}) de ([a-z]+)/i;
const PLAZO_ESPECIAL = /Plazo (\w+):\s*el (\d{1,2}) de ([a-z]+)/i;

function fechaPublicada(dia: string, mes: string, anio: number): string | null {
  return fechaDeProsa(dia, mes, String(anio));
}

function parsearFilaTributo(
  tributo: string,
  fechas: string,
  anio: number,
  mensaje: string,
): PeriodoTributo {
  const id = `tributos-${slug(tributo)}-${anio}`;
  let desde: string | null = null;
  let hasta: string | null = null;
  let fechaCargo: string | null = null;
  const periodo = PERIODO_TRIBUTO.exec(fechas);
  if (periodo !== null) {
    const [diaDesde, mesDesde, diaHasta, mesHasta] = [
      periodo[1],
      periodo[2],
      periodo[3],
      periodo[4],
    ];
    if (
      diaDesde === undefined ||
      mesDesde === undefined ||
      diaHasta === undefined ||
      mesHasta === undefined
    ) {
      throw errorCambiado(mensaje, 'la fecha del periodo es ilegible');
    }
    desde = fechaPublicada(diaDesde, mesDesde, anio);
    hasta = fechaPublicada(diaHasta, mesHasta, anio);
    if (desde === null || hasta === null) {
      throw errorCambiado(
        mensaje,
        `la fecha del periodo de ${JSON.stringify(tributo)} es ilegible`,
      );
    }
  }
  const cargo = CARGO_TRIBUTO.exec(fechas);
  if (cargo !== null) {
    const dia = cargo[1];
    const mes = cargo[2];
    if (dia === undefined || mes === undefined) {
      throw errorCambiado(mensaje, 'la fecha de cargo es ilegible');
    }
    fechaCargo = fechaPublicada(dia, mes, anio);
    if (fechaCargo === null) {
      throw errorCambiado(mensaje, `la fecha de cargo de ${JSON.stringify(tributo)} es ilegible`);
    }
  }
  if (desde === null && fechaCargo === null) {
    throw errorCambiado(
      mensaje,
      `la fila de ${JSON.stringify(tributo)} ya no publica periodo ni fecha de cargo`,
    );
  }
  return { id, tributo, desde, hasta, fecha_cargo: fechaCargo, nota_regla: null };
}

export function parsearTributos(body: string, anio: number): CalendarioTributario {
  const mensaje = MENSAJE_CAMBIADO_TRIBUTOS;
  exigirHtmlCompleto(body, mensaje);
  let regla = '';
  const reglaMatch = REGLA_TRASLADO.exec(body);
  if (reglaMatch !== null) regla = colapsar(reglaMatch[0]);
  let actualizado: string | null = null;
  const actualizadoMatch = ACTUALIZADO.exec(body);
  if (actualizadoMatch !== null) {
    const dia = actualizadoMatch[1];
    const mes = actualizadoMatch[2];
    const anioSello = actualizadoMatch[3];
    if (dia !== undefined && mes !== undefined && anioSello !== undefined) {
      actualizado = selloCET(dia, mes, anioSello);
    }
  }
  const tabla = TABLA_TRIBUTARIA.exec(body);
  if (tabla === null) {
    throw errorCambiado(mensaje, 'la página no lleva la tabla «Calendario tributario»');
  }
  const cuerpo = tabla[1] === undefined ? null : CUERPO_TABLA.exec(tabla[1]);
  if (cuerpo === null || cuerpo[1] === undefined) {
    throw errorCambiado(mensaje, 'la tabla «Calendario tributario» no lleva cuerpo de filas');
  }
  const filas = coincidencias(cuerpo[1], FILA_TABLA);
  if (filas.length === 0) {
    throw errorCambiado(mensaje, 'la tabla «Calendario tributario» no lleva filas');
  }
  const periodos: PeriodoTributo[] = [];
  for (const fila of filas) {
    const contenido = fila.capturas[0];
    if (contenido === undefined) throw errorCambiado(mensaje, 'fila ilegible');
    const celdas = coincidencias(contenido, CELDA_TABLA);
    if (celdas.length !== 2) {
      throw errorCambiado(mensaje, 'la fila de la tabla no lleva las dos celdas publicadas');
    }
    const tributo = colapsar(celdas[0]?.capturas[0] ?? '');
    const fechas = colapsar(celdas[1]?.capturas[0] ?? '');
    if (tributo === '') {
      throw errorCambiado(mensaje, 'la fila de la tabla no lleva el nombre del tributo');
    }
    periodos.push(parsearFilaTributo(tributo, fechas, anio, mensaje));
  }
  const cabecera = CABECERA_ESPECIAL.exec(body);
  if (cabecera !== null) {
    const resto = body.slice(cabecera.index + cabecera[0].length);
    const fin = resto.indexOf('</div></div></div>');
    const trozo = fin >= 0 ? resto.slice(0, fin) : resto;
    const lista = LISTA_ESPECIAL.exec(trozo);
    if (lista === null || lista[1] === undefined) {
      throw errorCambiado(mensaje, 'la sección de sistemas especiales no lleva su lista');
    }
    const items = coincidencias(lista[1], ITEM_ESPECIAL);
    if (items.length === 0) {
      throw errorCambiado(mensaje, 'la sección de sistemas especiales lleva una lista vacía');
    }
    const titulo = colapsar(cabecera[0]);
    for (const item of items) {
      const contenido = colapsar(item.capturas[0] ?? '');
      const plazo = PLAZO_ESPECIAL.exec(contenido);
      if (plazo === null) {
        throw errorCambiado(mensaje, 'un plazo del fraccionamiento no tiene la forma capturada');
      }
      const mes = plazo[1];
      const dia = plazo[2];
      const mesCargo = plazo[3];
      if (mes === undefined || dia === undefined || mesCargo === undefined) {
        throw errorCambiado(mensaje, 'un plazo del fraccionamiento es ilegible');
      }
      const fechaCargo = fechaPublicada(dia, mesCargo, anio);
      if (fechaCargo === null) {
        throw errorCambiado(mensaje, 'la fecha de cargo del plazo es ilegible');
      }
      const tributo = `${titulo} (fraccionamiento, ${mes})`;
      periodos.push({
        id: `tributos-${slug(tributo)}-${anio}`,
        tributo,
        desde: null,
        hasta: null,
        fecha_cargo: fechaCargo,
        nota_regla: null,
      });
    }
  }
  return { regla, actualizado, periodos };
}

const SECCION_ANIO = /<h[23][^>]*>\s*a[ñn]o\s+(20\d{2})\s*<\/h[23]>/gis;
const ENTRADA_INHABIL = /<li[^>]*>\s*<strong[^>]*>([^<]+)<\/strong>\s*:\s*(.*?)\s*<\/li>/gis;
const INICIO_ENTRADA = /<li[^>]*>\s*<strong[^>]*>/gis;

function ambitoDe(nombre: string): AmbitoInhabil | null {
  const lower = nombre.toLowerCase();
  if (lower.includes('fiesta comunidad')) return 'autonomico';
  if (lower.includes('fiesta local')) return 'local';
  return null;
}

export function parsearInhabiles(body: string): CalendarioInhabiles {
  const mensaje = MENSAJE_CAMBIADO_HABILES;
  exigirHtmlCompleto(body, mensaje);
  const secciones = coincidencias(body, SECCION_ANIO);
  if (secciones.length === 0) {
    throw errorCambiado(mensaje, 'la página no declara ningún año de calendario');
  }
  const anios: number[] = [];
  const dias: DiaInhabil[] = [];
  const publicados = new Set<number>();
  for (const [indice, seccion] of secciones.entries()) {
    const captura = seccion.capturas[0];
    if (captura === undefined) throw errorCambiado(mensaje, 'el año de la sección es ilegible');
    const anio = Number(captura);
    if (!Number.isInteger(anio)) {
      throw errorCambiado(mensaje, `el año de la sección no se pudo leer: ${captura}`);
    }
    if (publicados.has(anio)) {
      throw errorCambiado(mensaje, `el año ${anio} aparece dos veces en la página`);
    }
    publicados.add(anio);
    const siguiente = secciones[indice + 1];
    const fin = siguiente === undefined ? body.length : siguiente.inicio;
    const trozo = body.slice(seccion.fin, fin);
    const inicios = coincidencias(trozo, INICIO_ENTRADA).length;
    const entradas = coincidencias(trozo, ENTRADA_INHABIL);
    const vistas = new Set<string>();
    for (const entrada of entradas) {
      const fechaCruda = desescaparHTML(entrada.capturas[0] ?? '');
      const nombre = colapsar(entrada.capturas[1] ?? '');
      const fecha = fechaEspaniola(fechaCruda);
      if (fecha === null) {
        throw errorCambiado(mensaje, `la fecha de un día listado no se pudo leer: ${fechaCruda}`);
      }
      if (Number(fecha.slice(0, 4)) !== anio) {
        throw errorCambiado(mensaje, `la fecha ${fecha} no pertenece a la sección del año ${anio}`);
      }
      if (vistas.has(fecha)) {
        throw errorCambiado(mensaje, `la fecha ${fecha} aparece dos veces en el año ${anio}`);
      }
      vistas.add(fecha);
      if (nombre === '') {
        throw errorCambiado(mensaje, `el día ${fecha} no tiene nombre`);
      }
      dias.push({ id: `inhabil-${fecha}`, fecha, ambito: ambitoDe(nombre), nombre });
    }
    if (inicios > entradas.length) {
      throw errorCambiado(
        mensaje,
        `la sección del año ${anio} lista ${inicios} entradas y solo ${entradas.length} se pudieron leer`,
      );
    }
    if (entradas.length === 0) {
      throw errorCambiado(mensaje, `la sección del año ${anio} no lista ningún día`);
    }
    anios.push(anio);
  }
  anios.sort((a, b) => a - b);
  dias.sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0));
  return { anios, dias };
}

const ENLACE_LISTADO =
  /field-name-field-itemtransparencia-(?:enlace|doc)[\s\S]*?<a href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g;
const ANIO_EJERCICIO = /para ejercicio (\d{4})/;
const CUALQUIER_ANIO = /\b(20\d{2})\b/;
const FECHA_TITULO = /\b(\d{1,2})\/(\d{2})\/(\d{4})\b/;
const BLOQUE_DOCUMENTACION = /view-documentos-relacionados/;
const TITULO_ORGANISMO = /<h2[^>]*>([\s\S]*?)<\/h2>/g;
const ENLACE_DOCUMENTO = /<a href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g;
const PARRAFO_INTRO = /field-name-body[\s\S]*?<p>([\s\S]*?)<\/p>/;
const APROBACION = /aprobado[^.]{0,120}?de fecha (\d{1,2}) de ([a-záéíóúüñ]+) de (\d{4})/i;
const PUBLICACION_BOP =
  /publicado en el Boletín Oficial de la Provincia de Alicante el (\d{1,2}) de ([a-záéíóúüñ]+) de (\d{4})/i;

function anioDeFila(titulo: string): number | null {
  const explicito = ANIO_EJERCICIO.exec(titulo);
  if (explicito !== null) {
    const anio = explicito[1];
    return anio === undefined ? null : Number(anio);
  }
  const cualquiera = CUALQUIER_ANIO.exec(titulo);
  if (cualquiera !== null) {
    const anio = cualquiera[1];
    return anio === undefined ? null : Number(anio);
  }
  return null;
}

function parsearEnlaces(body: string, contexto: string): EntradaListadoPresupuesto[] {
  exigirHtmlCompleto(body, MENSAJE_CAMBIADO_TRANSPARENCIA);
  const enlaces = coincidencias(body, ENLACE_LISTADO);
  if (enlaces.length === 0) {
    throw errorCambiado(
      MENSAJE_CAMBIADO_TRANSPARENCIA,
      `${contexto} ya no lleva ninguna fila de enlace`,
    );
  }
  const entradas: EntradaListadoPresupuesto[] = [];
  for (const [indice, enlace] of enlaces.entries()) {
    const url = enlace.capturas[0] ?? '';
    const titulo = colapsar(enlace.capturas[1] ?? '');
    if (url === '' || titulo === '') {
      throw errorCambiado(
        MENSAJE_CAMBIADO_TRANSPARENCIA,
        `${contexto}: la fila ${indice + 1} no publica título y enlace`,
      );
    }
    const ejercicio = anioDeFila(titulo);
    if (ejercicio === null) {
      throw errorCambiado(
        MENSAJE_CAMBIADO_TRANSPARENCIA,
        `${contexto}: la fila ${JSON.stringify(titulo)} no publica el ejercicio`,
      );
    }
    entradas.push({ titulo, url, ejercicio });
  }
  return entradas;
}

export function parsearListadoPresupuestos(body: string): EntradaListadoPresupuesto[] {
  return parsearEnlaces(body, 'la página de presupuestos');
}

export function elegirPaginaEjercicio(
  entradas: EntradaListadoPresupuesto[],
  ejercicio: number,
): string {
  const candidatas = entradas.filter((entrada) => entrada.ejercicio === ejercicio);
  if (candidatas.length === 0) return '';
  const documentos = candidatas.filter(
    (entrada) => !entrada.titulo.toLowerCase().includes('formato reutilizable'),
  );
  const conjunto = documentos.length === 0 ? candidatas : documentos;
  const definitiva = conjunto.find((entrada) => entrada.titulo.includes('(Aprobación Definitiva)'));
  if (definitiva !== undefined) return definitiva.url;
  const noInicial = conjunto.find((entrada) => !entrada.titulo.includes('(Aprobación Inicial)'));
  if (noInicial !== undefined) return noInicial.url;
  const primera = conjunto[0];
  return primera === undefined ? '' : primera.url;
}

function tipoDeDocumento(titulo: string): 'presupuesto' | 'liquidacion' {
  const lower = titulo.toLowerCase().replaceAll('ó', 'o');
  return lower.includes('liquidacion') ? 'liquidacion' : 'presupuesto';
}

function documentoModificacion(
  entrada: EntradaListadoPresupuesto,
  ejercicio: number,
): DocumentoPresupuesto {
  let publicadoEn: string | null = null;
  const fecha = FECHA_TITULO.exec(entrada.titulo);
  if (fecha !== null) {
    const dia = fecha[1];
    const mes = fecha[2];
    const anio = fecha[3];
    if (dia !== undefined && mes !== undefined && anio !== undefined) {
      publicadoEn = `${anio}-${mes}-${dia.padStart(2, '0')}`;
    }
  }
  return {
    id: `budget-${ejercicio}-modificacion-${slug(entrada.titulo)}`,
    tipo: 'modificacion',
    anio: ejercicio,
    organismo: '',
    titulo: entrada.titulo,
    url: entrada.url,
    aprobado_en: null,
    publicado_en: publicadoEn,
  };
}

export function parsearModificaciones(body: string, ejercicio: number): DocumentoPresupuesto[] {
  const entradas = parsearEnlaces(body, 'la página de modificaciones');
  return entradas
    .filter((entrada) => entrada.ejercicio === ejercicio)
    .map((entrada) => documentoModificacion(entrada, ejercicio));
}

function resolverUrl(href: string, base: string): string {
  if (href.includes('://')) return href;
  try {
    return new URL(href, base).toString();
  } catch {
    return href;
  }
}

function fechaDeIntroduccion(
  dia: string | undefined,
  mes: string | undefined,
  anio: string | undefined,
  detalle: string,
): string {
  if (dia === undefined || mes === undefined || anio === undefined) {
    throw errorCambiado(MENSAJE_CAMBIADO_TRANSPARENCIA, detalle);
  }
  const fecha = fechaDeProsa(dia, mes, anio);
  if (fecha === null) {
    throw errorCambiado(MENSAJE_CAMBIADO_TRANSPARENCIA, detalle);
  }
  return fecha;
}

export function parsearPaginaEjercicio(
  body: string,
  pageURL: string,
  ejercicio: number,
): PaginaEjercicio {
  const mensaje = MENSAJE_CAMBIADO_TRANSPARENCIA;
  exigirHtmlCompleto(body, mensaje);
  const bloqueOrigen = BLOQUE_DOCUMENTACION.exec(body);
  if (bloqueOrigen === null) {
    throw errorCambiado(mensaje, 'la página del ejercicio no lleva su bloque de documentación');
  }
  const resto = body.slice(bloqueOrigen.index + bloqueOrigen[0].length);
  const finBloque = resto.indexOf('</fieldset>');
  const bloque = finBloque >= 0 ? resto.slice(0, finBloque) : resto;
  const organismos = coincidencias(bloque, TITULO_ORGANISMO);
  if (organismos.length === 0) {
    throw errorCambiado(mensaje, 'el bloque de documentación no lleva secciones con organismo');
  }
  const documentos: DocumentoPresupuesto[] = [];
  for (const [indice, organismo] of organismos.entries()) {
    const nombre = colapsar(organismo.capturas[0] ?? '');
    const siguiente = organismos[indice + 1];
    const tramo = bloque.slice(
      organismo.fin,
      siguiente === undefined ? bloque.length : siguiente.inicio,
    );
    const enlaces = coincidencias(tramo, ENLACE_DOCUMENTO);
    if (enlaces.length === 0) {
      throw errorCambiado(mensaje, `la sección ${JSON.stringify(nombre)} no lleva documentos`);
    }
    for (const enlace of enlaces) {
      const url = enlace.capturas[0] ?? '';
      const titulo = colapsar(enlace.capturas[1] ?? '');
      if (url === '' || titulo === '') {
        throw errorCambiado(mensaje, `la sección ${JSON.stringify(nombre)} lleva un enlace vacío`);
      }
      const tipo = tipoDeDocumento(titulo);
      documentos.push({
        id: `budget-${ejercicio}-${slug(nombre)}-${slug(titulo)}`,
        tipo,
        anio: ejercicio,
        organismo: nombre,
        titulo,
        url: resolverUrl(url, pageURL),
        aprobado_en: null,
        publicado_en: null,
      });
    }
  }
  const intro = PARRAFO_INTRO.exec(body);
  if (intro === null) {
    throw errorCambiado(mensaje, 'la página del ejercicio no lleva su párrafo de introducción');
  }
  const textoIntro = colapsar(intro[1] ?? '');
  const aprobacion = APROBACION.exec(textoIntro);
  if (aprobacion === null) {
    throw errorCambiado(mensaje, 'la página del ejercicio no publica la fecha de aprobación');
  }
  const aprobado = fechaDeIntroduccion(
    aprobacion[1],
    aprobacion[2],
    aprobacion[3],
    'la fecha de aprobación del ejercicio ya no es legible',
  );
  let publicado: string | null = null;
  const bop = PUBLICACION_BOP.exec(textoIntro);
  if (bop !== null) {
    publicado = fechaDeIntroduccion(
      bop[1],
      bop[2],
      bop[3],
      'la fecha de publicación en el BOP ya no es legible',
    );
  }
  for (const documento of documentos) {
    if (documento.organismo.toLowerCase().includes('ayuntamiento')) {
      documento.aprobado_en = aprobado;
      documento.publicado_en = publicado;
    }
  }
  let actualizado: string | null = null;
  const sello = ACTUALIZADO.exec(body);
  if (sello !== null) {
    const dia = sello[1];
    const mes = sello[2];
    const anio = sello[3];
    if (dia !== undefined && mes !== undefined && anio !== undefined) {
      actualizado = selloCET(dia, mes, anio);
    }
  }
  return { documentos, actualizado };
}
