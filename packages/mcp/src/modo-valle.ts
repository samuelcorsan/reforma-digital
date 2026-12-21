// Proxy MCP sin estado hacia Modo Valle (https://mcp.modovalle.app), el dataset abierto (CC BY 4.0)
// de comercializadoras y tarifas domésticas de electricidad y gas del mercado libre en España.
// Las definiciones de `tools/list` se sirven en local para que el catálogo y los tests no dependan
// de red al arrancar o compilar; `initialize`, `tools/call` y el resto se reenvían tal cual.
import { z } from 'zod';
import { READ_ONLY_EXTERNAL, type Fetch } from './comun';

const ENDPOINT = 'https://mcp.modovalle.app';
const TIMEOUT_MS = 20_000;

const rpcEnvelope = z.object({
  id: z.union([z.string(), z.number(), z.null()]).optional(),
  method: z.string().optional(),
});

const TOOLS = [
  {
    name: 'search_retailers',
    title: 'Search retailers',
    description:
      'Search Spanish electricity and gas retailers by name, tax id (NIF/CIF) or commercial brand name, case- and accent-insensitive. Optional filters: energy, sells_to_households and status.',
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          minLength: 1,
          description:
            'Text to look for in the retailer name, tax id (NIF/CIF) or commercial brand name.',
        },
        energy: {
          type: 'string',
          enum: ['electricity', 'gas', 'both'],
          description:
            "Filter by energy supply: 'electricity', 'gas' or 'both' (retailers in both CNMC censuses).",
        },
        sells_to_households: {
          type: 'string',
          enum: ['yes', 'no_public_prices', 'no', 'unclear'],
          description: 'Filter by whether the retailer sells to households.',
        },
        status: {
          type: 'string',
          enum: ['active', 'deregistered'],
          description: 'Filter by CNMC census status.',
        },
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 100,
          description: 'Maximum number of results to return (1-100). Default 20.',
        },
        offset: {
          type: 'integer',
          minimum: 0,
          description: 'Number of matching results to skip, for paging. Default 0.',
        },
      },
    },
    annotations: READ_ONLY_EXTERNAL,
  },
  {
    name: 'get_retailer',
    title: 'Get retailer',
    description:
      'Return the full published record of one electricity and/or gas retailer by its id (slug) or tax id (NIF/CIF), together with its electricity_tariffs and gas_tariffs summaries.',
    inputSchema: {
      type: 'object',
      properties: {
        id: {
          type: 'string',
          minLength: 1,
          description: "Retailer id (slug), e.g. 'octopus-energy', or Spanish NIF/CIF.",
        },
      },
      required: ['id'],
    },
    annotations: READ_ONLY_EXTERNAL,
  },
  {
    name: 'dataset_info',
    title: 'Dataset info',
    description:
      'Describe the bundled Modo Valle dataset: electricity and gas retailer and tariff counts, data commit, date, CC BY 4.0 licence and disclaimer.',
    inputSchema: {
      type: 'object',
      properties: {},
    },
    annotations: READ_ONLY_EXTERNAL,
  },
  {
    name: 'search_electricity_tariffs',
    title: 'Search electricity tariffs',
    description:
      'List household electricity tariffs published by Spanish retailers, with filters for retailer, brand, pricing type, permanence and solar surplus compensation.',
    inputSchema: {
      type: 'object',
      properties: {
        retailer_id: {
          type: 'string',
          description: 'Only tariffs of this retailer id (slug).',
        },
        pricing_type: {
          type: 'string',
          enum: ['fixed', 'time_of_use', 'indexed', 'flat_fee'],
          description: 'Filter by pricing type.',
        },
        status: {
          type: 'string',
          enum: ['active', 'discontinued', 'unknown'],
          description: 'Filter by tariff status.',
        },
        unusual: {
          type: 'boolean',
          description: 'Filter by whether the tariff is flagged as unusual.',
        },
        brand: {
          type: 'string',
          description: 'Only tariffs sold under this commercial brand name.',
        },
        permanence: {
          type: 'boolean',
          description: 'Filter by lock-in (permanencia).',
        },
        has_surplus_compensation: {
          type: 'boolean',
          description: 'Filter by solar surplus compensation.',
        },
        surplus_type: {
          type: 'string',
          enum: ['fixed', 'indexed', 'none', 'not_published'],
          description: 'Filter by surplus compensation type.',
        },
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 100,
          description: 'Maximum number of results to return (1-100). Default 20.',
        },
        offset: {
          type: 'integer',
          minimum: 0,
          description: 'Number of matching results to skip, for paging. Default 0.',
        },
      },
    },
    annotations: READ_ONLY_EXTERNAL,
  },
  {
    name: 'get_electricity_tariff',
    title: 'Get electricity tariff',
    description:
      'Return the full published record of one household electricity tariff by retailer_id and tariff_id, including evidence URLs, dates and quotes.',
    inputSchema: {
      type: 'object',
      properties: {
        retailer_id: {
          type: 'string',
          minLength: 1,
          description:
            'Retailer id (slug), as returned by search_electricity_tariffs or get_retailer.',
        },
        tariff_id: {
          type: 'string',
          minLength: 1,
          description:
            'Tariff id (slug), as returned by search_electricity_tariffs or get_retailer.',
        },
      },
      required: ['retailer_id', 'tariff_id'],
    },
    annotations: READ_ONLY_EXTERNAL,
  },
  {
    name: 'estimate_annual_electricity_cost',
    title: 'Estimate annual electricity cost',
    description:
      'Estimate and rank the annual cost of household electricity tariffs for a given contracted power and annual consumption (total or split by P1/P2/P3).',
    inputSchema: {
      type: 'object',
      properties: {
        power_p1_kw: {
          type: 'number',
          description: 'Contracted power in period P1 (punta), in kW, e.g. 4.6.',
        },
        power_p2_kw: {
          type: 'number',
          description: 'Contracted power in period P2 (valle), in kW. Defaults to power_p1_kw.',
        },
        annual_kwh: {
          type: 'number',
          description: 'Total annual consumption in kWh (for fixed single-period tariffs).',
        },
        energy_p1_kwh: {
          type: 'number',
          description: 'Annual consumption in energy period P1 (punta), in kWh.',
        },
        energy_p2_kwh: {
          type: 'number',
          description: 'Annual consumption in energy period P2 (llano), in kWh.',
        },
        energy_p3_kwh: {
          type: 'number',
          description: 'Annual consumption in energy period P3 (valle), in kWh.',
        },
        surplus_kwh: {
          type: 'number',
          description: 'Annual solar surplus fed into the grid, in kWh. Default 0.',
        },
        include_taxes: {
          type: 'boolean',
          description: 'Include IEE and VAT/IGIC/IPSI in the annual total. Default false.',
        },
        territory: {
          type: 'string',
          enum: ['peninsula_balears', 'canarias', 'ceuta_melilla'],
          description: 'Tax territory. Default peninsula_balears.',
        },
        retailer_id: {
          type: 'string',
          description: 'Only tariffs of this retailer id (slug).',
        },
        brand: {
          type: 'string',
          description: 'Only tariffs sold under this commercial brand name.',
        },
        pricing_type: {
          type: 'string',
          enum: ['fixed', 'time_of_use'],
          description: 'Filter by pricing type.',
        },
        permanence: {
          type: 'boolean',
          description: 'Filter by lock-in (permanencia).',
        },
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 100,
          description: 'Maximum number of results to return (1-100). Default 20.',
        },
        offset: {
          type: 'integer',
          minimum: 0,
          description: 'Number of ranked results to skip, for paging. Default 0.',
        },
      },
      required: ['power_p1_kw'],
    },
    annotations: READ_ONLY_EXTERNAL,
  },
  {
    name: 'search_gas_tariffs',
    title: 'Search gas tariffs',
    description:
      'List household natural gas tariffs published by Spanish retailers, with filters for retailer, brand, toll band (RL.1, RL.2, RL.3), pricing type, status and permanence.',
    inputSchema: {
      type: 'object',
      properties: {
        retailer_id: {
          type: 'string',
          description: 'Only gas tariffs of this retailer id (slug).',
        },
        brand: {
          type: 'string',
          description: 'Only gas tariffs sold under this commercial brand name.',
        },
        toll: {
          type: 'string',
          enum: ['rl1', 'rl2', 'rl3'],
          description: 'Only gas tariffs with a published band for this domestic toll.',
        },
        pricing_type: {
          type: 'string',
          enum: ['regulated_tur', 'fixed', 'indexed', 'flat_fee'],
          description: 'Filter by pricing type.',
        },
        status: {
          type: 'string',
          enum: ['active', 'discontinued', 'unknown'],
          description: 'Filter by tariff status.',
        },
        permanence: {
          type: 'boolean',
          description: 'Filter by lock-in (permanencia).',
        },
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 100,
          description: 'Maximum number of results to return (1-100). Default 20.',
        },
        offset: {
          type: 'integer',
          minimum: 0,
          description: 'Number of matching results to skip, for paging. Default 0.',
        },
      },
    },
    annotations: READ_ONLY_EXTERNAL,
  },
  {
    name: 'get_gas_tariff',
    title: 'Get gas tariff',
    description:
      'Return the full published record of one household natural gas tariff by retailer_id and tariff_id, including prices per toll band, evidence URLs, dates and brand details.',
    inputSchema: {
      type: 'object',
      properties: {
        retailer_id: {
          type: 'string',
          minLength: 1,
          description: 'Retailer id (slug), as returned by search_gas_tariffs or get_retailer.',
        },
        tariff_id: {
          type: 'string',
          minLength: 1,
          description: 'Gas tariff id (slug), as returned by search_gas_tariffs or get_retailer.',
        },
      },
      required: ['retailer_id', 'tariff_id'],
    },
    annotations: READ_ONLY_EXTERNAL,
  },
  {
    name: 'estimate_annual_gas_cost',
    title: 'Estimate annual gas cost',
    description:
      'Estimate and rank the annual cost of household natural gas tariffs for a given annual consumption, with the toll band (RL.1, RL.2, RL.3) auto-selected from annual_kwh unless forced.',
    inputSchema: {
      type: 'object',
      properties: {
        annual_kwh: {
          type: 'number',
          description: 'Annual natural gas consumption in kWh, e.g. 3500.',
        },
        toll: {
          type: 'string',
          enum: ['rl1', 'rl2', 'rl3'],
          description: 'Domestic gas toll band. Auto-selected from annual_kwh when omitted.',
        },
        include_taxes: {
          type: 'boolean',
          description:
            'Include the hydrocarbon tax (IEH) and 21 % VAT in the annual total. Default false.',
        },
        territory: {
          type: 'string',
          enum: ['peninsula_balears'],
          description: 'Tax territory for piped natural gas. Default peninsula_balears.',
        },
        retailer_id: {
          type: 'string',
          description: 'Only gas tariffs of this retailer id (slug).',
        },
        brand: {
          type: 'string',
          description: 'Only gas tariffs sold under this commercial brand name.',
        },
        pricing_type: {
          type: 'string',
          enum: ['regulated_tur', 'fixed'],
          description: 'Filter by pricing type.',
        },
        permanence: {
          type: 'boolean',
          description: 'Filter by lock-in (permanencia).',
        },
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 100,
          description: 'Maximum number of results to return (1-100). Default 20.',
        },
        offset: {
          type: 'integer',
          minimum: 0,
          description: 'Number of ranked results to skip, for paging. Default 0.',
        },
      },
      required: ['annual_kwh'],
    },
    annotations: READ_ONLY_EXTERNAL,
  },
  {
    name: 'estimate_annual_dual_cost',
    title: 'Estimate annual dual (electricity + gas) cost',
    description:
      'Compare the combined annual cost of household electricity (2.0TD) and natural gas (RL.1, RL.2, RL.3): the cheapest separate pair against the best pair per retailer, including its electricity + gas bundles.',
    inputSchema: {
      type: 'object',
      properties: {
        power_p1_kw: {
          type: 'number',
          description: 'Contracted electricity power in period P1 (punta), in kW, e.g. 4.6.',
        },
        power_p2_kw: {
          type: 'number',
          description: 'Contracted power in period P2 (valle), in kW. Defaults to power_p1_kw.',
        },
        annual_electricity_kwh: {
          type: 'number',
          description: 'Total annual electricity consumption in kWh.',
        },
        p1_kwh: {
          type: 'number',
          description: 'Annual electricity consumption in period P1 (punta), in kWh.',
        },
        p2_kwh: {
          type: 'number',
          description: 'Annual electricity consumption in period P2 (llano), in kWh.',
        },
        p3_kwh: {
          type: 'number',
          description: 'Annual electricity consumption in period P3 (valle), in kWh.',
        },
        annual_gas_kwh: {
          type: 'number',
          description: 'Total annual natural gas consumption in kWh, e.g. 3500.',
        },
        gas_toll: {
          type: 'string',
          enum: ['rl1', 'rl2', 'rl3'],
          description: 'Domestic gas toll band. Auto-selected from annual_gas_kwh when omitted.',
        },
        territory: {
          type: 'string',
          enum: ['peninsula_balears'],
          description:
            'Tax territory for electricity and piped natural gas. Default peninsula_balears.',
        },
        include_taxes: {
          type: 'boolean',
          description:
            'Include electricity and gas taxes and VAT in the annual totals. Default false.',
        },
        retailer_id: {
          type: 'string',
          description: 'Only tariffs of this retailer id (slug).',
        },
        brand: {
          type: 'string',
          description: 'Only tariffs sold under this commercial brand name.',
        },
        permanence: {
          type: 'boolean',
          description: 'Filter by lock-in (permanencia).',
        },
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 50,
          description: 'Maximum number of same-retailer pairs to return (1-50). Default 10.',
        },
      },
      required: ['power_p1_kw', 'annual_electricity_kwh', 'annual_gas_kwh'],
    },
    annotations: READ_ONLY_EXTERNAL,
  },
] as const;

function parseEnvelope(body: string) {
  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch (error) {
    if (error instanceof SyntaxError) return undefined;
    throw error;
  }
  const parsed = rpcEnvelope.safeParse(json);
  return parsed.success ? parsed.data : undefined;
}

function upstreamError(
  id: string | number | null,
  method: string | undefined,
  message: string,
): Response {
  if (method === 'tools/call') {
    return Response.json({
      jsonrpc: '2.0',
      id,
      result: {
        isError: true,
        content: [{ type: 'text', text: message }],
      },
    });
  }
  return Response.json({ jsonrpc: '2.0', id, error: { code: -32603, message } }, { status: 502 });
}

/**
 * Proxy MCP hacia el servidor remoto de Modo Valle (`https://mcp.modovalle.app`).
 * Reenvía las peticiones Streamable HTTP sin guardar sesiones ni credenciales.
 */
export function createModoValleMcp(
  fetchImpl: Fetch = fetch,
  endpoint = ENDPOINT,
  timeout = TIMEOUT_MS,
) {
  return {
    async fetch(request: Request): Promise<Response> {
      const body = await request.text();
      const envelope = parseEnvelope(body);
      const id = envelope?.id ?? null;

      if (envelope?.method === 'tools/list') {
        return Response.json({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
      }

      const headers = new Headers({
        'content-type': request.headers.get('content-type') ?? 'application/json',
        accept: request.headers.get('accept') ?? 'application/json, text/event-stream',
      });
      const protocolVersion = request.headers.get('mcp-protocol-version');
      if (protocolVersion) headers.set('mcp-protocol-version', protocolVersion);

      let upstream: Response;
      try {
        upstream = await fetchImpl(endpoint, {
          method: 'POST',
          headers,
          body,
          signal: AbortSignal.timeout(timeout),
        });
      } catch {
        return upstreamError(id, envelope?.method, 'Modo Valle no responde. Prueba más tarde.');
      }

      if (!upstream.ok) {
        return upstreamError(id, envelope?.method, `Modo Valle respondió ${upstream.status}.`);
      }

      const responseHeaders = new Headers();
      const contentType = upstream.headers.get('content-type');
      if (contentType) responseHeaders.set('content-type', contentType);
      return new Response(upstream.body, {
        status: upstream.status,
        headers: responseHeaders,
      });
    },
  };
}
