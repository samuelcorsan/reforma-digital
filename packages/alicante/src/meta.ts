// Meta y atribución comunes a las respuestas del portal: port del bloque Meta de
// internal/output/output.go de alicante-cli (commit d94f25c), con la forma del contrato del
// servidor.
import type { Atribucion, Meta } from './cita-tipos';

const LICENCIA =
  'Reproducción libre para fines no lucrativos citando la fuente (aviso legal del portal y Ley 37/2007)';

function iso(ms: number): string {
  return new Date(ms).toISOString();
}

function edadSegundos(consultado: number, ahora: number): number {
  const edad = Math.floor((ahora - consultado) / 1000);
  return edad < 0 ? 0 : edad;
}

export function crearMeta(
  consultadoMs: number,
  desdeCache: boolean,
  total: number,
  aviso?: string,
): Meta {
  const meta: Meta = {
    consultado: iso(consultadoMs),
    edad_segundos: edadSegundos(consultadoMs, Date.now()),
    desde_cache: desdeCache,
    total,
  };
  if (aviso !== undefined) meta.aviso = aviso;
  return meta;
}

export function atribucion(url: string, consultadoMs: number): Atribucion {
  return {
    fuente: 'Ayuntamiento de Alicante',
    licencia: LICENCIA,
    url,
    consultado: iso(consultadoMs),
  };
}
