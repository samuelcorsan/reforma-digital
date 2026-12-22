// Motor de guardias del Consejo General (farmaciasguardia.farmaceuticos.com/web_guardias), de cgcof.py. Lo usan
// Badajoz, Burgos, La Rioja, Málaga, Salamanca, Zaragoza, Ceuta y Melilla. No publica ni el nombre ni el teléfono de
// la farmacia. Sus páginas son listas planas de <div> y <li>, así que se leen con expresiones regulares en vez de
// añadir un parser de HTML.

import {
  type Adaptador,
  bytes,
  cacheado,
  dosHoras,
  farmacia,
  HORAS_SUPUESTAS,
  sinRepetidas,
  tramo,
  titulo,
} from '../comun';
import { decode } from '@reforma-digital/mcp/comun';
import { FormatoDesconocido, SinCobertura, usage } from '../errores';
import { norm } from '../territorio';

const BASE = 'https://farmaciasguardia.farmaceuticos.com/web_guardias';
const FUENTE = 'Consejo General de Colegios Oficiales de Farmacéuticos (web_guardias)';

// Las entidades de HTML 4 para Latin-1, en el orden de sus códigos (&nbsp; es el 160, &yuml; el 255). `decode`
// resuelve las numéricas y las de XML.
const LATIN1 = new Map(
  'nbsp iexcl cent pound curren yen brvbar sect uml copy ordf laquo not shy reg macr deg plusmn sup2 sup3 acute micro para middot cedil sup1 ordm raquo frac14 frac12 frac34 iquest Agrave Aacute Acirc Atilde Auml Aring AElig Ccedil Egrave Eacute Ecirc Euml Igrave Iacute Icirc Iuml ETH Ntilde Ograve Oacute Ocirc Otilde Ouml times Oslash Ugrave Uacute Ucirc Uuml Yacute THORN szlig agrave aacute acirc atilde auml aring aelig ccedil egrave eacute ecirc euml igrave iacute icirc iuml eth ntilde ograve oacute ocirc otilde ouml divide oslash ugrave uacute ucirc uuml yacute thorn yuml'
    .split(' ')
    .map((nombre, i) => [nombre, String.fromCodePoint(160 + i)]),
);

/** El texto de un trozo de HTML: sin etiquetas, con las entidades resueltas y los espacios juntos. */
const texto = (html: string) =>
  decode(
    html
      .replace(/<[^>]*>/g, ' ')
      .replace(/&([a-z\d]+);/gi, (all, e: string) => LATIN1.get(e) ?? all),
  )
    .split(/\s+/)
    .filter(Boolean)
    .join(' ');

type Opciones = Record<'vzona' | 'vpoblacion', [string, string][]>;

/** Las listas de zonas y poblaciones del formulario. */
function opciones(html: Uint8Array): Opciones {
  const pagina = new TextDecoder().decode(html);
  const lista = (nombre: string): [string, string][] => {
    const select = new RegExp(`<select[^>]*name="${nombre}"[^>]*>([\\s\\S]*?)</select>`, 'i').exec(
      pagina,
    );
    return [...(select?.[1] ?? '').matchAll(/<option[^>]*value="([^"]*)"[^>]*>([^<]*)/gi)]
      .filter(([, v]) => v !== '' && v !== '0')
      .map(([, v = '', n = '']) => [v, texto(n)]);
  };
  return { vzona: lista('vzona'), vpoblacion: lista('vpoblacion') };
}

/** (parámetro, código, nombre) para la búsqueda. Prefiere coincidencia exacta de población, luego de zona. */
function elegir(ops: Opciones, municipio: string | null): [string, string, string] {
  const todas = [
    ...ops.vpoblacion.map(([c, n]) => ['vpoblacion', c, n] as [string, string, string]),
    ...ops.vzona.map(([c, n]) => ['vzona', c, n] as [string, string, string]),
  ];
  const poblaciones = [...new Set(todas.map(([, , n]) => n))].sort();
  if (!municipio) {
    // Ceuta y Melilla son una sola población: no hace falta pedir municipio.
    if (ops.vpoblacion.length === 1) return ['vpoblacion', ...ops.vpoblacion[0]!];
    throw usage('Esta provincia necesita el municipio (municipio).', { details: { poblaciones } });
  }
  const q = norm(municipio);
  // Del más al menos exacto: "Málaga" → "Málaga capital" antes que "Velez-Malaga".
  let nivel: [string, string, string][] = [];
  for (const regla of [
    (n: string) => n === q,
    (n: string) => n.startsWith(`${q} `),
    (n: string) => n.includes(q),
  ]) {
    nivel = todas.filter(([, , n]) => regla(norm(n)));
    if (new Set(nivel.map(([, , n]) => norm(n))).size === 1) return nivel[0]!;
    if (nivel.length) break;
  }
  const candidatas = [...new Set(nivel.map(([, , n]) => n))].sort();
  throw usage(`No encuentro una población única que se llame '${municipio}' en esta provincia.`, {
    hint: 'Elige uno de los nombres de details.candidatas (o de details.poblaciones).',
    details: candidatas.length ? { candidatas } : { poblaciones },
  });
}

function parsear(html: Uint8Array, dia: string) {
  const pagina = new TextDecoder('latin1').decode(html);
  // La respuesta buena trae siempre el <div class="accordion"> (los .accordion-item solo si hay datos). Sin él no
  // sabemos si no hay guardias o si la web ha cambiado: mejor fallar que decir «ninguna de guardia».
  if (!/<div[^>]*class="(?:[^"]* )?accordion(?: [^"]*)?"/i.test(pagina))
    throw new FormatoDesconocido(FUENTE, 'el contenedor div.accordion del listado');
  const items = pagina
    .split(/<div[^>]*class="(?:[^"]* )?accordion-item(?: [^"]*)?"[^>]*>/i)
    .slice(1);
  const out = [];
  for (const item of items) {
    const a = /<a[^>]*>([\s\S]*?)<\/a>/i.exec(item);
    const cabecera = a ? texto(a[1]!).toUpperCase() : '';
    const contenido =
      /<div[^>]*class="(?:[^"]* )?accordion-content(?: [^"]*)?"[^>]*>([\s\S]*)/i.exec(item);
    if (!contenido) continue;
    let horario: string | null = null;
    let localidad: string | null = null;
    // En las guardias de noche la web mete cada <li> en un <tr> sin cerrar: se leen en orden, sin mirar el anidado.
    // El primer </div> suelto cierra el bloque: lo que sigue ya no es suyo (el último bloque llega hasta el pie).
    const piezas =
      /<div[^>]*>((?:(?!<\/?div\b)[\s\S])*)<\/div>|<li[^>]*>([\s\S]*?)<\/li>|<\/div>/gi;
    for (const [, div, li] of contenido[1]!.matchAll(piezas)) {
      if (div === undefined && li === undefined) break;
      if (div !== undefined) {
        const t = texto(div);
        if (t.toLowerCase().startsWith('de ') || /\d{1,2}[:.,]\d{2}/.test(t))
          [horario, localidad] = [t, null];
        else localidad = t;
      } else {
        const id =
          /abbre\(\s*\d+\s*,\s*(\d+)/.exec(/<a[^>]*href=([^>\s]*)/i.exec(li!)?.[1] ?? '')?.[1] ??
          null;
        const t = texto(li!);
        const corte = t.lastIndexOf(' - ');
        const [direccion, muni] = corte < 0 ? [t, null] : [t.slice(0, corte), t.slice(corte + 3)];
        // «Todo el día» sin horas: no se suponen, quedan en null.
        out.push(
          farmacia({
            direccion,
            municipio: muni || localidad,
            zona: localidad,
            horario: horario ?? titulo(cabecera),
            ...tramo(dia, ...dosHoras(horario ?? '')),
            id_fuente: id,
            url: id ? `${BASE}/datosNew.asp?id=${id}` : null,
          }),
        );
      }
    }
  }
  if (items.length && !out.length)
    throw new FormatoDesconocido(FUENTE, 'las farmacias (<li>) dentro de .accordion-item');
  return sinRepetidas(out);
}

export const cgcof: Adaptador = {
  provincias: ['06', '09', '26', '29', '37', '50', '51', '52'],
  async consultar(ctx, prov, dia, municipio) {
    const cod = prov.codigo;
    const lista = await cacheado(
      ctx,
      `${BASE}/publico/Provincia_pNew.asp?id=${cod}`,
      FUENTE,
      7 * 86400,
      opciones,
    );
    const [param, codigo, nombre] = elegir(lista, municipio);
    const [y, m, d] = dia.split('-').map(Number);
    const html = await bytes(ctx, `${BASE}/GuardiasNew.asp`, FUENTE, {
      params: { date: `${d}/${m}/${y}`, [param]: codigo, vmenu: '1', provincia: cod },
    });
    if (new TextDecoder('latin1').decode(html).includes('Datos no disponibles'))
      throw new SinCobertura(
        'El buscador del Consejo General responde «Datos no disponibles» para esta consulta.',
      );
    const farmacias = parsear(html, dia);
    const avisos = [
      'Esta fuente no publica el nombre ni el teléfono de la farmacia: solo la dirección.',
    ];
    if (farmacias.some((f) => !f.horario.inicio)) avisos.push(HORAS_SUPUESTAS);
    return {
      farmacias,
      municipio_fuente: nombre,
      fuente: { nombre: FUENTE, url: prov.guardias_url },
      avisos,
    };
  },
};
