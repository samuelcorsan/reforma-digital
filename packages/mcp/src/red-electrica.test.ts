// @vitest-environment node
// REData sin red: solo la clave de caché que cambia con la hora.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { finDelDia } from './red-electrica';

describe('REData', () => {
  afterEach(() => vi.useRealTimers());

  it('cambia la URL de mañana cada cuarto de hora para no servir una copia de antes de publicar', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-09T20:10:00+01:00'));
    const antes = finDelDia('2026-12-10');
    vi.setSystemTime(new Date('2026-12-09T20:45:00+01:00'));
    expect(finDelDia('2026-12-10')).not.toBe(antes);
    // El rango real no cambia: sigue siendo el último cuarto de hora del día.
    expect(antes).toMatch(/^23:4[5-8]$/);
  });
});
