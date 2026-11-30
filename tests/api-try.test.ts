import { describe, expect, it } from 'vitest';
import { endpoints } from '../apps/web/lib/developers/api';
import { tryFields, tryRequest } from '../apps/web/lib/developers/try';

const endpoint = (id: string) => {
  const found = endpoints.find((item) => item.id === id);
  if (!found) throw new Error(id);
  return found;
};

const valuesOf = (id: string) =>
  Object.fromEntries(tryFields(endpoint(id)).map((field) => [field.name, field.value]));

const urlOf = (id: string, values: Record<string, string> = valuesOf(id)) => {
  const call = tryRequest(endpoint(id), values);
  if ('error' in call) throw new Error(call.error);
  return new URL(call.url, 'http://localhost');
};

describe('probar la API desde la documentación', () => {
  it('arranca con los valores por defecto de la tabla, no con el ejemplo', () => {
    for (const item of endpoints) {
      const query = tryFields(item).filter((field) => field.kind === 'query');
      expect(query.map((field) => [field.name, field.type, field.text, field.value])).toEqual(
        (item.params ?? []).map(([name, type, text, value]) => [name, type, text, value ?? '']),
      );
    }
    const votes = urlOf('votaciones');
    expect(votes.pathname).toBe('/api/congreso/votaciones');
    expect(votes.searchParams.get('limite')).toBe('24');
    expect(votes.searchParams.get('pagina')).toBe('1');
    expect(votes.searchParams.get('legislatura')).toBe('XV');
    expect(votes.searchParams.has('q')).toBe(false);
    expect(votes.searchParams.has('desde')).toBe(false);
    expect(urlOf('sesiones').searchParams.has('desde')).toBe(false);
    expect(
      urlOf('sesiones', { ...valuesOf('sesiones'), desde: '  ' }).searchParams.has('desde'),
    ).toBe(false);
  });

  it('sustituye el hueco de la ruta por el ejemplo', () => {
    expect(urlOf('sesion').pathname).toBe('/api/congreso/sesiones/DSCD-15-PL-1');
    expect(urlOf('votacion', { ...valuesOf('votacion'), id: 'abc-1' }).pathname).toBe(
      '/api/congreso/votaciones/abc-1',
    );
    expect(urlOf('datasets').pathname).toBe('/api/congreso/datasets/leyes.json');
    expect(urlOf('datasets', { 'ruta.json': 'elecciones/historico.json' }).pathname).toBe(
      '/api/congreso/datasets/elecciones/historico.json',
    );
    expect(urlOf('indice').href).toBe('http://localhost/api/congreso');
    expect(urlOf('descarga').pathname).toBe('/api/congreso/descarga');
  });

  it('no envía un filtro o una ruta que la API rechazaría', () => {
    const votes = valuesOf('votaciones');
    expect(tryRequest(endpoint('votaciones'), { ...votes, q: 'a'.repeat(201) })).toEqual({
      error: 'q admite hasta 200 caracteres.',
    });
    expect(tryRequest(endpoint('votaciones'), { ...votes, limite: '0' })).toEqual({
      error: 'limite es un entero entre 1 y 100.',
    });
    expect(tryRequest(endpoint('votaciones'), { ...votes, limite: '101' })).toEqual({
      error: 'limite es un entero entre 1 y 100.',
    });
    expect(tryRequest(endpoint('votaciones'), { ...votes, pagina: '10001' })).toEqual({
      error: 'pagina es un entero entre 1 y 10000.',
    });
    expect(tryRequest(endpoint('votaciones'), { ...votes, legislatura: '15' })).toEqual({
      error: 'legislatura se escribe en números romanos.',
    });
    expect(tryRequest(endpoint('votaciones'), { ...votes, legislatura: 'I'.repeat(9) })).toEqual({
      error: 'legislatura se escribe en números romanos.',
    });
    expect(tryRequest(endpoint('votaciones'), { ...votes, desde: '2025-02-31' })).toEqual({
      error: 'desde es una fecha AAAA-MM-DD.',
    });
    expect(tryRequest(endpoint('votacion'), { ...valuesOf('votacion'), id: '' })).toEqual({
      error: 'Escribe el identificador.',
    });
    expect(tryRequest(endpoint('votacion'), { ...valuesOf('votacion'), id: '../x' })).toEqual({
      error: 'Identificador inválido.',
    });
    expect(tryRequest(endpoint('sesion'), { ...valuesOf('sesion'), id: 'pleno' })).toEqual({
      error: 'Identificador inválido.',
    });
    expect(tryRequest(endpoint('datasets'), { 'ruta.json': '../secreto.json' })).toEqual({
      error: 'Ruta de datos inválida.',
    });
    expect(tryRequest(endpoint('datasets'), { 'ruta.json': `${'a'.repeat(160)}.json` })).toEqual({
      error: 'Ruta de datos inválida.',
    });
    expect(tryRequest(endpoint('datasets'), { 'ruta.json': '' })).toEqual({
      error: 'Escribe la ruta del dataset.',
    });
  });
});
