// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buscarNotificaciones, verNotificacion } from './cnmv';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function source(...responses: Response[]) {
  vi.stubEnv('OPENINSIDER_API_KEY', 'clave-de-prueba');
  const mock = vi.fn<typeof fetch>(async () => {
    const next = responses.shift();
    if (!next) throw new Error('Petición inesperada');
    return next;
  });
  vi.stubGlobal('fetch', mock);
  return mock;
}

const page = (data: unknown[]) => Response.json({ data, next_cursor: null, has_more: false });

describe('CNMV', () => {
  it('resolves a company and queries effective disclosures for the full publication days', async () => {
    const mock = source(
      page([{ id: 'issuer:es:ejemplo', display_name: 'Emisor de ejemplo' }]),
      page([]),
    );
    const response = await buscarNotificaciones({
      emisor: 'Ejemplo',
      desde: '2026-11-18',
      hasta: '2026-11-18',
    });
    expect(response).toMatchObject({ tipo: 'notificaciones', notificaciones: [] });
    const request = mock.mock.calls.at(1);
    if (!request || !(request[0] instanceof URL))
      throw new Error('Se esperaba una petición con URL.');
    const [url, init] = request;
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      jurisdiction: 'ES',
      source_authority: 'CNMV',
      issuer_id: 'issuer:es:ejemplo',
      amendment_scope: 'effective',
      published_from: '2026-11-18T00:00:00Z',
      published_to: '2026-11-18T23:59:59.999999Z',
    });
    expect(init?.headers).toMatchObject({ 'X-API-Key': 'clave-de-prueba' });
  });

  it('includes superseded disclosures on request', async () => {
    const mock = source(page([]));
    await buscarNotificaciones({ vigencia: 'todas' });
    const url = mock.mock.calls[0]?.[0];
    expect(url).toBeInstanceOf(URL);
    expect((url as URL).searchParams.get('amendment_scope')).toBe('all');
  });

  it('asks for an issuer when the name is ambiguous', async () => {
    const mock = source(
      page([
        { id: 'issuer:es:a', display_name: 'Grupo A' },
        { id: 'issuer:es:b', display_name: 'Grupo B' },
      ]),
    );
    expect(await buscarNotificaciones({ emisor: 'Grupo' })).toMatchObject({
      tipo: 'emisores',
      emisores: expect.any(Array),
    });
    expect(mock).toHaveBeenCalledTimes(1);
  });

  it('rejects foreign or malformed filings and distinguishes upstream failure from an empty page', async () => {
    source(Response.json({ source_authority: 'AMF' }), new Response(null, { status: 429 }));
    await expect(verNotificacion({ registro: '123' })).rejects.toThrow('formato');
    await expect(buscarNotificaciones({})).rejects.toThrow('cuota');
  });
});
