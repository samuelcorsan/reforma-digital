// Los errores de farmacias-cli (errors.py) con el mismo JSON: `error`, `message`, `hint` y `details`, para que un
// asistente sepa si corregir los parámetros, dar el enlace oficial o reintentar.

export class FarmaciasError extends Error {
  constructor(
    readonly code: 'usage' | 'not_found' | 'upstream',
    message: string,
    readonly extra: { hint?: string; details?: unknown } = {},
  ) {
    super(message);
  }

  toDict() {
    return { error: this.code, message: this.message, ...this.extra };
  }
}

export const usage = (message: string, extra?: FarmaciasError['extra']) =>
  new FarmaciasError('usage', message, extra);
export const notFound = (message: string, extra?: FarmaciasError['extra']) =>
  new FarmaciasError('not_found', message, extra);
export const upstream = (message: string, extra?: FarmaciasError['extra']) =>
  new FarmaciasError('upstream', message, extra);

/** El adaptador no puede responder a esta consulta (otro municipio, otra fecha…): se da el enlace oficial. */
export class SinCobertura extends Error {}

/**
 * La web respondió, pero no con la estructura que sabemos leer (probablemente ha cambiado). Nunca se convierte en «no
 * hay ninguna de guardia»: `guardia` responde con el enlace oficial.
 */
export class FormatoDesconocido extends FarmaciasError {
  constructor(fuente: string, queFalta: string, message?: string) {
    super(
      'upstream',
      message ??
        `La respuesta de ${fuente} no tiene la estructura esperada (${queFalta}): puede que la web haya cambiado.`,
      { details: { falta: queFalta } },
    );
  }
}

/** Para lo leído de una web antes de filtrar por municipio: vacío no se da por «ninguna de guardia». */
export function noVacia<T>(farmacias: T[], fuente: string): T[] {
  if (!farmacias.length)
    throw new FormatoDesconocido(
      fuente,
      'ninguna farmacia en la respuesta',
      `La respuesta de ${fuente} no trae ninguna farmacia: puede que no haya ninguna para esa consulta o que la web haya cambiado.`,
    );
  return farmacias;
}
