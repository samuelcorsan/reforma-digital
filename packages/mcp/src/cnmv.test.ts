// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buscarNotificaciones, verNotificacion } from './cnmv';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function source(...responses: Response[]) {
  const mock = vi.fn<typeof fetch>(async () => {
    const next = responses.shift();
    if (!next) throw new Error('Petición inesperada');
    return next;
  });
  vi.stubGlobal('fetch', mock);
  return mock;
}

const page = (data: unknown[]) => Response.json({ data, next_cursor: null, has_more: false });

const filing = {
  jurisdiction: 'ES',
  source_authority: 'CNMV',
  source_filing_id: '123',
  issuer_id: 'issuer:es:ejemplo',
  issuer_name: 'Emisor de ejemplo',
  insider_name: null,
  published_at: '2026-11-18T17:00:00',
  transactions_count: 0,
  is_effective: true,
  amends_filing_id: null,
  amended_by_filing_ids: [],
  amendment_resolution_state: 'NOT_AMENDMENT',
  source_document_url: null,
};

describe('CNMV', () => {
  it('returns CNMV publication days and preserves unknown dates', async () => {
    source(page([filing, { ...filing, published_at: null }]));
    const result = await buscarNotificaciones({});
    expect(result).toMatchObject({
      tipo: 'notificaciones',
      notificaciones: [{ published_at: '2026-11-18' }, { published_at: null }],
    });
  });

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
    expect(new Headers(init?.headers).has('X-API-Key')).toBe(false);
  });

  it('includes superseded disclosures on request', async () => {
    const mock = source(page([]));
    await buscarNotificaciones({ vigencia: 'todas' });
    const url = mock.mock.calls[0]?.[0];
    if (!(url instanceof URL)) throw new Error('Se esperaba una petición con URL.');
    expect(url.searchParams.get('amendment_scope')).toBe('all');
  });

  it('uses a canonical issuer id as returned by the source, including encoded characters', async () => {
    const id = 'issuer:es:emisor%20de~ejemplo';
    const mock = source(page([]));
    await buscarNotificaciones({ emisor: id });
    const url = mock.mock.calls[0]?.[0];
    if (!(url instanceof URL)) throw new Error('Se esperaba una petición con URL.');
    expect(url.pathname).toMatch(/\/filings$/);
    expect(url.searchParams.get('issuer_id')).toBe(id);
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

  it('preserves the declared nature of a non-purchase and rejects malformed document links', async () => {
    source(
      Response.json({ ...filing, transactions_count: 1 }),
      page([
        {
          filing_id: 'filing:es:123',
          jurisdiction: 'ES',
          source_authority: 'CNMV',
          executed_at: '2026-07-11T01:00:00+09:00',
          direction: 'OTHER',
          direction_label: 'Otros',
          transaction_nature: 'EXERCISE',
          source_native_transaction_nature: 'Ejercicio de opciones',
          instrument_id: null,
          instrument_type: 'OPTION',
          settlement_type: 'CASH',
          quantity: '33',
          unit_price: null,
          currency: null,
        },
      ]),
      Response.json({ ...filing, source_document_url: 'enlace incompleto' }),
    );
    const result = await verNotificacion({ registro: '123' });
    expect(result.notificacion.published_at).toBe('2026-11-18');
    expect(result.operaciones[0]?.executed_at).toBe('2026-07-10');
    expect(result.operaciones[0]).toMatchObject({
      transaction_nature: 'EXERCISE',
      source_native_transaction_nature: 'Ejercicio de opciones',
      instrument_type: 'OPTION',
      settlement_type: 'CASH',
    });
    await expect(verNotificacion({ registro: '123' })).rejects.toThrow('formato');
  });

  it('distinguishes a missing filing from an unavailable collection', async () => {
    source(new Response(null, { status: 404 }), new Response(null, { status: 404 }));
    await expect(verNotificacion({ registro: '123' })).rejects.toThrow(
      'No se ha encontrado la notificación',
    );
    await expect(buscarNotificaciones({})).rejects.toThrow(
      'OpenInsider no ha podido atender la consulta',
    );
  });

  it('reports incomplete detail when the only page omits a declared operation', async () => {
    source(Response.json({ ...filing, transactions_count: 1 }), page([]));
    await expect(verNotificacion({ registro: '123' })).rejects.toThrow(
      'El número de operaciones recibidas no coincide con el total declarado',
    );
  });

  it('opens an amendment reference returned in a filing', async () => {
    const mock = source(
      Response.json({ ...filing, amended_by_filing_ids: ['filing:es:456'] }),
      page([]),
      Response.json({ ...filing, source_filing_id: '456', amends_filing_id: 'filing:es:123' }),
      page([]),
    );
    const original = await verNotificacion({ registro: '123' });
    const [reference] = original.notificacion.amended_by_filing_ids;
    if (!reference) throw new Error('Se esperaba una referencia de rectificación.');
    const amendment = await verNotificacion({ registro: reference });
    expect(amendment.notificacion.amends_filing_id).toBe('filing:es:123');
    const filingUrl = mock.mock.calls[2]?.[0];
    const operationsUrl = mock.mock.calls[3]?.[0];
    if (!(filingUrl instanceof URL) || !(operationsUrl instanceof URL))
      throw new Error('Se esperaban las URL de la notificación y sus operaciones.');
    expect(decodeURIComponent(filingUrl.pathname)).toMatch(/\/filings\/filing:es:456$/);
    expect(operationsUrl.searchParams.get('filing_id')).toBe(reference);
  });

  it.each(['filing:fr:123', 'filing:es:', 'filing:es:12/3'])(
    'rejects invalid CNMV reference %s before querying OpenInsider',
    async (registro) => {
      const mock = source();
      await expect(verNotificacion({ registro })).rejects.toThrow('registro');
      expect(mock).not.toHaveBeenCalled();
    },
  );

  it('rejects foreign or malformed filings and distinguishes upstream failure from an empty page', async () => {
    source(Response.json({ source_authority: 'AMF' }), new Response(null, { status: 429 }));
    await expect(verNotificacion({ registro: '123' })).rejects.toThrow('formato');
    await expect(buscarNotificaciones({})).rejects.toThrow('demasiadas peticiones');
  });
});
