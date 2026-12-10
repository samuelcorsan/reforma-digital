// @vitest-environment node
// BOPV sin red: recortes de la respuesta real de la API de Open Data Euskadi (diciembre de 2026),
// sin el texto íntegro de los actos. Solo se comprueba el contrato del servidor.
import { describe, expect, it, vi } from 'vitest';
import { createBopvMcp } from './bopv';

async function llamar(
  server: ReturnType<typeof createBopvMcp>,
  name: string,
  args: Record<string, unknown>,
) {
  const response = await server.fetch(
    new Request('http://localhost/mcp', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name, arguments: args },
      }),
    }),
  );
  const text = await response.text();
  const payload = text.match(/^data: (.*)$/m)?.[1] ?? text;
  const body = JSON.parse(payload) as {
    result: { isError?: boolean; content: { text: string }[] };
  };
  return body.result;
}

const datos = (r: { content: { text: string }[] }) => {
  const contenido = r.content[0];
  if (!contenido) throw new Error('La respuesta no trae contenido.');
  return JSON.parse(contenido.text);
};

const acto = (id: string, name: string, section: string) => ({
  id,
  name,
  // 23:00Z del 30 de noviembre = 1 de diciembre en Madrid.
  publishDate: '2026-11-30T23:00:00Z',
  isErrorCorrection: false,
  normativeRange: 'RESOLUCION AUTONOMICA',
  state: 'Vigente',
  territorialScope: 'Autonómico',
  numBulletin: '230',
  numOrder: id.split('/').at(-1),
  disposalDate: '2026-11-02T23:00:00Z',
  issuingBody: 'Gobierno Vasco',
  department: 'Industria, Transición Energética y Sostenibilidad',
  section,
  themes: [],
  text: { index: '<p>Texto íntegro que no debe salir</p>', content: '<p>Texto</p>', startDate: '' },
  mainEntityOfPage: `https://www.legegunea.euskadi.eus/ficha/${id}`,
  downloadable: [
    { format: 'epub', url: `https://www.euskadi.eus/bopv2/datos/${id}.epub` },
    { format: 'pdf', url: `https://www.euskadi.eus/bopv2/datos/${id}.pdf` },
  ],
});

const items = [
  acto('2026/12/5132', 'RESOLUCIÓN de medio ambiente de Andoain, Gipuzkoa', 'OTRAS DISPOSICIONES'),
  acto('2026/12/5135', 'ORDEN de becas de comedor escolar', 'OTRAS DISPOSICIONES'),
  acto('2026/12/5134', 'ORDEN de tasas universitarias', 'DISPOSICIONES GENERALES'),
];

const conBopv = (status = 200) =>
  vi.fn<typeof fetch>(async (input) => {
    if (typeof input !== 'string') throw new Error('Se esperaba una petición como cadena.');
    if (status !== 200) return new Response(null, { status });
    const url = new URL(input);
    if (!url.pathname.includes('/administrative-acts/2026/12'))
      return new Response(null, { status: 404 });
    expect(url.searchParams.get('lang')).toBe('SPANISH');
    return Response.json({ totalItems: items.length, totalPages: 1, items });
  });

describe('BOPV (EHAA)', () => {
  it('da el sumario del día convirtiendo publishDate de UTC a Madrid', async () => {
    const fetchImpl = conBopv();
    const r = await llamar(createBopvMcp(fetchImpl), 'sumario_bopv', { fecha: '2026-12-01' });
    expect(r.isError).toBeUndefined();
    const d = datos(r);
    expect(d).toMatchObject({ fecha: '2026-12-01', numero: '230', total: 3, leidos_del_mes: 3 });
    expect(d.disposiciones.map((x: { orden: number }) => x.orden)).toEqual([5132, 5134, 5135]);
    expect(d.disposiciones[0]).toMatchObject({
      id: '2026/12/5132',
      numero: '230/2026',
      fecha: '2026-12-01',
      pdf: 'https://www.euskadi.eus/bopv2/datos/2026/12/5132.pdf',
    });
    expect(JSON.stringify(d)).not.toContain('Texto íntegro');
    expect(r.content[1]?.text).toContain('Fuente original: Boletín Oficial del País Vasco');
  });

  it('dice que no consta boletín ese día, con la fecha del último cargado', async () => {
    const d = datos(
      await llamar(createBopvMcp(conBopv()), 'sumario_bopv', { fecha: '2026-12-06' }),
    );
    expect(d.total).toBe(0);
    expect(d.nota).toContain('No consta ningún boletín');
    expect(d.nota).toContain('2026-12-01');
  });

  it('busca por título y sección dentro del rango, con total y paginación', async () => {
    const d = datos(
      await llamar(createBopvMcp(conBopv()), 'buscar_bopv', {
        texto: 'orden',
        desde: '2026-12-01',
        hasta: '2026-12-31',
        limite: 1,
        offset: 0,
      }),
    );
    expect(d).toMatchObject({ total: 2, leidos: 3, siguiente_offset: 1 });
    expect(d.resultados).toHaveLength(1);
    expect(d.resultados[0].titulo).toContain('tasas');
    const segunda = datos(
      await llamar(createBopvMcp(conBopv()), 'buscar_bopv', {
        texto: 'orden',
        seccion: 'generales',
        desde: '2026-12-01',
        hasta: '2026-12-31',
      }),
    );
    expect(segunda.total).toBe(1);
    expect(segunda.resultados[0].titulo).toContain('tasas');
  });

  it('rechaza rangos invertidos y de más de tres meses antes de descargar', async () => {
    const fetchImpl = conBopv();
    const servidor = createBopvMcp(fetchImpl);
    const invertido = await llamar(servidor, 'buscar_bopv', {
      desde: '2026-12-31',
      hasta: '2026-12-01',
    });
    expect(invertido).toMatchObject({
      isError: true,
      content: [{ text: 'La fecha inicial debe ser anterior o igual a la final.' }],
    });
    const largo = await llamar(servidor, 'buscar_bopv', {
      desde: '2026-01-01',
      hasta: '2026-12-31',
    });
    expect(largo.content[0]?.text).toContain('tres meses');
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('explica si la fuente limita, cae o responde ilegible, y no guarda fallos en caché', async () => {
    const saturada = await llamar(createBopvMcp(conBopv(429)), 'sumario_bopv', {
      fecha: '2026-12-01',
    });
    expect(saturada.content[0]?.text).toContain('demasiadas consultas');
    const caida = await llamar(
      createBopvMcp(
        vi.fn<typeof fetch>(async () => {
          throw new Error('se cortó la red');
        }),
      ),
      'sumario_bopv',
      { fecha: '2026-12-01' },
    );
    expect(caida.content[0]?.text).toContain('no responde');
    const ilegible = await llamar(
      createBopvMcp(vi.fn<typeof fetch>(async () => Response.json({ otra: 'cosa' }))),
      'sumario_bopv',
      { fecha: '2026-12-01' },
    );
    expect(ilegible.content[0]?.text).toContain('no se puede leer');

    const fallo = conBopv(500);
    const servidor = createBopvMcp(fallo);
    await llamar(servidor, 'sumario_bopv', { fecha: '2026-12-01' });
    await llamar(servidor, 'sumario_bopv', { fecha: '2026-12-01' });
    expect(fallo).toHaveBeenCalledTimes(2);
  });
});
