// @vitest-environment node
// REData sin red: solo la clave de caché que cambia con la hora de Madrid.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { finDelDia } from './red-electrica';

const HOY = '2026-12-09';
const MANANA = '2026-12-10';
const AYER = '2026-12-08';

describe('REData', () => {
  afterEach(() => vi.useRealTimers());

  const aLas = (hora: string, dia = MANANA) => {
    vi.setSystemTime(new Date(`${HOY}T${hora}:00+01:00`));
    return finDelDia(dia);
  };

  it('cambia la URL cada dos horas antes de las 20:30 y no agota sus variantes', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    expect(aLas('00:05')).toBe('23:45');
    expect(aLas('01:59')).toBe('23:45');
    expect(aLas('02:00')).toBe('23:46');
    expect(aLas('10:05')).toBe('23:50');
    expect(aLas('11:59')).toBe('23:50');
    expect(aLas('18:05')).toBe('23:54');
    expect(aLas('20:00')).toBe('23:55');
    expect(aLas('20:29')).toBe('23:55');
    // Once variantes distintas antes de las 20:30: no se pueden agotar con cuatro consultas.
    const antes = [
      '00:05',
      '02:05',
      '04:05',
      '06:05',
      '08:05',
      '10:05',
      '12:05',
      '14:05',
      '16:05',
      '18:05',
      '20:05',
    ].map((hora) => aLas(hora));
    expect(new Set(antes).size).toBe(11);
  });

  it('usa minutos propios desde las 20:30 para no cachear la ausencia del PVPC', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const antes = [
      '00:05',
      '02:05',
      '04:05',
      '06:05',
      '08:05',
      '10:05',
      '12:05',
      '14:05',
      '16:05',
      '18:05',
      '20:05',
      '20:29',
    ].map((hora) => aLas(hora));
    expect(aLas('20:30')).toBe('23:57');
    expect(aLas('21:59')).toBe('23:57');
    expect(aLas('22:00')).toBe('23:58');
    expect(aLas('23:59')).toBe('23:58');
    // Los minutos de después de publicarse no chocan con ninguna URL pedida antes.
    expect(antes).not.toContain('23:57');
    expect(antes).not.toContain('23:58');
  });

  it('trata ayer igual que mañana y deja hoy y los días cerrados en las 23:59', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    expect(aLas('13:30', AYER)).toBe('23:51');
    expect(aLas('20:30', AYER)).toBe('23:57');
    expect(aLas('13:30', HOY)).toBe('23:59');
    expect(aLas('13:30', '2026-12-01')).toBe('23:59');
  });

  it('lee la hora de Madrid aunque el reloj venga en UTC', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-09T19:29:00Z'));
    expect(finDelDia(MANANA)).toBe('23:55');
    vi.setSystemTime(new Date('2026-12-09T19:30:00Z'));
    expect(finDelDia(MANANA)).toBe('23:57');
  });
});
