// @vitest-environment node
// Reglas de borde de bulletin_list sin red: el catálogo del BOE caduca justo a las 24
// horas, unos bytes que no son UTF-8 son «la web ha cambiado» y el esquema admite bop.
import { describe, expect, it, vi } from 'vitest';
import { createAlicanteMcp } from './index';
import {
  BOE_DEPARTAMENTOS_URL,
  MENSAJE_CAMBIADO_BOE,
  departamentos,
  llamar,
  porDefecto,
  servidorMock,
} from './boletines-fixtures';

describe('Boletines: bordes de caché, codificación y esquema', () => {
  it('la caché del catálogo del BOE caduca exactamente a las 24 horas', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-10-14T09:00:00Z'));
      const boe = servidorMock(porDefecto);
      const servidor = createAlicanteMcp(boe.fetchImpl);
      const catalogo = () =>
        boe.llamadas.filter((peticion) => peticion.url === BOE_DEPARTAMENTOS_URL).length;
      await llamar(servidor, 'bulletin_list', {});
      expect(catalogo()).toBe(1);
      vi.setSystemTime(new Date('2026-10-15T08:59:59Z'));
      await llamar(servidor, 'bulletin_list', {});
      expect(catalogo()).toBe(1);
      vi.setSystemTime(new Date('2026-10-15T09:00:00Z'));
      await llamar(servidor, 'bulletin_list', {});
      expect(catalogo()).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('bulletin_list rechaza bytes que no son UTF-8 como la web ha cambiado', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-10-14T09:00:00Z'));
      const roto = new Uint8Array([...new TextEncoder().encode('{"status":'), 0xff]);
      const mock = servidorMock((url) =>
        url === BOE_DEPARTAMENTOS_URL ? { cuerpo: departamentos } : { cuerpo: roto },
      );
      const resultado = await llamar(createAlicanteMcp(mock.fetchImpl), 'bulletin_list', {});
      expect(resultado.isError).toBe(true);
      expect(resultado.content[0]?.text).toBe(MENSAJE_CAMBIADO_BOE);
    } finally {
      vi.useRealTimers();
    }
  });

  it('el esquema de bulletin_list admite bop y no exige argumentos', async () => {
    const servidor = createAlicanteMcp(async () => new Response('{}', { status: 500 }));
    const response = await servidor.fetch(
      new Request('http://localhost/mcp', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
      }),
    );
    const texto = await response.text();
    const match = /^data: (.*)$/m.exec(texto);
    const body = JSON.parse(match?.[1] ?? texto) as {
      result: {
        tools: {
          name: string;
          inputSchema: { properties: Record<string, { enum?: string[] }>; required?: string[] };
        }[];
      };
    };
    const tool = body.result.tools.find((t) => t.name === 'bulletin_list');
    expect(tool?.inputSchema.properties.bulletin?.enum).toEqual(['boe', 'dogv', 'bop']);
    expect(tool?.inputSchema.required ?? []).toEqual([]);
  });
});
