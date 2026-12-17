// Provincias (códigos INE), municipios y la web oficial donde cada provincia publica sus farmacias de guardia
// (territorio.py de farmacias-cli). `familia` dice qué tipo de portal es: un adaptador lee todas las de su familia.

import datos from '../data/municipios.json';
import provinciasJson from '../data/provincias.json';
import { notFound, usage } from './errores';

export type Provincia = {
  codigo: string;
  nombre: string;
  comunidad: string;
  familia: string;
  guardias_url: string;
};

/** Para comparar nombres: sin tildes, minúsculas, sin signos, y 'ACEBRON, EL' == 'Acebrón (El)' == 'el acebron'. */
export function norm(s: string | null | undefined): string {
  if (!s) return '';
  s = s
    .replaceAll('’', "'")
    .normalize('NFKD')
    .replace(/[^\x00-\x7f]/g, '')
    .toLowerCase();
  const m = /^(.*?)(?:,\s*|\s*\()(els?|la|los?|las|les|l'|o|a|os|as|es|sa|ses|s')\)?$/.exec(
    s.trim(),
  );
  if (m) s = `${m[2]} ${m[1]}`;
  return s.replace(/[^a-z0-9]+/g, ' ').trim();
}

export const PROVINCIAS: Provincia[] = provinciasJson.provincias;

const normProvincia = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/[^\x00-\x7f]/g, '')
    .toLowerCase()
    .replaceAll('-', ' ')
    .split(/\s+/)
    .filter(Boolean)
    .join(' ');

// Nombres corrientes en castellano que no son el oficial del INE.
const OTROS_NOMBRES: Record<string, string> = {
  baleares: '07',
  'islas baleares': '07',
  gerona: '17',
  guipuzcoa: '20',
  'la coruna': '15',
  lerida: '25',
  orense: '32',
  vizcaya: '48',
};

/** Busca una provincia por código INE ("29") o por nombre, sin tildes ni mayúsculas ("malaga", "Alacant"). */
export function provincia(texto: string): Provincia {
  const t = texto.trim();
  const q = /^\d+$/.test(t)
    ? t.padStart(2, '0')
    : (OTROS_NOMBRES[normProvincia(t)] ?? normProvincia(t));
  const encontrada =
    PROVINCIAS.find((p) => p.codigo === q) ??
    PROVINCIAS.find((p) => [...p.nombre.split('/'), p.nombre].some((x) => normProvincia(x) === q));
  if (encontrada) return encontrada;
  const candidatas = /^\d+$/.test(t)
    ? []
    : PROVINCIAS.filter((p) => normProvincia(p.nombre).includes(q));
  if (candidatas.length === 1) return candidatas[0]!;
  throw notFound(`No conozco la provincia '${texto}'.`, {
    hint: 'Usa el código INE de dos cifras o el nombre; la herramienta provincias las lista todas.',
  });
}

export type Municipio = { codigo: string; provincia: string; nombre: string };

// Relación del INE a 1 de enero de 2026, con todas las formas de cada nombre: 'Alicante/Alacant' → las dos; 'Rozas
// de Madrid, Las' → 'las rozas de madrid'.
const MUNICIPIOS = datos.municipios.map(([codigo = '', nombre = '']) => ({
  m: { codigo, provincia: codigo.slice(0, 2), nombre },
  formas: new Set([...nombre.split('/').map(norm), norm(nombre)]),
}));

const conProvincia = (m: Municipio) => ({
  municipio: m.nombre,
  provincia: provincia(m.provincia).nombre,
});

/** Municipios que se llaman exactamente así (sin tildes ni mayúsculas). Puede haber varios en distintas provincias. */
export function buscarMunicipio(texto: string): Municipio[] {
  const q = norm(texto);
  return q ? MUNICIPIOS.filter(({ formas }) => formas.has(q)).map(({ m }) => m) : [];
}

/** La provincia y el municipio a partir solo del nombre del municipio. */
export function provinciaDeMunicipio(texto: string): [Provincia, Municipio] {
  const encontrados = buscarMunicipio(texto);
  if (new Set(encontrados.map((m) => m.provincia)).size === 1)
    return [provincia(encontrados[0]!.provincia), encontrados[0]!];
  if (encontrados.length)
    throw usage(`Hay un municipio llamado '${texto}' en varias provincias.`, {
      hint: 'Añade la provincia.',
      details: { candidatas: encontrados.map(conProvincia) },
    });
  const q = norm(texto);
  const parecidos = q
    ? MUNICIPIOS.filter(({ formas }) => [...formas].some((n) => n.includes(q)))
        .slice(0, 20)
        .map(({ m }) => conProvincia(m))
    : [];
  throw notFound(`No conozco el municipio '${texto}'.`, {
    hint: 'Revisa cómo se escribe o añade la provincia (sirve también para barrios y pedanías que no son municipio).',
    ...(parecidos.length ? { details: { parecidos } } : {}),
  });
}
