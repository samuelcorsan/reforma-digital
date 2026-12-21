// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { createModoValleMcp } from './modo-valle';

function post(
  handler: ReturnType<typeof createModoValleMcp>,
  payload: unknown,
  headers: Record<string, string> = {},
) {
  return handler.fetch(
    new Request('http://localhost/mcp/modo-valle', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        ...headers,
      },
      body: JSON.stringify(payload),
    }),
  );
}

describe('servidor MCP de Modo Valle (proxy)', () => {
  it('responde tools/list en local sin salir a la red', async () => {
    const fetchMock = vi.fn<typeof fetch>();
    const mcp = createModoValleMcp(fetchMock, 'https://example.test/mcp');

    const response = await post(mcp, { jsonrpc: '2.0', id: 1, method: 'tools/list' });
    expect(response.status).toBe(200);
    expect(fetchMock).not.toHaveBeenCalled();

    const json = (await response.json()) as {
      id: number;
      result: { tools: { name: string }[] };
    };
    expect(json.id).toBe(1);
    expect(json.result.tools.map((t) => t.name)).toEqual([
      'search_retailers',
      'get_retailer',
      'dataset_info',
      'search_electricity_tariffs',
      'get_electricity_tariff',
      'estimate_annual_electricity_cost',
      'search_gas_tariffs',
      'get_gas_tariff',
      'estimate_annual_gas_cost',
      'estimate_annual_dual_cost',
    ]);
  });

  it('describe las herramientas de gas y de luz y gas con sus parámetros obligatorios', async () => {
    const mcp = createModoValleMcp(vi.fn<typeof fetch>(), 'https://example.test/mcp');
    const response = await post(mcp, { jsonrpc: '2.0', id: 1, method: 'tools/list' });
    const json = (await response.json()) as {
      result: {
        tools: {
          name: string;
          annotations: { readOnlyHint: boolean };
          inputSchema: {
            properties: Record<string, { enum?: readonly string[]; maximum?: number }>;
            required?: readonly string[];
          };
        }[];
      };
    };
    const tool = (name: string) => json.result.tools.find((t) => t.name === name)!;

    const search = tool('search_gas_tariffs');
    expect(search.inputSchema.required).toBeUndefined();
    expect(search.inputSchema.properties.toll?.enum).toEqual(['rl1', 'rl2', 'rl3']);
    expect(search.inputSchema.properties.pricing_type?.enum).toEqual([
      'regulated_tur',
      'fixed',
      'indexed',
      'flat_fee',
    ]);

    expect(tool('get_gas_tariff').inputSchema.required).toEqual(['retailer_id', 'tariff_id']);

    const gas = tool('estimate_annual_gas_cost');
    expect(gas.inputSchema.required).toEqual(['annual_kwh']);
    expect(gas.inputSchema.properties.territory?.enum).toEqual(['peninsula_balears']);
    expect(gas.inputSchema.properties.pricing_type?.enum).toEqual(['regulated_tur', 'fixed']);

    const dual = tool('estimate_annual_dual_cost');
    expect(dual.inputSchema.required).toEqual([
      'power_p1_kw',
      'annual_electricity_kwh',
      'annual_gas_kwh',
    ]);
    expect(dual.inputSchema.properties.gas_toll?.enum).toEqual(['rl1', 'rl2', 'rl3']);
    expect(dual.inputSchema.properties.limit?.maximum).toBe(50);

    for (const t of [search, tool('get_gas_tariff'), gas, dual]) {
      expect(t.annotations.readOnlyHint).toBe(true);
    }
  });

  it.each([
    ['search_gas_tariffs', { toll: 'rl2', pricing_type: 'fixed', permanence: false }],
    ['get_gas_tariff', { retailer_id: 'octopus-energy', tariff_id: 'octopus-gas' }],
    ['estimate_annual_gas_cost', { annual_kwh: 9000, include_taxes: true }],
    [
      'estimate_annual_dual_cost',
      { power_p1_kw: 4.6, annual_electricity_kwh: 3500, annual_gas_kwh: 9000, gas_toll: 'rl2' },
    ],
  ])('reenvía tools/call de %s con sus argumentos tal cual', async (name, args) => {
    const upstream = {
      jsonrpc: '2.0',
      id: 8,
      result: { content: [{ type: 'text', text: '{"results":[]}' }] },
    };
    const fetchMock = vi.fn<typeof fetch>(async () => Response.json(upstream));
    const mcp = createModoValleMcp(fetchMock, 'https://example.test/mcp');
    const payload = {
      jsonrpc: '2.0',
      id: 8,
      method: 'tools/call',
      params: { name, arguments: args },
    };

    const response = await post(mcp, payload);
    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0]!;
    expect(init?.body).toBe(JSON.stringify(payload));
    expect(await response.json()).toEqual(upstream);
  });

  it('reenvía initialize y las cabeceras MCP al servidor remoto', async () => {
    const fetchMock = vi.fn<typeof fetch>(async () =>
      Response.json({
        jsonrpc: '2.0',
        id: 7,
        result: { protocolVersion: '2025-06-18', serverInfo: { name: 'modovalle' } },
      }),
    );
    const mcp = createModoValleMcp(fetchMock, 'https://example.test/mcp');

    const response = await post(
      mcp,
      { jsonrpc: '2.0', id: 7, method: 'initialize', params: {} },
      { 'mcp-protocol-version': '2025-06-18' },
    );
    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('https://example.test/mcp');
    expect(init?.method).toBe('POST');
    const forwardedHeaders = new Headers(init?.headers);
    expect(forwardedHeaders.get('content-type')).toBe('application/json');
    expect(forwardedHeaders.get('accept')).toBe('application/json, text/event-stream');
    expect(forwardedHeaders.get('mcp-protocol-version')).toBe('2025-06-18');
    expect(await response.json()).toEqual({
      jsonrpc: '2.0',
      id: 7,
      result: { protocolVersion: '2025-06-18', serverInfo: { name: 'modovalle' } },
    });
  });

  it('reenvía tools/call y devuelve la respuesta tal cual', async () => {
    const fetchMock = vi.fn<typeof fetch>(async () =>
      Response.json({
        jsonrpc: '2.0',
        id: 2,
        result: {
          isError: false,
          content: [{ type: 'text', text: '{"tariffs":389}' }],
        },
      }),
    );
    const mcp = createModoValleMcp(fetchMock, 'https://example.test/mcp');

    const response = await post(mcp, {
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: { name: 'dataset_info', arguments: {} },
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      jsonrpc: '2.0',
      id: 2,
      result: {
        isError: false,
        content: [{ type: 'text', text: '{"tariffs":389}' }],
      },
    });
  });

  it('devuelve isError en tools/call si el servidor remoto devuelve un error HTTP', async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => new Response('down', { status: 503 }));
    const mcp = createModoValleMcp(fetchMock, 'https://example.test/mcp');

    const response = await post(mcp, {
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'dataset_info', arguments: {} },
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      jsonrpc: '2.0',
      id: 3,
      result: {
        isError: true,
        content: [{ type: 'text', text: 'Modo Valle respondió 503.' }],
      },
    });
  });

  it('devuelve isError en tools/call si la petición remota falla o expira', async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => {
      throw new DOMException('The operation timed out.', 'TimeoutError');
    });
    const mcp = createModoValleMcp(fetchMock, 'https://example.test/mcp');

    const response = await post(mcp, {
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: { name: 'search_electricity_tariffs', arguments: { pricing_type: 'fixed' } },
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      jsonrpc: '2.0',
      id: 4,
      result: {
        isError: true,
        content: [{ type: 'text', text: 'Modo Valle no responde. Prueba más tarde.' }],
      },
    });
  });

  it('devuelve error JSON-RPC 502 si initialize falla en el servidor remoto', async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => {
      throw new Error('network error');
    });
    const mcp = createModoValleMcp(fetchMock, 'https://example.test/mcp');

    const response = await post(mcp, { jsonrpc: '2.0', id: 5, method: 'initialize' });
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({
      jsonrpc: '2.0',
      id: 5,
      error: { code: -32603, message: 'Modo Valle no responde. Prueba más tarde.' },
    });
  });
});
