// @vitest-environment node
// BOCYL sin red: recortes de la respuesta real del número 229/2026 (26 de noviembre de 2026),
// solo metadatos de consejerías y universidades, sin datos personales.
import { describe, expect, it, vi } from 'vitest';
import { createBocylMcp } from './bocyl';

// Una llamada a una herramienta por el handler MCP, como la hace un asistente.
async function llamar(
  server: ReturnType<typeof createBocylMcp>,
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
  // La respuesta puede venir como SSE (`data: …`) o como JSON directo.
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

const mae = {
  no_edicion: '229/2026',
  fecha_publicacion: '2026-11-26',
  seccion: 'I. COMUNIDAD DE CASTILLA Y LEÓN',
  subseccion: 'A. DISPOSICIONES GENERALES',
  apartado: null,
  organismo: 'CONSEJERÍA DE MEDIO AMBIENTE Y ENERGÍA',
  suborganismo: null,
  rango: 'ORDEN',
  no_oficial: 'MAE/1198/2026',
  fecha_disposicion: '2026-11-06',
  titulo:
    'CORRECCIÓN de errores de la Orden MAE/1198/2026, de 6 de noviembre, por la que se desarrolla la estructura orgánica de los servicios centrales de la Consejería de Medio Ambiente y Energía.',
  pagina_inicial: 10,
  pagina_final: 10,
  enlace_fichero_pdf: 'http://bocyl.jcyl.es/boletines/2026/11/26/pdf/BOCYL-D-26112026-229-1.pdf',
  enlace_fichero_xml: 'http://bocyl.jcyl.es/boletines/2026/11/26/xml/BOCYL-D-26112026-229-1.xml',
  enlace_fichero_html: 'http://bocyl.jcyl.es/html/2026/11/26/html/BOCYL-D-26112026-229-1.do',
};
const cyt2070 = {
  ...mae,
  subseccion: 'B. AUTORIDADES Y PERSONAL',
  apartado: 'B.1. Nombramientos, Situaciones e Incidencias',
  organismo: 'CONSEJERÍA DE CULTURA, TURISMO Y DEPORTE',
  no_oficial: 'CYT/2070/2026',
  fecha_disposicion: '2026-11-23',
  titulo:
    'ORDEN CYT/2070/2026, de 23 de noviembre, por la que se resuelve convocatoria pública para cubrir, mediante el sistema de libre designación, el puesto de trabajo que se cita.',
  pagina_inicial: 11,
  pagina_final: 13,
  enlace_fichero_pdf: 'http://bocyl.jcyl.es/boletines/2026/11/26/pdf/BOCYL-D-26112026-229-2.pdf',
  enlace_fichero_xml: 'http://bocyl.jcyl.es/boletines/2026/11/26/xml/BOCYL-D-26112026-229-2.xml',
  enlace_fichero_html: 'http://bocyl.jcyl.es/html/2026/11/26/html/BOCYL-D-26112026-229-2.do',
};
const edu = {
  ...cyt2070,
  apartado: 'B.2. Oposiciones y Concursos',
  organismo: 'CONSEJERÍA DE EDUCACIÓN',
  no_oficial: 'EDU/1273/2026',
  titulo:
    'ORDEN EDU/1273/2026, de 23 de noviembre, por la que se convoca procedimiento selectivo de ingreso y adquisición de nuevas especialidades, así como procedimiento de baremación para la constitución de listas de aspirantes a ocupar puestos docentes en régimen de interinidad y procedimiento de acreditación de la competencia lingüística en lenguas extranjeras en el cuerpo de maestros.',
  pagina_inicial: 17,
  pagina_final: 121,
  enlace_fichero_pdf: 'http://bocyl.jcyl.es/boletines/2026/11/26/pdf/BOCYL-D-26112026-229-4.pdf',
  enlace_fichero_xml: 'http://bocyl.jcyl.es/boletines/2026/11/26/xml/BOCYL-D-26112026-229-4.xml',
  enlace_fichero_html: 'http://bocyl.jcyl.es/html/2026/11/26/html/BOCYL-D-26112026-229-4.do',
};
const cyt1271 = {
  ...cyt2070,
  no_oficial: 'CYT/1271/2026',
  titulo:
    'ORDEN CYT/1271/2026, de 23 de noviembre, por la que se anuncia convocatoria pública para cubrir, mediante el sistema de libre designación, el puesto de trabajo que se cita.',
  pagina_inicial: 122,
  pagina_final: 124,
  enlace_fichero_pdf: 'http://bocyl.jcyl.es/boletines/2026/11/26/pdf/BOCYL-D-26112026-229-5.pdf',
  enlace_fichero_xml: 'http://bocyl.jcyl.es/boletines/2026/11/26/xml/BOCYL-D-26112026-229-5.xml',
  enlace_fichero_html: 'http://bocyl.jcyl.es/html/2026/11/26/html/BOCYL-D-26112026-229-5.do',
};
const ule = {
  ...cyt2070,
  organismo: 'UNIVERSIDAD DE LEÓN',
  rango: 'RESOLUCIÓN',
  no_oficial: null,
  titulo:
    'RESOLUCIÓN de 23 de noviembre de 2026, del Rectorado de la Universidad de León, por la que se aprueba la lista provisional de admitidos y excluidos al concurso público convocado para el ingreso a plaza de personal docente e investigador contratado en la figura de Profesor Permanente Laboral, convocado por Resolución de 3 de noviembre de 2026.',
  pagina_inicial: 128,
  pagina_final: 129,
  enlace_fichero_pdf: 'http://bocyl.jcyl.es/boletines/2026/11/26/pdf/BOCYL-D-26112026-229-7.pdf',
  enlace_fichero_xml: 'http://bocyl.jcyl.es/boletines/2026/11/26/xml/BOCYL-D-26112026-229-7.xml',
  enlace_fichero_html: 'http://bocyl.jcyl.es/html/2026/11/26/html/BOCYL-D-26112026-229-7.do',
};
const dia229 = [mae, cyt2070, edu, cyt1271, ule];

// El número 230 (27-nov) era el último cargado el día que se sondeó la fuente.
const frescura229 = {
  total_count: 66189,
  results: [{ fecha_publicacion: '2026-11-27', no_edicion: '230/2026' }],
};

// La frescura es la única petición con `select`: lo demás es el día o la búsqueda, según el test.
const conFuente = (respuesta: unknown) =>
  vi.fn<typeof fetch>(async (input) => {
    if (typeof input !== 'string') throw new Error('Se esperaba una petición como cadena.');
    return Response.json(new URL(input).searchParams.has('select') ? frescura229 : respuesta);
  });

// La URL de la primera petición, que el servidor manda como cadena.
const primeraUrl = (fetchImpl: ReturnType<typeof conFuente>) => {
  const peticion = fetchImpl.mock.calls[0]?.[0];
  if (typeof peticion !== 'string') throw new Error('Se esperaba una petición como cadena.');
  return new URL(peticion);
};

describe('BOCYL', () => {
  it('flattens the day summary and filters it by section and by title words', async () => {
    const fetchImpl = conFuente({ total_count: 42, results: dia229 });
    const server = createBocylMcp(fetchImpl);
    const sumario = datos(await llamar(server, 'sumario_bocyl', { fecha: '2026-11-26' }));
    expect(sumario).toMatchObject({
      fecha: '2026-11-26',
      numero: '229/2026',
      dataset_actualizado_hasta: '2026-11-27',
      total: 5,
    });
    expect(sumario.disposiciones[0]).toMatchObject({
      numero: '229/2026',
      seccion: 'I. COMUNIDAD DE CASTILLA Y LEÓN',
      subseccion: 'A. DISPOSICIONES GENERALES',
      apartado: null,
      organismo: 'CONSEJERÍA DE MEDIO AMBIENTE Y ENERGÍA',
      suborganismo: null,
      rango: 'ORDEN',
      numero_oficial: 'MAE/1198/2026',
      fecha_disposicion: '2026-11-06',
      pagina_inicial: 10,
      pagina_final: 10,
      titulo: mae.titulo,
    });
    const diaUrl = primeraUrl(fetchImpl);
    expect(diaUrl.searchParams.get('where')).toBe(`fecha_publicacion=date'2026-11-26'`);
    expect(diaUrl.searchParams.get('order_by')).toBe('pagina_inicial,enlace_fichero_html');
    expect(diaUrl.searchParams.get('limit')).toBe('100');
    expect(diaUrl.searchParams.get('offset')).toBe('0');
    // El filtro de sección va en cliente: en el 229 no hay nada de la sección V, y no es un día sin BOCYL.
    const vacia = datos(
      await llamar(server, 'sumario_bocyl', { fecha: '2026-11-26', seccion: 'V' }),
    );
    expect(vacia).toMatchObject({ total: 0, disposiciones: [] });
    expect(vacia.nota).toBeUndefined();
    // Sin tildes ni mayúsculas: dos órdenes de Cultura y Turismo anuncian la convocatoria.
    const convocatorias = datos(
      await llamar(server, 'sumario_bocyl', { fecha: '2026-11-26', q: 'CONVOCATORIA' }),
    );
    expect(convocatorias.total).toBe(2);
    expect(
      convocatorias.disposiciones.map((d: { numero_oficial: string }) => d.numero_oficial),
    ).toEqual(['CYT/2070/2026', 'CYT/1271/2026']);
  });

  it('reads every page of a day with more than 100 dispositions', async () => {
    const total = 316;
    const dia = Array.from({ length: total }, (_, i) => ({
      ...mae,
      no_edicion: '250/2022',
      fecha_publicacion: '2022-12-30',
      seccion: i === total - 1 ? 'V. OTROS ANUNCIOS' : mae.seccion,
      no_oficial: `MAE/${i + 1}/2022`,
      titulo: i === total - 1 ? 'ORDEN sobre OPOSICIONES docentes' : `Disposición número ${i + 1}`,
      pagina_inicial: 88000 + i,
    }));
    const fetchImpl = vi.fn<typeof fetch>(async (input) => {
      if (typeof input !== 'string') throw new Error('Se esperaba una petición como cadena.');
      const url = new URL(input);
      if (url.searchParams.has('select')) return Response.json(frescura229);
      const offset = Number(url.searchParams.get('offset'));
      const limit = Number(url.searchParams.get('limit'));
      expect(limit).toBe(100);
      return Response.json({ total_count: total, results: dia.slice(offset, offset + limit) });
    });
    const server = createBocylMcp(fetchImpl);
    const completo = datos(await llamar(server, 'sumario_bocyl', { fecha: '2022-12-30' }));
    expect(completo).toMatchObject({ total: 316, numero: '250/2022' });
    expect(completo.disposiciones).toHaveLength(316);
    expect(completo.disposiciones.at(-1).numero_oficial).toBe('MAE/316/2022');
    expect(completo.aviso).toBeUndefined();
    const offsets = fetchImpl.mock.calls
      .map(([input]) => new URL(input as string))
      .filter((url) => !url.searchParams.has('select'))
      .map((url) => Number(url.searchParams.get('offset')))
      .sort((a, b) => a - b);
    expect(offsets).toEqual([0, 100, 200, 300]);
    // Los filtros por sección y por título también ven las páginas siguientes a la primera.
    const porTitulo = datos(
      await llamar(server, 'sumario_bocyl', { fecha: '2022-12-30', q: 'oposiciones' }),
    );
    expect(porTitulo.total).toBe(1);
    expect(porTitulo.disposiciones[0].numero_oficial).toBe('MAE/316/2022');
    const porSeccion = datos(
      await llamar(server, 'sumario_bocyl', { fecha: '2022-12-30', seccion: 'V' }),
    );
    expect(porSeccion.total).toBe(1);
    expect(porSeccion.disposiciones[0].numero_oficial).toBe('MAE/316/2022');
  });

  it('warns when a day exceeds the page cap instead of silently cutting it', async () => {
    const total = 2001;
    const fetchImpl = vi.fn<typeof fetch>(async (input) => {
      if (typeof input !== 'string') throw new Error('Se esperaba una petición como cadena.');
      const url = new URL(input);
      if (url.searchParams.has('select')) return Response.json(frescura229);
      const offset = Number(url.searchParams.get('offset'));
      const limit = Number(url.searchParams.get('limit'));
      const cantidad = Math.max(0, Math.min(limit, total - offset));
      return Response.json({
        total_count: total,
        results: Array.from({ length: cantidad }, (_, i) => ({
          ...mae,
          no_oficial: `MAE/${offset + i + 1}/2022`,
        })),
      });
    });
    const sumario = datos(
      await llamar(createBocylMcp(fetchImpl), 'sumario_bocyl', { fecha: '2022-12-30' }),
    );
    expect(sumario.total).toBe(2000);
    expect(sumario.disposiciones).toHaveLength(2000);
    expect(sumario.aviso).toContain('2001');
    expect(sumario.aviso).toContain('2000');
  });

  it('tolerates null organismo and pagina_inicial in a record', async () => {
    const conNulos = [
      { ...mae, fecha_publicacion: '2024-06-17', organismo: null },
      { ...ule, fecha_publicacion: '2024-06-17', pagina_inicial: null },
    ];
    const sumario = datos(
      await llamar(
        createBocylMcp(conFuente({ total_count: 2, results: conNulos })),
        'sumario_bocyl',
        { fecha: '2024-06-17' },
      ),
    );
    expect(sumario.total).toBe(2);
    expect(sumario.nota).toBeUndefined();
    expect(sumario.disposiciones[0].organismo).toBeNull();
    expect(sumario.disposiciones[1].pagina_inicial).toBeNull();
  });

  it('distinguishes a not-yet-loaded issue from a day without BOCYL', async () => {
    const server = createBocylMcp(conFuente({ total_count: 0, results: [] }));
    const pendiente = datos(await llamar(server, 'sumario_bocyl', { fecha: '2026-11-28' }));
    expect(pendiente.nota).toBe(
      'El número del 2026-11-28 aún no está cargado en el dataset (va con algunas horas de retraso). El último número cargado es del 2026-11-27.',
    );
    expect(pendiente.numero).toBeNull();
    const finde = datos(await llamar(server, 'sumario_bocyl', { fecha: '2026-11-22' }));
    expect(finde.nota).toBe('No hubo BOCYL ese día (no se publica sábados ni domingos).');
  });

  it('rejects dates before the dataset starts without asking', async () => {
    const fetchImpl = conFuente({ total_count: 0, results: [] });
    const r = await llamar(createBocylMcp(fetchImpl), 'sumario_bocyl', { fecha: '2019-12-31' });
    expect(r.isError).toBe(true);
    expect(r.content[0]?.text).toBe(
      'El dataset empieza el 2020-01-02: no hay BOCYL anterior a esa fecha.',
    );
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('cannot break the query with quotes and wildcards', async () => {
    const fetchImpl = conFuente({ total_count: 42, results: [edu] });
    const r = await llamar(createBocylMcp(fetchImpl), 'buscar_bocyl', {
      q: `transporte'%_" escolar\\`,
      organismo: `consejería de educación'%_"\\`,
      rango: 'ORDEN',
      desde: '2026-11-01',
      hasta: '2026-11-30',
    });
    expect(r.isError).toBeUndefined();
    const url = primeraUrl(fetchImpl);
    expect(url.searchParams.get('where')).toBe(
      `titulo like '%transporte%' and titulo like '%escolar%' and organismo like '%consejería de educación%' and rango = 'ORDEN' and fecha_publicacion >= date'2026-11-01' and fecha_publicacion <= date'2026-11-30'`,
    );
    expect(url.searchParams.get('order_by')).toBe('fecha_publicacion desc,pagina_inicial');
    expect(datos(r).resultados).toHaveLength(1);
  });

  it('rejects a lowercase rango before asking', async () => {
    const fetchImpl = conFuente({ total_count: 0, results: [] });
    const r = await llamar(createBocylMcp(fetchImpl), 'buscar_bocyl', { rango: 'orden' });
    expect(r.isError).toBe(true);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('sends the right offset and reports the total', async () => {
    const fetchImpl = conFuente({ total_count: 42, results: [cyt1271, ule] });
    const d = datos(
      await llamar(createBocylMcp(fetchImpl), 'buscar_bocyl', {
        q: 'convocatoria',
        pagina: 3,
        limite: 2,
      }),
    );
    const url = primeraUrl(fetchImpl);
    expect(url.searchParams.get('limit')).toBe('2');
    expect(url.searchParams.get('offset')).toBe('4');
    expect(d).toMatchObject({
      pagina: 3,
      limite: 2,
      total: 42,
      paginas: 21,
      dataset_actualizado_hasta: '2026-11-27',
    });
    expect(d.resultados).toHaveLength(2);
  });

  it('rewrites the official links to https', async () => {
    const fetchImpl = conFuente({ total_count: 42, results: dia229 });
    const d = datos(
      await llamar(createBocylMcp(fetchImpl), 'sumario_bocyl', { fecha: '2026-11-26' }),
    );
    expect(d.disposiciones[0].enlaces).toEqual({
      pdf: 'https://bocyl.jcyl.es/boletines/2026/11/26/pdf/BOCYL-D-26112026-229-1.pdf',
      xml: 'https://bocyl.jcyl.es/boletines/2026/11/26/xml/BOCYL-D-26112026-229-1.xml',
      html: 'https://bocyl.jcyl.es/html/2026/11/26/html/BOCYL-D-26112026-229-1.do',
    });
    for (const disposicion of d.disposiciones)
      for (const enlace of Object.values(disposicion.enlaces))
        expect(enlace).toMatch(/^https:\/\/bocyl\.jcyl\.es\//);
  });

  it('drops links with an explicit port or embedded credentials', async () => {
    const fetchImpl = conFuente({
      total_count: 42,
      results: [
        {
          ...mae,
          enlace_fichero_pdf: 'http://bocyl.jcyl.es:8080/trampa.pdf',
          enlace_fichero_xml: 'http://usuario@bocyl.jcyl.es/trampa.xml',
        },
      ],
    });
    const d = datos(
      await llamar(createBocylMcp(fetchImpl), 'sumario_bocyl', { fecha: '2026-11-26' }),
    );
    expect(d.disposiciones[0].enlaces).toEqual({
      pdf: null,
      xml: null,
      html: 'https://bocyl.jcyl.es/html/2026/11/26/html/BOCYL-D-26112026-229-1.do',
    });
  });

  it('answers a repeated question without asking again', async () => {
    const fetchImpl = conFuente({ total_count: 42, results: dia229 });
    const server = createBocylMcp(fetchImpl);
    await llamar(server, 'sumario_bocyl', { fecha: '2026-11-26' });
    await llamar(server, 'sumario_bocyl', { fecha: '2026-11-26' });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('refuses an empty search and a reversed range before asking', async () => {
    const fetchImpl = conFuente({ total_count: 0, results: [] });
    const server = createBocylMcp(fetchImpl);
    const sinFiltro = await llamar(server, 'buscar_bocyl', {});
    expect(sinFiltro).toMatchObject({
      isError: true,
      content: [
        { text: 'Indica al menos qué buscar: palabras del título, organismo, rango o fechas.' },
      ],
    });
    const alReves = await llamar(server, 'buscar_bocyl', {
      desde: '2026-11-30',
      hasta: '2026-11-01',
    });
    expect(alReves).toMatchObject({
      isError: true,
      content: [{ text: 'La fecha inicial debe ser anterior o igual a la final.' }],
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('says what happened when the source is down, throttled or unreadable', async () => {
    const caida = await llamar(
      createBocylMcp(
        vi.fn<typeof fetch>(async () => {
          throw new Error('se cortó la red');
        }),
      ),
      'sumario_bocyl',
      { fecha: '2026-11-26' },
    );
    expect(caida).toMatchObject({
      isError: true,
      content: [{ text: 'La fuente no responde. Prueba más tarde.' }],
    });
    const saturada = await llamar(
      createBocylMcp(vi.fn<typeof fetch>(async () => new Response(null, { status: 429 }))),
      'sumario_bocyl',
      { fecha: '2026-11-26' },
    );
    expect(saturada).toMatchObject({
      isError: true,
      content: [{ text: 'Demasiadas consultas seguidas. Espera unos segundos.' }],
    });
    const ilegible = await llamar(
      createBocylMcp(conFuente({ total_count: 'no', results: [] })),
      'sumario_bocyl',
      { fecha: '2026-11-26' },
    );
    expect(ilegible).toMatchObject({
      isError: true,
      content: [{ text: 'La fuente respondió algo que no se puede leer. Prueba más tarde.' }],
    });
  });
});
