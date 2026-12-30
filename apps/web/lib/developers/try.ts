// La petición de «Probar» de /developers/api. Valida como la ruta /api/congreso y no envía
// nada que esa ruta rechazaría, ni una cadena sin tope.
import type { Endpoint } from './api';

export type TryField = {
  name: string;
  /** `path` sustituye un `<hueco>` de la ruta; `query` va en la consulta. */
  kind: 'path' | 'query';
  type: string;
  /** Descripción de la tabla; vacía en un hueco de la ruta. */
  text: string;
  value: string;
  maxLength: number;
};

const queryCheck: Record<string, (value: string) => string | undefined> = {
  pagina: (value) =>
    integer(value, 1, 10_000) ? undefined : 'pagina es un entero entre 1 y 10000.',
  limite: (value) => (integer(value, 1, 100) ? undefined : 'limite es un entero entre 1 y 100.'),
  q: (value) => (value.length <= 200 ? undefined : 'q admite hasta 200 caracteres.'),
  estado: (value) => (value.length <= 50 ? undefined : 'estado admite hasta 50 caracteres.'),
  // ponytail: la API no limita el largo de `^[IVX]+$`; 8 cubre cualquier legislatura real.
  legislatura: (value) =>
    /^[IVX]{1,8}$/.test(value) ? undefined : 'legislatura se escribe en números romanos.',
  desde: (value) => (isoDate(value) ? undefined : 'desde es una fecha AAAA-MM-DD.'),
  hasta: (value) => (isoDate(value) ? undefined : 'hasta es una fecha AAAA-MM-DD.'),
};

function integer(value: string, min: number, max: number): boolean {
  if (!/^[1-9]\d*$/.test(value)) return false;
  const n = Number(value);
  return Number.isSafeInteger(n) && n >= min && n <= max;
}

function isoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(5, 7));
  const day = Number(value.slice(8, 10));
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

function maxLength(name: string, kind: TryField['kind'], path: string): number {
  if (kind === 'path') {
    if (path.startsWith('/datasets/')) return 160;
    if (path.startsWith('/sesiones/')) return 16;
    return 80;
  }
  if (name === 'q') return 200;
  if (name === 'estado') return 50;
  if (name === 'legislatura') return 8;
  if (name === 'pagina') return 5;
  if (name === 'limite') return 3;
  if (name === 'desde' || name === 'hasta') return 10;
  return 200;
}

/** Un hueco `<id>` de la ruta no tiene el formato que acepta la API. */
function invalidPath(path: string, value: string): string | undefined {
  if (path.startsWith('/datasets/')) {
    if (!value) return 'Escribe la ruta del dataset.';
    if (value.length > 160 || value.includes('..') || !/^[\w/-]+\.json$/.test(value))
      return 'Ruta de datos inválida.';
    return undefined;
  }
  if (!value) return 'Escribe el identificador.';
  if (path.startsWith('/votaciones/'))
    return /^[a-zA-Z\d-]{1,80}$/.test(value) ? undefined : 'Identificador inválido.';
  if (path.startsWith('/sesiones/'))
    return /^DSCD-\d{1,2}-(PL|CO)-\d{1,5}$/.test(value) ? undefined : 'Identificador inválido.';
  return 'Identificador inválido.';
}

/**
 * Los de consulta son los mismos `params` que pinta la tabla, con su valor por defecto.
 * El ejemplo de la documentación no los rellena: si no, el formulario y la tabla se separan.
 * Un `<hueco>` de la ruta es una fila más, sin valor por defecto.
 */
export function tryFields(endpoint: Endpoint): TryField[] {
  const [samplePath = ''] = endpoint.example.split('?');
  const sampleParts = samplePath.split('/');
  const pathFields = endpoint.path.split('/').flatMap((part, i): TryField[] => {
    const slot = /^<([^<>]+)>$/.exec(part);
    const name = slot?.[1];
    if (!name) return [];
    const sample = sampleParts[i];
    return [
      {
        name,
        kind: 'path',
        type: 'en la ruta',
        text: '',
        value: sample && !sample.startsWith('<') ? sample : '',
        maxLength: maxLength(name, 'path', endpoint.path),
      },
    ];
  });
  const queryFields = (endpoint.params ?? []).map(([name, type, text, value]): TryField => ({
    name,
    kind: 'query',
    type,
    text,
    value: value ?? '',
    maxLength: maxLength(name, 'query', endpoint.path),
  }));
  return [...pathFields, ...queryFields];
}

/** Ruta misma-origen lista para un GET, o el primer fallo de validación. */
export function tryRequest(
  endpoint: Endpoint,
  values: Readonly<Record<string, string>>,
): { url: string } | { error: string } {
  let pathProblem: string | undefined;
  const path = endpoint.path
    .split('/')
    .map((part) => {
      const slot = /^<([^<>]+)>$/.exec(part);
      const name = slot?.[1];
      if (!name) return part;
      const value = (values[name] ?? '').trim();
      pathProblem ??= invalidPath(endpoint.path, value);
      return value;
    })
    .join('/');
  if (pathProblem) return { error: pathProblem };

  const query = new URLSearchParams();
  for (const [name] of endpoint.params ?? []) {
    const value = (values[name] ?? '').trim();
    if (!value) continue;
    const check = queryCheck[name];
    // Un nombre que esta página no valida no se envía: sería una cadena sin tope.
    if (!check) return { error: `${name} no es un parámetro de esta API.` };
    const problem = check(value);
    if (problem) return { error: problem };
    query.set(name, value);
  }
  const qs = query.toString();
  return { url: `/api/congreso${path}${qs ? `?${qs}` : ''}` };
}
