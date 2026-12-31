// @vitest-environment node
// CIMA sin red: recortes mínimos de las respuestas reales de la API (registros 67939, 80298,
// 2011 y 1231791001), sin datos personales. Solo se comprueba el contrato del servidor, no el
// portal de la AEMPS.
import { describe, expect, it, vi } from 'vitest';
import { createCimaMcp } from './cima';

// Una llamada a una herramienta por el handler MCP, como la hace un asistente.
async function llamar(
  server: ReturnType<typeof createCimaMcp>,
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

const ft67939 = {
  tipo: 1,
  url: 'https://cima.aemps.es/cima/pdfs/ft/67939/FT_67939.pdf',
  urlHtml: 'https://cima.aemps.es/cima/dochtml/ft/67939/FT_67939.html',
  fecha: 1731653756000,
};
const prospecto67939 = {
  tipo: 2,
  url: 'https://cima.aemps.es/cima/pdfs/p/67939/P_67939.pdf',
  urlHtml: 'https://cima.aemps.es/cima/dochtml/p/67939/P_67939.html',
  fecha: 1731653770000,
};
const ibuprofeno67939 = {
  nregistro: '67939',
  nombre: 'IBUPROFENO (ARGININA) CINFA 600 mg GRANULADO PARA SOLUCION ORAL EFG',
  labtitular: 'Laboratorios Cinfa S.A.',
  labcomercializador: 'Laboratorios Cinfa S.A.',
  cpresc: 'Medicamento Sujeto A Prescripción Médica',
  estado: { aut: 1152223200000 },
  comerc: true,
  receta: true,
  generico: true,
  conduc: false,
  psum: false,
  docs: [ft67939, prospecto67939],
};
const grippostad80298 = {
  nregistro: '80298',
  nombre: 'GRIPPOSTAD CON IBUPROFENO 200 MG/5 MG COMPRIMIDOS RECUBIERTOS CON PELICULA',
  labtitular: 'Laboratorio Stada S.L.',
  labcomercializador: 'Laboratorio Stada S.L.',
  cpresc: 'Sin Receta',
  estado: { aut: 1444860000000, rev: 1761310802000 },
  comerc: false,
  receta: false,
  generico: false,
  conduc: true,
  psum: false,
  docs: [
    {
      tipo: 1,
      url: 'https://cima.aemps.es/cima/pdfs/ft/80298/FT_80298.pdf',
      urlHtml: 'https://cima.aemps.es/cima/dochtml/ft/80298/FT_80298.html',
      fecha: 1755815169000,
    },
    {
      tipo: 2,
      url: 'https://cima.aemps.es/cima/pdfs/p/80298/P_80298.pdf',
      urlHtml: 'https://cima.aemps.es/cima/dochtml/p/80298/P_80298.html',
      fecha: 1757974417000,
    },
  ],
};
const busquedaIbuprofeno = {
  totalFilas: 136,
  pagina: 1,
  tamanioPagina: 200,
  resultados: [ibuprofeno67939, grippostad80298],
};
const busquedaAtc = {
  totalFilas: 202,
  pagina: 1,
  tamanioPagina: 200,
  resultados: [ibuprofeno67939],
};
const aspirina2011 = {
  nregistro: '2011',
  nombre: 'ASPIRINA 500 mg COMPRIMIDOS',
  labtitular: 'Bayer Hispania S.L.',
  labcomercializador: 'Bayer Hispania S.L.',
  cpresc: 'Sin Receta',
  estado: { aut: -1499126400000 },
  comerc: true,
  receta: false,
  generico: false,
  conduc: false,
  psum: true,
  docs: [],
};
const ibuprofenoLargo = {
  ...ibuprofeno67939,
  nregistro: '1231791001',
  nombre: 'IBUPROFENO CINFA 400 mg COMPRIMIDOS RECUBIERTOS CON PELICULA EFG',
  estado: { aut: 1720181597000 },
};
const busquedaAspirina = {
  totalFilas: 17,
  pagina: 1,
  tamanioPagina: 200,
  resultados: [aspirina2011, ibuprofenoLargo],
};
const detalle67939 = {
  ...ibuprofeno67939,
  pactivos: 'IBUPROFENO',
  principiosActivos: [
    { id: 1769, codigo: '1769A', nombre: 'IBUPROFENO', cantidad: '600', unidad: 'mg', orden: 1 },
  ],
  atcs: [
    {
      codigo: 'M01A',
      nombre: 'PRODUCTOS ANTIINFLAMATORIOS Y ANTIRREUMATICOS NO ESTEROIDEOS',
      nivel: 3,
    },
    { codigo: 'M01AE', nombre: 'Derivados del acido propionico', nivel: 4 },
    { codigo: 'M01AE01', nombre: 'Ibuprofeno', nivel: 5 },
  ],
  formaFarmaceutica: { id: 10, nombre: 'GRANULADO PARA SOLUCIÓN ORAL' },
  viasAdministracion: [{ id: 48, nombre: 'VÍA ORAL' }],
};

const conCima = (busqueda: unknown, detalle: unknown = detalle67939) =>
  vi.fn<typeof fetch>(async (input) => {
    if (typeof input !== 'string') throw new Error('Se esperaba una petición como cadena.');
    const url = new URL(input);
    if (url.pathname === '/cima/rest/medicamentos') return Response.json(busqueda);
    if (url.pathname === '/cima/rest/medicamento') return Response.json(detalle);
    throw new Error('Ruta inesperada: ' + url.pathname);
  });

const primeraUrl = (fetchImpl: ReturnType<typeof conCima>) => {
  const peticion = fetchImpl.mock.calls[0]?.[0];
  if (typeof peticion !== 'string') throw new Error('Se esperaba una petición como cadena.');
  return new URL(peticion);
};

describe('CIMA', () => {
  it('searches by name and reports prescription, labs, dates and official links', async () => {
    const fetchImpl = conCima(busquedaIbuprofeno);
    const r = await llamar(createCimaMcp(fetchImpl), 'buscar_medicamentos', {
      nombre: 'ibuprofeno',
    });
    expect(r.isError).toBeUndefined();
    const d = datos(r);
    const url = primeraUrl(fetchImpl);
    expect(url.origin + url.pathname).toBe('https://cima.aemps.es/cima/rest/medicamentos');
    expect(url.searchParams.get('nombre')).toBe('ibuprofeno');
    expect(url.searchParams.has('atc')).toBe(false);
    // El recorte trae 2 de los 136: la respuesta lo dice y remite a la página siguiente.
    expect(d).toMatchObject({
      total: 136,
      pagina: 1,
      paginas: 1,
      devueltos: 2,
      hay_mas: false,
      aviso: undefined,
    });
    expect(d.resultados[0]).toMatchObject({
      nregistro: '67939',
      nombre: ibuprofeno67939.nombre,
      laboratorio_titular: 'Laboratorios Cinfa S.A.',
      laboratorio_comercializador: 'Laboratorios Cinfa S.A.',
      condicion_prescripcion: 'Medicamento Sujeto A Prescripción Médica',
      receta: true,
      generico: true,
      advertencia_conduccion: false,
      estado: { autorizado: '2006-07-07', revocado: null, suspendido: null },
      comercializado: true,
      problemas_suministro: false,
      fecha_actualizacion: '2024-11-15T06:56:10.000Z',
    });
    expect(d.resultados[1]).toMatchObject({
      nregistro: '80298',
      receta: false,
      generico: false,
      advertencia_conduccion: true,
      estado: { autorizado: '2015-10-15', revocado: '2025-10-24', suspendido: null },
      comercializado: false,
      problemas_suministro: false,
      fecha_actualizacion: '2025-09-15T22:13:37.000Z',
    });
    expect(d.resultados[1].estado).not.toHaveProperty('revision');
    expect(d.resultados[0].documentos).toEqual({
      ficha_tecnica: {
        pdf: 'https://cima.aemps.es/cima/pdfs/ft/67939/FT_67939.pdf',
        html: 'https://cima.aemps.es/cima/dochtml/ft/67939/FT_67939.html',
        fecha: '2024-11-15T06:55:56.000Z',
      },
      prospecto: {
        pdf: 'https://cima.aemps.es/cima/pdfs/p/67939/P_67939.pdf',
        html: 'https://cima.aemps.es/cima/dochtml/p/67939/P_67939.html',
        fecha: '2024-11-15T06:56:10.000Z',
      },
    });
    expect(d.fecha_actualizacion).toBe('2025-09-15T22:13:37.000Z');
    expect(r.content[1]?.text).toContain('Fuente original: AEMPS (CIMA)');
    expect(r.content[1]?.text).toContain('no consejo médico');
  });

  it('reports the total and points to the next page instead of pretending there are only 200', async () => {
    const d = datos(
      await llamar(createCimaMcp(conCima(busquedaAtc)), 'buscar_medicamentos', {
        atc: 'M01AE01',
      }),
    );
    expect(d).toMatchObject({
      total: 202,
      pagina: 1,
      paginas: 2,
      devueltos: 1,
      hay_mas: true,
    });
    expect(d.aviso).toContain('202');
    expect(d.aviso).toContain('página 2');
    expect(d.aviso).not.toContain('no permite paginar');
    expect(d.resultados).toHaveLength(1);
  });

  it('requests the page asked for and marks the last one as complete', async () => {
    const fetchImpl = vi.fn<typeof fetch>(async (input) => {
      if (typeof input !== 'string') throw new Error('Se esperaba una petición como cadena.');
      const url = new URL(input);
      const pagina = url.searchParams.get('pagina');
      if (pagina === '2')
        return Response.json({
          totalFilas: 202,
          pagina: 2,
          tamanioPagina: 200,
          resultados: [ibuprofeno67939],
        });
      return Response.json(busquedaAtc);
    });
    const d = datos(
      await llamar(createCimaMcp(fetchImpl), 'buscar_medicamentos', {
        atc: 'M01AE01',
        pagina: 2,
      }),
    );
    expect(new URL(String(fetchImpl.mock.calls[0]?.[0])).searchParams.get('pagina')).toBe('2');
    expect(d).toMatchObject({
      total: 202,
      pagina: 2,
      paginas: 2,
      devueltos: 1,
      hay_mas: false,
      aviso: undefined,
    });
  });

  it('accepts long registration numbers and pre-1970 dates without dropping the whole search', async () => {
    const r = await llamar(createCimaMcp(conCima(busquedaAspirina)), 'buscar_medicamentos', {
      nombre: 'aspirina',
    });
    expect(r.isError).toBeUndefined();
    const d = datos(r);
    expect(d).toMatchObject({ total: 17, devueltos: 2, hay_mas: false });
    expect(d.resultados[0]).toMatchObject({
      nregistro: '2011',
      estado: { autorizado: '1922-07-01', revocado: null, suspendido: null },
      comercializado: true,
      problemas_suministro: true,
      fecha_actualizacion: null,
    });
    expect(d.resultados[1]).toMatchObject({
      nregistro: '1231791001',
      estado: { autorizado: '2024-07-05', revocado: null, suspendido: null },
    });
  });

  it('normalizes a lowercase ATC code in the query', async () => {
    const fetchImpl = conCima(busquedaAtc);
    const d = datos(
      await llamar(createCimaMcp(fetchImpl), 'buscar_medicamentos', { atc: ' m01ae01 ' }),
    );
    expect(primeraUrl(fetchImpl).searchParams.get('atc')).toBe('M01AE01');
    expect(d.filtros).toEqual({ nombre: null, atc: 'M01AE01' });
  });

  it('sanitizes the name and rejects filters that say nothing before fetching', async () => {
    const fetchImpl = conCima(busquedaIbuprofeno);
    await llamar(createCimaMcp(fetchImpl), 'buscar_medicamentos', {
      nombre: '  ibuprofeno\n&atc=M01AE01  ',
    });
    expect(primeraUrl(fetchImpl).searchParams.get('nombre')).toBe('ibuprofeno &atc=M01AE01');
    expect(primeraUrl(fetchImpl).searchParams.has('atc')).toBe(false);
    const vacio = await llamar(createCimaMcp(fetchImpl), 'buscar_medicamentos', {
      nombre: '   ',
      atc: '',
    });
    expect(vacio).toMatchObject({
      isError: true,
      content: [{ text: 'Indica al menos un filtro: nombre del medicamento o código ATC.' }],
    });
    const sinFiltro = await llamar(createCimaMcp(fetchImpl), 'buscar_medicamentos', {});
    expect(sinFiltro).toMatchObject({
      isError: true,
      content: [{ text: 'Indica al menos un filtro: nombre del medicamento o código ATC.' }],
    });
    const malAtc = await llamar(createCimaMcp(fetchImpl), 'buscar_medicamentos', {
      atc: 'M01AE0',
    });
    expect(malAtc).toMatchObject({
      isError: true,
      content: [{ text: 'El código ATC no es válido (por ejemplo M01AE01).' }],
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('returns the detail with ingredients, ATC codes, routes and documents', async () => {
    const fetchImpl = conCima(busquedaIbuprofeno, detalle67939);
    const r = await llamar(createCimaMcp(fetchImpl), 'ver_medicamento', { nregistro: ' 67939 ' });
    expect(r.isError).toBeUndefined();
    const d = datos(r);
    const url = primeraUrl(fetchImpl);
    expect(url.origin + url.pathname).toBe('https://cima.aemps.es/cima/rest/medicamento');
    expect(url.searchParams.get('nregistro')).toBe('67939');
    expect(d).toMatchObject({
      nregistro: '67939',
      fecha_actualizacion: '2024-11-15T06:56:10.000Z',
      forma_farmaceutica: 'GRANULADO PARA SOLUCIÓN ORAL',
      vias_administracion: ['VÍA ORAL'],
    });
    expect(d.principios_activos).toEqual([{ nombre: 'IBUPROFENO', cantidad: '600', unidad: 'mg' }]);
    expect(d.atcs.map((a: { codigo: string }) => a.codigo)).toEqual(['M01A', 'M01AE', 'M01AE01']);
    expect(d.documentos.ficha_tecnica.pdf).toBe(
      'https://cima.aemps.es/cima/pdfs/ft/67939/FT_67939.pdf',
    );
  });

  it('translates a 204 into a not-found message', async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => new Response(null, { status: 204 }));
    const r = await llamar(createCimaMcp(fetchImpl), 'ver_medicamento', { nregistro: '999999' });
    expect(r).toMatchObject({
      isError: true,
      content: [{ text: 'No se ha encontrado ese número de registro.' }],
    });
  });

  it('accepts a registration number with letters, spaces or hyphens and sends it trimmed', async () => {
    const fetchImpl = conCima(busquedaIbuprofeno, {
      ...detalle67939,
      nregistro: '40 400-95-96',
    });
    const r = await llamar(createCimaMcp(fetchImpl), 'ver_medicamento', {
      nregistro: ' 40 400-95-96 ',
    });
    expect(r.isError).toBeUndefined();
    expect(primeraUrl(fetchImpl).searchParams.get('nregistro')).toBe('40 400-95-96');
  });

  it('rejects a blank or oversized registration number before fetching', async () => {
    const fetchImpl = conCima(busquedaIbuprofeno);
    const vacio = await llamar(createCimaMcp(fetchImpl), 'ver_medicamento', { nregistro: '   ' });
    expect(vacio.isError).toBe(true);
    const largo = await llamar(createCimaMcp(fetchImpl), 'ver_medicamento', {
      nregistro: '1'.repeat(33),
    });
    expect(largo.isError).toBe(true);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('drops document links outside cima.aemps.es or with credentials or a port', async () => {
    const r = await llamar(
      createCimaMcp(
        conCima(busquedaIbuprofeno, {
          ...detalle67939,
          docs: [
            { tipo: 1, url: 'https://ejemplo.es/ft.pdf', urlHtml: 'https://ejemplo.es/ft.html' },
            { tipo: 2, url: 'https://cima.aemps.es:8443/pdfs/p.pdf' },
            { tipo: 2, url: 'https://usuario@cima.aemps.es/pdfs/p.pdf' },
            { tipo: 2, url: 'http://cima.aemps.es/pdfs/p.pdf' },
            prospecto67939,
          ],
        }),
      ),
      'ver_medicamento',
      { nregistro: '67939' },
    );
    const d = datos(r);
    expect(d.documentos).toEqual({
      ficha_tecnica: { pdf: null, html: null, fecha: null },
      prospecto: {
        pdf: 'https://cima.aemps.es/cima/pdfs/p/67939/P_67939.pdf',
        html: 'https://cima.aemps.es/cima/dochtml/p/67939/P_67939.html',
        fecha: '2024-11-15T06:56:10.000Z',
      },
    });
    expect(d.fecha_actualizacion).toBe('2024-11-15T06:56:10.000Z');
  });

  it('says what happened when the source is down, throttled or unreadable', async () => {
    const caida = await llamar(
      createCimaMcp(
        vi.fn<typeof fetch>(async () => {
          throw new Error('se cortó la red');
        }),
      ),
      'buscar_medicamentos',
      { nombre: 'ibuprofeno' },
    );
    expect(caida).toMatchObject({
      isError: true,
      content: [{ text: 'CIMA no responde. Prueba más tarde.' }],
    });
    const saturada = await llamar(
      createCimaMcp(vi.fn<typeof fetch>(async () => new Response(null, { status: 429 }))),
      'buscar_medicamentos',
      { nombre: 'ibuprofeno' },
    );
    expect(saturada).toMatchObject({
      isError: true,
      content: [{ text: 'CIMA recibe demasiadas consultas. Prueba más tarde.' }],
    });
    const otroError = await llamar(
      createCimaMcp(vi.fn<typeof fetch>(async () => new Response(null, { status: 500 }))),
      'buscar_medicamentos',
      { nombre: 'ibuprofeno' },
    );
    expect(otroError).toMatchObject({
      isError: true,
      content: [{ text: 'CIMA respondió 500.' }],
    });
    const ilegible = await llamar(
      createCimaMcp(conCima({ totalFilas: 'no', resultados: [] })),
      'buscar_medicamentos',
      { nombre: 'ibuprofeno' },
    );
    expect(ilegible).toMatchObject({
      isError: true,
      content: [{ text: 'CIMA respondió algo que no se puede leer. Prueba más tarde.' }],
    });
  });

  it('reuses the cached answer for a repeated question and does not cache a failure', async () => {
    const fetchImpl = conCima(busquedaIbuprofeno);
    const server = createCimaMcp(fetchImpl);
    const primera = datos(await llamar(server, 'buscar_medicamentos', { nombre: 'ibuprofeno' }));
    const segunda = datos(await llamar(server, 'buscar_medicamentos', { nombre: 'ibuprofeno' }));
    expect(segunda).toEqual(primera);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const opciones = fetchImpl.mock.calls[0]?.[1];
    expect(opciones).toMatchObject({ redirect: 'error', cache: 'no-store' });
    expect(opciones?.signal).toBeInstanceOf(AbortSignal);

    const fallo = vi.fn<typeof fetch>(async () => new Response(null, { status: 500 }));
    const sinCache = createCimaMcp(fallo);
    await llamar(sinCache, 'ver_medicamento', { nregistro: '67939' });
    await llamar(sinCache, 'ver_medicamento', { nregistro: '67939' });
    expect(fallo).toHaveBeenCalledTimes(2);
  });
});
