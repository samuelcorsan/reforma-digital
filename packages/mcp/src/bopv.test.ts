// @vitest-environment node
// BOPV sin red: recortes de la respuesta real de la API de Open Data Euskadi (diciembre de 2026)
// y del sumario oficial del número 230 (1/12/2026), sin el texto íntegro de los actos. Solo se
// comprueba el contrato del servidor.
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

// Recorte fiel del sumario oficial del n.º 230 (1/12/2026): incluye ANUNCIOS, que la API omite.
const sumario230 = `<!DOCTYPE html><html><body>
<a name="anclaBOPVSeccion1"></a><h4 class="BOPVSumarioSeccion">DISPOSICIONES GENERALES</h4>
<h5 class="BOPVSumarioSubSeccion"></h5>
<h5 class="BOPVSumarioOrganismo">DEPARTAMENTO DE JUSTICIA Y DERECHOS HUMANOS </h5>
<div class="txtBloque">
  <p class="BOPVSumarioTitulo"><a href="2605116a.shtml">DECRETO 193/2026, de 17 de noviembre, por el que se regula el premio «Manuel de Irujo» de Justicia.</a></p><span class="BOPVSumarioOrden">5116</span></div>
<a name="anclaBOPVSeccion2"></a><h4 class="BOPVSumarioSeccion">AUTORIDADES Y PERSONAL</h4>
<h5 class="BOPVSumarioSubSeccion">Nombramientos, situaciones e incidencias</h5>
<h5 class="BOPVSumarioOrganismo">DEPARTAMENTO DE GOBERNANZA </h5>
<div class="txtBloque">
  <p class="BOPVSumarioTitulo"><a href="2605117a.shtml">ORDEN de 20 de noviembre de 2026, por la que se resuelve una convocatoria.</a></p><span class="BOPVSumarioOrden">5117</span></div>
<a name="anclaBOPVSeccion13"></a><h4 class="BOPVSumarioSeccion">OTRAS DISPOSICIONES</h4>
<h5 class="BOPVSumarioSubSeccion"></h5>
<h5 class="BOPVSumarioOrganismo">DEPARTAMENTO DE EDUCACIÓN </h5>
<div class="txtBloque">
  <p class="BOPVSumarioTitulo"><a href="2605125a.shtml">ORDEN de 24 de noviembre de 2026, sobre los procesos selectivos.</a></p><span class="BOPVSumarioOrden">5125</span></div>
<a name="anclaBOPVSeccion22"></a><h4 class="BOPVSumarioSeccion">ANUNCIOS</h4>
<a name="anclaBOPVSubSeccion22"></a><h5 class="BOPVSumarioSubSeccion">Otros anuncios oficiales</h5>
<h5 class="BOPVSumarioOrganismo">DEPARTAMENTO DE ECONOMÍA </h5>
<div class="txtBloque">
  <p class="BOPVSumarioTitulo"><a href="2605137a.shtml">ANUNCIO de 17 de noviembre de 2026, por el que se notifica el inicio de un procedimiento sancionador.</a></p><span class="BOPVSumarioOrden">5137</span></div>
<a name="anclaBOPVSubSeccion28"></a><h5 class="BOPVSumarioSubSeccion">Anuncios particulares</h5>
<h5 class="BOPVSumarioOrganismo">CUMA UZTA, KOOPERATIBA SOZIETATEA </h5>
<div class="txtBloque">
  <p class="BOPVSumarioTitulo"><a href="2605143a.shtml">ANUNCIO de disolución y liquidación de la sociedad cooperativa Cuma Uzta.</a></p><span class="BOPVSumarioOrden">5143</span></div>
</body></html>`;

const conBopv = (opciones: { status?: number; oficial?: boolean; eneroVacio?: boolean } = {}) => {
  const { status = 200, oficial = true, eneroVacio = false } = opciones;
  return vi.fn<typeof fetch>(async (input) => {
    if (typeof input !== 'string') throw new Error('Se esperaba una petición como cadena.');
    if (status !== 200) return new Response(null, { status });
    const url = new URL(input);
    if (url.pathname.includes('/administrative-acts/2026/12')) {
      expect(url.searchParams.get('lang')).toBe('SPANISH');
      return Response.json({ totalItems: items.length, totalPages: 1, items });
    }
    if (url.pathname.includes('/administrative-acts/2027/01')) {
      // Un mes sin actos llega sin `items`.
      return Response.json(
        eneroVacio ? { totalItems: 0, totalPages: 0 } : { totalItems: 0, totalPages: 0, items: [] },
      );
    }
    if (url.pathname.endsWith('/s26_0230.shtml')) {
      if (!oficial) return new Response(null, { status: 503 });
      return new Response(sumario230, {
        headers: { 'content-type': 'text/html; charset=utf-8' },
      });
    }
    return new Response(null, { status: 404 });
  });
};

describe('BOPV (EHAA)', () => {
  it('da el sumario oficial completo del día, incluida la sección ANUNCIOS', async () => {
    const fetchImpl = conBopv();
    const r = await llamar(createBopvMcp(fetchImpl), 'sumario_bopv', { fecha: '2026-12-01' });
    expect(r.isError).toBeUndefined();
    const d = datos(r);
    expect(d).toMatchObject({
      fecha: '2026-12-01',
      numero: '230',
      total: 5,
      completo: true,
      leidos_del_mes: 3,
    });
    expect(d.aviso).toBeUndefined();
    expect(d.disposiciones.map((x: { orden: number }) => x.orden)).toEqual([
      5116, 5117, 5125, 5137, 5143,
    ]);
    expect(d.disposiciones[0]).toMatchObject({
      id: '2026/12/5116',
      numero: '230/2026',
      fecha: '2026-12-01',
      titulo:
        'DECRETO 193/2026, de 17 de noviembre, por el que se regula el premio «Manuel de Irujo» de Justicia.',
      seccion: 'DISPOSICIONES GENERALES',
      organismo: 'DEPARTAMENTO DE JUSTICIA Y DERECHOS HUMANOS',
      pdf: 'https://www.euskadi.eus/bopv2/datos/2026/12/2605116a.pdf',
      ficha: 'https://www.euskadi.eus/bopv2/datos/2026/12/2605116a.shtml',
    });
    expect(d.disposiciones[3]).toMatchObject({
      titulo: expect.stringContaining('ANUNCIO'),
      seccion: 'ANUNCIOS',
      subseccion: 'Otros anuncios oficiales',
    });
    expect(JSON.stringify(d)).not.toContain('Texto íntegro');
    expect(r.content[1]?.text).toContain('Fuente original: Boletín Oficial del País Vasco');
  });

  it('avisa de selección parcial si el sumario oficial no se puede leer', async () => {
    const d = datos(
      await llamar(createBopvMcp(conBopv({ oficial: false })), 'sumario_bopv', {
        fecha: '2026-12-01',
      }),
    );
    expect(d).toMatchObject({ fecha: '2026-12-01', numero: '230', total: 3, completo: false });
    expect(d.aviso).toContain('selección parcial');
    expect(d.aviso).toContain('ANUNCIOS');
  });

  it('dice que no consta boletín ese día, con la fecha del último cargado', async () => {
    const d = datos(
      await llamar(createBopvMcp(conBopv()), 'sumario_bopv', { fecha: '2026-12-06' }),
    );
    expect(d.total).toBe(0);
    expect(d.nota).toContain('No consta ningún boletín');
    expect(d.nota).toContain('2026-12-01');
  });

  it('busca en el sumario oficial por título y sección, también en ANUNCIOS', async () => {
    const d = datos(
      await llamar(createBopvMcp(conBopv()), 'buscar_bopv', {
        texto: 'anuncio',
        desde: '2026-12-01',
        hasta: '2026-12-31',
        limite: 1,
        offset: 0,
      }),
    );
    expect(d).toMatchObject({
      total: 2,
      leidos: 5,
      completo: true,
      siguiente_offset: 1,
    });
    expect(d.resultados).toHaveLength(1);
    expect(d.resultados[0].seccion).toBe('ANUNCIOS');
    const segunda = datos(
      await llamar(createBopvMcp(conBopv()), 'buscar_bopv', {
        texto: 'anuncio',
        seccion: 'particulares',
        desde: '2026-12-01',
        hasta: '2026-12-31',
      }),
    );
    expect(segunda.total).toBe(1);
    expect(segunda.resultados[0].titulo).toContain('disolución');
    const porTitulo = datos(
      await llamar(createBopvMcp(conBopv()), 'buscar_bopv', {
        texto: 'orden',
        desde: '2026-12-01',
        hasta: '2026-12-31',
      }),
    );
    expect(porTitulo.total).toBe(2);
    expect(porTitulo.resultados.map((x: { titulo: string }) => x.titulo)).toEqual([
      expect.stringContaining('resuelve una convocatoria'),
      expect.stringContaining('procesos selectivos'),
    ]);
  });

  it('tolera meses sin actos (sin items) al buscar en un rango que cruza el año', async () => {
    const d = datos(
      await llamar(createBopvMcp(conBopv({ eneroVacio: true })), 'buscar_bopv', {
        desde: '2026-12-30',
        hasta: '2027-01-02',
      }),
    );
    expect(d).toMatchObject({ total: 0, leidos: 0, completo: true });
    const sumario = datos(
      await llamar(createBopvMcp(conBopv({ eneroVacio: true })), 'sumario_bopv', {
        fecha: '2027-01-01',
      }),
    );
    expect(sumario.total).toBe(0);
    expect(sumario.nota).toContain('No consta ningún boletín');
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
    const saturada = await llamar(createBopvMcp(conBopv({ status: 429 })), 'sumario_bopv', {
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

    const fallo = conBopv({ status: 500 });
    const servidor = createBopvMcp(fallo);
    await llamar(servidor, 'sumario_bopv', { fecha: '2026-12-01' });
    await llamar(servidor, 'sumario_bopv', { fecha: '2026-12-01' });
    expect(fallo).toHaveBeenCalledTimes(2);
  });
});
