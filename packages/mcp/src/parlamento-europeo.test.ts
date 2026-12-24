// @vitest-environment node
// Parlamento Europeo sin red: recortes de las respuestas reales de la API v2 (JSON-LD), sin datos
// personales más allá del nombre público de los cargos. Solo se comprueba el contrato del servidor.
import { describe, expect, it, vi } from 'vitest';
import { createParlamentoEuropeoMcp } from './parlamento-europeo';

async function llamar(
  server: ReturnType<typeof createParlamentoEuropeoMcp>,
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

const diputados = {
  data: [
    {
      id: 'person/22418',
      type: 'Person',
      identifier: '22418',
      label: 'Esther HERRANZ GARCÍA',
      familyName: 'Herranz García',
      givenName: 'Esther',
      sortLabel: 'HERRANZGARCIA',
      'api:country-of-representation': 'ES',
      'api:political-group': 'PPE',
    },
    {
      id: 'person/24942',
      type: 'Person',
      identifier: '24942',
      label: 'Ana MIRANDA PAZ',
      familyName: 'Miranda Paz',
      givenName: 'Ana',
      sortLabel: 'MIRANDA ANA',
      'api:country-of-representation': 'ES',
      'api:political-group': 'Verts/ALE',
    },
  ],
  '@context': [{ data: '@graph', '@base': 'https://data.europarl.europa.eu/' }],
};

const pdfEs = {
  id: 'eli/dl/doc/TA-10-2025-0328/es/pdf',
  type: 'Manifestation',
  media_type: 'https://www.iana.org/assignments/media-types/application/pdf',
  is_exemplified_by: 'distribution/doc/TA-10-2025-0328_es.pdf',
};
const docxEs = {
  id: 'eli/dl/doc/TA-10-2025-0328/es/docx',
  type: 'Manifestation',
  media_type:
    'https://www.iana.org/assignments/media-types/application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  is_exemplified_by: 'distribution/doc/TA-10-2025-0328_es.docx',
};
const pdfEn = {
  id: 'eli/dl/doc/TA-10-2025-0328/en/pdf',
  type: 'Manifestation',
  media_type: 'https://www.iana.org/assignments/media-types/application/pdf',
  is_exemplified_by: 'https://www.europarl.europa.eu/doceo/document/TA-10-2025-0328_EN.pdf',
};

const texto = {
  id: 'eli/dl/doc/TA-10-2025-0328',
  type: 'Work',
  parliamentary_term: 'org/ep-10',
  document_date: '2025-12-16',
  epNumber: 'PE779.398',
  label: 'T10-0328/2025',
  title_dcterms: {
    es: 'Remolacha azucarera modificada genéticamente KWS20-1',
    en: 'Genetically modified sugar beet KWS20-1',
  },
  is_realized_by: [
    { id: 'eli/dl/doc/TA-10-2025-0328/es', type: 'Expression', is_embodied_by: [pdfEs, docxEs] },
    { id: 'eli/dl/doc/TA-10-2025-0328/en', type: 'Expression', is_embodied_by: [pdfEn] },
  ],
};
const textos = { data: [texto] };

const conParlamento = (respuestas: Record<string, unknown>, status = 200) =>
  vi.fn<typeof fetch>(async (input) => {
    if (typeof input !== 'string') throw new Error('Se esperaba una petición como cadena.');
    const url = new URL(input);
    if (status !== 200) return new Response(null, { status });
    const respuesta = respuestas[url.pathname];
    if (respuesta === undefined) return new Response(null, { status: 404 });
    return Response.json(respuesta);
  });

const primeraUrl = (fetchImpl: ReturnType<typeof conParlamento>) => {
  const peticion = fetchImpl.mock.calls[0]?.[0];
  if (typeof peticion !== 'string') throw new Error('Se esperaba una petición como cadena.');
  return new URL(peticion);
};

describe('Parlamento Europeo', () => {
  it('lista los eurodiputados en activo con filtros y sin datos personales', async () => {
    const fetchImpl = conParlamento({ '/api/v2/meps/show-current': diputados });
    const r = await llamar(createParlamentoEuropeoMcp(fetchImpl), 'eurodiputados_actuales', {
      pais: 'es',
      grupo: 'PPE',
      limite: 2,
    });
    expect(r.isError).toBeUndefined();
    const url = primeraUrl(fetchImpl);
    expect(url.pathname).toBe('/api/v2/meps/show-current');
    expect(url.searchParams.get('country-of-representation')).toBe('ES');
    expect(url.searchParams.get('political-group')).toBe('PPE');
    expect(url.searchParams.get('limit')).toBe('2');
    expect(url.searchParams.get('offset')).toBe('0');
    const opciones = fetchImpl.mock.calls[0]?.[1];
    const cabeceras = new Headers(opciones?.headers);
    expect(cabeceras.get('accept')).toBe('application/ld+json');
    expect(cabeceras.get('user-agent')).toContain('reforma-digital-mcp');
    const d = datos(r);
    expect(d).toMatchObject({ total_devuelto: 2, siguiente_offset: 2 });
    expect(d.eurodiputados[0]).toEqual({
      id: 'person/22418',
      identificador: '22418',
      nombre: 'Esther HERRANZ GARCÍA',
      nombre_pila: 'Esther',
      apellidos: 'Herranz García',
      pais: 'ES',
      grupo_politico: 'PPE',
    });
    // Nada de correo, nacimiento, foto ni ciudadanía.
    expect(Object.keys(d.eurodiputados[0]).sort()).toEqual([
      'apellidos',
      'grupo_politico',
      'id',
      'identificador',
      'nombre',
      'nombre_pila',
      'pais',
    ]);
  });

  it('busca textos aprobados por título e idioma y enlaza el PDF oficial', async () => {
    const fetchImpl = conParlamento({ '/api/v2/adopted-texts': textos });
    const r = await llamar(createParlamentoEuropeoMcp(fetchImpl), 'buscar_textos_aprobados', {
      titulo: 'remolacha',
      idioma: 'en',
    });
    const url = primeraUrl(fetchImpl);
    expect(url.pathname).toBe('/api/v2/adopted-texts');
    expect(url.searchParams.get('title')).toBe('remolacha');
    expect(url.searchParams.get('search-language')).toBe('en');
    expect(url.searchParams.get('language')).toBe('en');
    const d = datos(r);
    expect(d.textos[0]).toEqual({
      id: 'TA-10-2025-0328',
      numero_ep: 'PE779.398',
      fecha: '2025-12-16',
      titulo: 'Genetically modified sugar beet KWS20-1',
      pdf: 'https://www.europarl.europa.eu/doceo/document/TA-10-2025-0328_EN.pdf',
    });
    expect(d.siguiente_offset).toBeNull();
  });

  it('abre la ficha de un texto y sanea cada enlace documental', async () => {
    const conMalo = {
      data: {
        ...texto,
        is_realized_by: [
          {
            id: 'eli/dl/doc/TA-10-2025-0328/es',
            is_embodied_by: [
              pdfEs,
              { ...docxEs, is_exemplified_by: 'https://ejemplo.es/x.docx' },
              { ...pdfEs, id: 'x/http', is_exemplified_by: 'http://data.europarl.europa.eu/x.pdf' },
              {
                ...pdfEs,
                id: 'x/puerto',
                is_exemplified_by: 'https://data.europarl.europa.eu:8443/x.pdf',
              },
            ],
          },
        ],
      },
    };
    const fetchImpl = conParlamento({ '/api/v2/adopted-texts/TA-10-2025-0328': conMalo });
    const r = await llamar(createParlamentoEuropeoMcp(fetchImpl), 'ver_texto_aprobado', {
      id: 'ta-10-2025-0328',
    });
    expect(primeraUrl(fetchImpl).pathname).toBe('/api/v2/adopted-texts/TA-10-2025-0328');
    const d = datos(r);
    expect(d.titulos.es).toContain('Remolacha');
    expect(d.pdf).toBe('https://data.europarl.europa.eu/distribution/doc/TA-10-2025-0328_es.pdf');
    expect(d.documentos).toEqual([
      {
        idioma: 'es',
        formato: 'pdf',
        enlace: 'https://data.europarl.europa.eu/distribution/doc/TA-10-2025-0328_es.pdf',
      },
      {
        idioma: 'es',
        formato: 'vnd.openxmlformats-officedocument.wordprocessingml.document',
        enlace: null,
      },
      { idioma: 'es', formato: 'pdf', enlace: null },
      { idioma: 'es', formato: 'pdf', enlace: null },
    ]);
  });

  it('explica si la fuente limita, rechaza la consulta, cae o responde ilegible', async () => {
    const saturada = await llamar(
      createParlamentoEuropeoMcp(conParlamento({}, 429)),
      'buscar_textos_aprobados',
      {},
    );
    expect(saturada).toMatchObject({
      isError: true,
      content: [{ text: 'El Parlamento Europeo recibe demasiadas peticiones. Prueba más tarde.' }],
    });
    const mala = await llamar(
      createParlamentoEuropeoMcp(conParlamento({}, 400)),
      'buscar_textos_aprobados',
      {},
    );
    expect(mala).toMatchObject({
      isError: true,
      content: [{ text: 'La consulta no es válida: revisa los filtros y el idioma.' }],
    });
    const caida = await llamar(
      createParlamentoEuropeoMcp(
        vi.fn<typeof fetch>(async () => {
          throw new Error('se cortó la red');
        }),
      ),
      'buscar_textos_aprobados',
      {},
    );
    expect(caida).toMatchObject({
      isError: true,
      content: [{ text: 'El Parlamento Europeo no responde. Prueba más tarde.' }],
    });
    const ilegible = await llamar(
      createParlamentoEuropeoMcp(conParlamento({ '/api/v2/adopted-texts': { otra: 'cosa' } })),
      'buscar_textos_aprobados',
      {},
    );
    expect(ilegible).toMatchObject({
      isError: true,
      content: [
        { text: 'El Parlamento Europeo respondió algo que no se puede leer. Prueba más tarde.' },
      ],
    });
  });

  it('reutiliza la caché y no guarda un fallo', async () => {
    const fetchImpl = conParlamento({ '/api/v2/adopted-texts': textos });
    const servidor = createParlamentoEuropeoMcp(fetchImpl);
    await llamar(servidor, 'buscar_textos_aprobados', {});
    await llamar(servidor, 'buscar_textos_aprobados', {});
    expect(fetchImpl).toHaveBeenCalledTimes(1);

    const fallo = conParlamento({}, 500);
    const otro = createParlamentoEuropeoMcp(fallo);
    await llamar(otro, 'buscar_textos_aprobados', {});
    await llamar(otro, 'buscar_textos_aprobados', {});
    expect(fallo).toHaveBeenCalledTimes(2);
  });
});
