// Parseo de las dos páginas de actualidad del portal: port de
// internal/source/web/parse_news.go y parse_agenda.go de alicante-cli (commit d94f25c). Una
// página que deja de encajar con la forma capturada lanza un error de «la web del Ayuntamiento
// ha cambiado»; nunca devuelve una lista más corta que parezca un dato.
import { SourceError } from '@reforma-digital/mcp/comun';
import { desescaparHTML } from './html';
import { absoluta, coincidencias, texto } from './parseo';
import type { Evento, Noticia } from './actualidad-tipos';

export const MENSAJE_CAMBIADO_ACTUALIDAD =
  'La web del Ayuntamiento ha cambiado: las noticias y la agenda del portal ya no responden como antes.';

const FILA_INICIO = /<div class="views-row views-row-\d+ views-row-(?:odd|even)[^"]*">/g;
const FILA_INTERIOR = /views-row-inner/;
const NOTICIA_TITULO = /<h2><a href="([^"]+)"[^>]*>([\s\S]*?)<\/a><\/h2>/;
const NOTICIA_ENTRADILLA = /<p class="field-content">([\s\S]*?)<\/p>/;
const NOTICIA_PUBLICADA =
  /fecha_publicacion">[^<]*Publicada el\s*([0-9]{1,2}) ([A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+) ([0-9]{4})/i;
const PAGINADOR_ULTIMA = /class="pager-last[^"]*"><a[^>]*href="[^"]*page=([0-9]+)"/;

const BLOQUE_AGENDA = /id="block-views-agenda-block-agenda-(hoy|semana|mes)"/g;
const CATEGORIA = /<h2>([^<]+)<\/h2>/g;
const FICHA_EVENTO = /<div\s+about="([^"]+)"[^>]*id="node-agenda-[0-9]+/;
const EVENTO_TITULO = /<h3><a href="[^"]*"[^>]*>([\s\S]*?)<\/a><\/h3>/;
const EVENTO_DESCRIPCION =
  /field-name-field-agenda-descripcion[\s\S]*?<div class="field-item[^"]*">([\s\S]*?)<\/div>/;
const EVENTO_HORA_INICIO =
  /field-name-field-agenda-hora-inicio[\s\S]*?<div class="field-item[^"]*">([\s\S]*?)<\/div>/;
const EVENTO_HORA_FIN =
  /field-name-field-agenda-hora-fin[\s\S]*?<div class="field-item[^"]*">([\s\S]*?)<\/div>/;
const EVENTO_INICIO = /date-display-start"[^>]*content="([^"]+)"/;
const EVENTO_FIN = /date-display-end"[^>]*content="([^"]+)"/;
const EVENTO_DIA_UNICO = /date-display-single"[^>]*content="([^"]+)"/;

const MESES = new Map<string, number>([
  ['ene', 1],
  ['feb', 2],
  ['mar', 3],
  ['abr', 4],
  ['may', 5],
  ['jun', 6],
  ['jul', 7],
  ['ago', 8],
  ['sep', 9],
  ['oct', 10],
  ['nov', 11],
  ['dic', 12],
]);

const RFC3339 =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:Z|[+-](\d{2}):(\d{2}))$/;

const FORMATO_MADRID = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Madrid',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

function fechaDelMesValida(anio: number, mes: number, dia: number): boolean {
  if (mes < 1 || mes > 12 || dia < 1) return false;
  const bisiesto = (anio % 4 === 0 && anio % 100 !== 0) || anio % 400 === 0;
  const diasMes = [31, bisiesto ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const cupo = diasMes[mes - 1];
  return cupo !== undefined && dia <= cupo;
}

// La fecha de publicación que publica el portal es un día, no un instante: se escribe como
// medianoche en la zona en la que sirve el sitio (Madrid), igual que proseDate de Go.
function offsetMadridMinutos(instante: number): number {
  const partes = FORMATO_MADRID.formatToParts(new Date(instante));
  const valor = (tipo: string): number => {
    const parte = partes.find((candidata) => candidata.type === tipo);
    if (parte === undefined) {
      throw new Error(`no se pudo leer la parte ${tipo} de la fecha de Madrid`);
    }
    return Number(parte.value);
  };
  const comoUtc = Date.UTC(
    valor('year'),
    valor('month') - 1,
    valor('day'),
    valor('hour'),
    valor('minute'),
    valor('second'),
  );
  return Math.round((comoUtc - instante) / 60000);
}

function medianocheMadrid(anio: number, mes: number, dia: number): string {
  const objetivo = Date.UTC(anio, mes - 1, dia);
  let instante = objetivo;
  for (let intento = 0; intento < 3; intento++) {
    const ajustado = objetivo - offsetMadridMinutos(instante) * 60000;
    if (ajustado === instante) break;
    instante = ajustado;
  }
  const offset = offsetMadridMinutos(instante);
  const signo = offset < 0 ? '-' : '+';
  const absoluto = Math.abs(offset);
  const horas = String(Math.floor(absoluto / 60)).padStart(2, '0');
  const minutos = String(absoluto % 60).padStart(2, '0');
  const fecha = `${String(anio).padStart(4, '0')}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
  return `${fecha}T00:00:00${signo}${horas}:${minutos}`;
}

function fechaDePortada(partes: (string | undefined)[]): string | null {
  const dia = Number(partes[0]);
  const mes = MESES.get((partes[1] ?? '').toLowerCase().slice(0, 3));
  const anio = Number(partes[2]);
  if (mes === undefined || !fechaDelMesValida(anio, mes, dia)) return null;
  return medianocheMadrid(anio, mes, dia);
}

// Go acepta un RFC3339 estricto en el content de las fechas de la agenda; un valor que no lo
// sea es una página que cambió de forma, nunca una fecha inventada.
function instanteISO(valor: string): string | null {
  const match = RFC3339.exec(valor);
  if (match === null) return null;
  const anio = Number(match[1]);
  const mes = Number(match[2]);
  const dia = Number(match[3]);
  const hora = Number(match[4]);
  const minuto = Number(match[5]);
  const segundo = Number(match[6]);
  const offsetHora = match[7] === undefined ? 0 : Number(match[7]);
  const offsetMinuto = match[8] === undefined ? 0 : Number(match[8]);
  if (!fechaDelMesValida(anio, mes, dia)) return null;
  if (hora > 23 || minuto > 59 || segundo > 59) return null;
  if (offsetHora > 23 || offsetMinuto > 59) return null;
  return valor;
}

function newsID(href: string): string {
  const limpio = href.trim().replace(/\/+$/, '');
  const corte = limpio.lastIndexOf('/');
  return corte >= 0 ? limpio.slice(corte + 1) : limpio;
}

function filasNoticias(body: string): string[] {
  const marcas = coincidencias(body, FILA_INICIO);
  const filas: string[] = [];
  for (const [indice, marca] of marcas.entries()) {
    const siguiente = marcas[indice + 1];
    const fila = body.slice(marca.inicio, siguiente?.inicio ?? body.length);
    if (FILA_INTERIOR.test(fila)) filas.push(fila);
  }
  return filas;
}

export type PaginaNoticias = { noticias: Noticia[]; paginas_total: number };

export function parsearPaginaNoticias(body: string): PaginaNoticias {
  const roto = () => new SourceError(MENSAJE_CAMBIADO_ACTUALIDAD);
  const filas = filasNoticias(body);
  const paginador = PAGINADOR_ULTIMA.exec(body);
  let paginasTotal = 1;
  if (paginador !== null) {
    const ultima = Number(paginador[1]);
    if (!Number.isInteger(ultima) || ultima < 0) throw roto();
    paginasTotal = ultima + 1;
  }
  if (filas.length === 0) throw roto();
  const noticias: Noticia[] = [];
  for (const fila of filas) {
    const titulo = NOTICIA_TITULO.exec(fila);
    if (titulo === null) throw roto();
    const href = desescaparHTML(titulo[1] ?? '');
    const noticia: Noticia = {
      id: newsID(href),
      titulo: texto(titulo[2] ?? ''),
      entradilla: null,
      publicada_en: null,
      url: absoluta(href),
    };
    const entradilla = NOTICIA_ENTRADILLA.exec(fila);
    if (entradilla !== null) {
      const limpia = texto(entradilla[1] ?? '');
      if (limpia !== '') noticia.entradilla = limpia;
    }
    const publicada = NOTICIA_PUBLICADA.exec(fila);
    if (publicada !== null) {
      const fecha = fechaDePortada([publicada[1], publicada[2], publicada[3]]);
      if (fecha === null) throw roto();
      noticia.publicada_en = fecha;
    }
    noticias.push(noticia);
  }
  return { noticias, paginas_total: paginasTotal };
}

function campoTexto(fila: string, re: RegExp): string | null {
  const match = re.exec(fila);
  if (match === null) return null;
  const limpio = texto(match[1] ?? '');
  return limpio === '' ? null : limpio;
}

function ultimaCategoriaAntes(bloque: string, offset: number): string {
  let categoria = '';
  for (const marca of coincidencias(bloque, CATEGORIA)) {
    if (marca.inicio >= offset) break;
    categoria = texto(marca.capturas[0] ?? '');
  }
  return categoria;
}

export function parsearAgenda(body: string): Evento[] {
  const roto = () => new SourceError(MENSAJE_CAMBIADO_ACTUALIDAD);
  const bloques = coincidencias(body, BLOQUE_AGENDA);
  if (bloques.length === 0) throw roto();
  const eventos: Evento[] = [];
  const vistos = new Set<string>();
  for (const [indiceBloque, bloqueMarca] of bloques.entries()) {
    const siguienteBloque = bloques[indiceBloque + 1];
    const bloque = body.slice(bloqueMarca.inicio, siguienteBloque?.inicio ?? body.length);
    const filas = coincidencias(bloque, FILA_INICIO);
    for (const [indiceFila, filaMarca] of filas.entries()) {
      const siguienteFila = filas[indiceFila + 1];
      const fila = bloque.slice(filaMarca.inicio, siguienteFila?.inicio ?? bloque.length);
      const ficha = FICHA_EVENTO.exec(fila);
      if (ficha === null) continue;
      const enlaceTitulo = EVENTO_TITULO.exec(fila);
      if (enlaceTitulo === null) throw roto();
      const href = desescaparHTML(ficha[1] ?? '');
      const evento: Evento = {
        id: newsID(href),
        titulo: texto(enlaceTitulo[1] ?? ''),
        categoria: null,
        empieza_en: null,
        termina_en: null,
        hora_inicio: null,
        hora_fin: null,
        descripcion: null,
        url: absoluta(href),
      };
      const categoria = ultimaCategoriaAntes(bloque, filaMarca.inicio);
      if (categoria !== '') evento.categoria = categoria;
      const inicio = EVENTO_INICIO.exec(fila);
      if (inicio !== null) {
        const instante = instanteISO(inicio[1] ?? '');
        if (instante === null) throw roto();
        evento.empieza_en = instante;
      }
      if (evento.empieza_en === null) {
        const unico = EVENTO_DIA_UNICO.exec(fila);
        if (unico !== null) {
          const instante = instanteISO(unico[1] ?? '');
          if (instante === null) throw roto();
          evento.empieza_en = instante;
        }
      }
      const fin = EVENTO_FIN.exec(fila);
      if (fin !== null) {
        const instante = instanteISO(fin[1] ?? '');
        if (instante === null) throw roto();
        evento.termina_en = instante;
      }
      evento.hora_inicio = campoTexto(fila, EVENTO_HORA_INICIO);
      evento.hora_fin = campoTexto(fila, EVENTO_HORA_FIN);
      evento.descripcion = campoTexto(fila, EVENTO_DESCRIPCION);
      if (vistos.has(evento.id)) continue;
      vistos.add(evento.id);
      eventos.push(evento);
    }
  }
  return eventos;
}
