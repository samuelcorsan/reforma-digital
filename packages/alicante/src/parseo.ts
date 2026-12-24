// Helpers de parseo compartidos por las páginas del portal: coincidencias con captura, texto
// plano sin etiquetas y enlaces absolutos al host canónico.
import { desescaparHTML } from './html';

const CANONICO = 'https://www.alicante.es';

type Coincidencia = { inicio: number; fin: number; capturas: (string | undefined)[] };

export function coincidencias(texto: string, re: RegExp): Coincidencia[] {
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

export function quitarEtiquetas(valor: string): string {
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

export function texto(valor: string): string {
  return desescaparHTML(quitarEtiquetas(valor)).trim();
}

export function absoluta(href: string): string {
  if (href.startsWith('http://') || href.startsWith('https://')) return href;
  return `${CANONICO}${href}`;
}
