// Texto de las descripciones HTML que publica el CMS de cita previa: quita las etiquetas, pasa
// los saltos a line breaks y desescapa las entidades (port de cleanHTML de
// internal/source/cita/parse.go de alicante-cli, commit d94f25c).

const TAGS_SALTO = /<br\s*\/?>|<\/p>|<p[^>]*>/gi;
const CUALQUIER_TAG = /<\/?[a-zA-Z][^>]*>/g;

// Las entidades con nombre que html.UnescapeString de Go conoce y que un CMS español usa: el
// juego Latin-1 (U+00A0..U+00FF, en orden) y unos pocos signos. `decode` de comun solo trae las
// cinco básicas y los numéricos, así que `&aacute;` o `&nbsp;` llegarían tal cual al usuario.
const NOMBRES_LATIN1 =
  'nbsp iexcl cent pound curren yen brvbar sect uml copy ordf laquo not shy reg macr deg plusmn sup2 sup3 acute micro para middot cedil sup1 ordm raquo frac14 frac12 frac34 iquest Agrave Aacute Acirc Atilde Auml Aring AElig Ccedil Egrave Eacute Ecirc Euml Igrave Iacute Icirc Iuml ETH Ntilde Ograve Oacute Ocirc Otilde Ouml times Oslash Ugrave Uacute Ucirc Uuml Yacute THORN szlig agrave aacute acirc atilde auml aring aelig ccedil egrave eacute ecirc euml igrave iacute icirc iuml eth ntilde ograve oacute ocirc otilde ouml divide oslash ugrave uacute ucirc uuml yacute thorn yuml'.split(
    ' ',
  );
const ENTIDADES_HTML = new Map<string, string>([
  ['amp', '&'],
  ['lt', '<'],
  ['gt', '>'],
  ['quot', '"'],
  ['apos', "'"],
  ...NOMBRES_LATIN1.map((nombre, indice): [string, string] => [
    nombre,
    String.fromCodePoint(160 + indice),
  ]),
  ['euro', '\u20ac'],
  ['hellip', '\u2026'],
  ['ndash', '\u2013'],
  ['mdash', '\u2014'],
  ['lsquo', '\u2018'],
  ['rsquo', '\u2019'],
  ['ldquo', '\u201c'],
  ['rdquo', '\u201d'],
  ['bull', '\u2022'],
]);

export function desescaparHTML(texto: string): string {
  return texto.replace(/&(#x?[\da-f]+|[a-z][a-z\d]*);/gi, (todo, codigo: string) => {
    if (!codigo.startsWith('#')) return ENTIDADES_HTML.get(codigo) ?? todo;
    const hex = codigo[1] === 'x' || codigo[1] === 'X';
    const punto = Number.parseInt(codigo.slice(hex ? 2 : 1), hex ? 16 : 10);
    if (punto > 0x10ffff || (punto >= 0xd800 && punto <= 0xdfff)) return '\ufffd';
    return String.fromCodePoint(punto);
  });
}

function cleanHTML(valor: string): string {
  const conSaltos = valor.replace(TAGS_SALTO, '\n').replace(CUALQUIER_TAG, '');
  const decodificado = desescaparHTML(conSaltos);
  const lineas = decodificado
    .split('\n')
    .map((linea) =>
      linea
        .split(/\s+/)
        .filter((trozo) => trozo !== '')
        .join(' '),
    )
    .filter((linea) => linea !== '');
  return lineas.join('\n');
}

export function cleanHTMLPointer(valor: string): string | null {
  const limpio = cleanHTML(valor);
  if (limpio === '' || limpio === '.') return null;
  return limpio;
}
