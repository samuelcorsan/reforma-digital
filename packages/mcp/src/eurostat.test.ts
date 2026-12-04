// @vitest-environment node
// Eurostat sin red: respuestas con la forma de la API de difusión (recortadas de las reales de
// une_rt_m, gov_10dd_edpt1 y nama_10_gdp) para lo que se puede romper al leerlas.
import { describe, expect, it, vi } from 'vitest';
import { buscarConjunto, datos, verDimensiones } from './eurostat';

const API = 'https://ec.europa.eu/eurostat/api/dissemination';

// El índice (toc/txt): carpetas, conjuntos y tablas, un mismo conjunto en dos carpetas y periodos
// de frecuencias distintas.
const toc = [
  '"title"\t"code"\t"type"\t"last update of data"\t"last table structure change"\t"data start"\t"data end"\t"values"',
  '"Database by themes"\t"data"\t"folder"\t" "\t" "\t" "\t" "\t',
  '"    Unemployment - monthly data - vintages from 2001 to 2020"\t"ei_lm_m_vtgfix"\t"dataset"\t"26.03.2024"\t"26.03.2024"\t"1980-01"\t"2020-11"\t123',
  '"    Unemployment by sex and age - monthly data"\t"une_rt_m"\t"dataset"\t"02.12.2026"\t"05.11.2026"\t"1983-01"\t"2026-10"\t761516',
  '"        Unemployment by sex and age - monthly data"\t"une_rt_m"\t"dataset"\t"02.12.2026"\t"05.11.2026"\t"1983-01"\t"2026-10"\t761516',
  '"    Population on 1 January"\t"tps00001"\t"table"\t"20.03.2026"\t"20.03.2026"\t"2014"\t"2025"\t407',
  '"    Labour market slack - quarterly data"\t"lfsi_sla_q"\t"dataset"\t"13.11.2026"\t"13.11.2026"\t"2009-Q1"\t"2026-Q3"\t9000',
  '"    Labour cost index - monthly data"\t"ei_lmlc_m"\t"dataset"\t"02.12.2026"\t"02.12.2026"\t"2000-01"\t"2026-10"\t9000',
].join('\n');

// dataflow/ESTAT/une_rt_m/latest?references=descendants&detail=referencepartial, recortado a dos
// dimensiones y sin las anotaciones que no se usan.
const estructura = `<?xml version="1.0" encoding="UTF-8"?><m:Structure xmlns:m="http://www.sdmx.org/resources/sdmxml/schemas/v2_1/message" xmlns:s="http://www.sdmx.org/resources/sdmxml/schemas/v2_1/structure" xmlns:c="http://www.sdmx.org/resources/sdmxml/schemas/v2_1/common"><m:Structures>
<s:Dataflows><s:Dataflow id="UNE_RT_M" agencyID="ESTAT" version="1.0"><c:Annotations><c:Annotation><c:AnnotationTitle>2026-10</c:AnnotationTitle><c:AnnotationType>OBS_PERIOD_OVERALL_LATEST</c:AnnotationType></c:Annotation><c:Annotation><c:AnnotationTitle>1983-01</c:AnnotationTitle><c:AnnotationType>OBS_PERIOD_OVERALL_OLDEST</c:AnnotationType></c:Annotation></c:Annotations><c:Name xml:lang="fr">Chômage par sexe et âge - données mensuelles</c:Name><c:Name xml:lang="en">Unemployment by sex and age - monthly data</c:Name></s:Dataflow></s:Dataflows>
<s:Codelists>
<s:Codelist agencyID="ESTAT" id="S_ADJ" version="1.12" isPartial="true"><c:Name xml:lang="en">Seasonal adjustment</c:Name><s:Code id="NSA"><c:Name xml:lang="en">Unadjusted data (i.e. neither seasonally adjusted nor calendar adjusted data)</c:Name></s:Code><s:Code id="SA"><c:Name xml:lang="de">Saisonbereinigte Daten</c:Name><c:Name xml:lang="en">Seasonally adjusted data, not calendar adjusted data</c:Name></s:Code></s:Codelist>
<s:Codelist agencyID="ESTAT" id="GEO" version="29.0" isPartial="true"><c:Name xml:lang="en">Geopolitical entity (reporting)</c:Name><s:Code id="EU27_2020"><c:Name xml:lang="en">European Union - 27 countries (from 2020)</c:Name></s:Code><s:Code id="ES"><c:Name xml:lang="en">Spain</c:Name></s:Code><s:Code id="FR"><c:Name xml:lang="en">France</c:Name></s:Code></s:Codelist>
<s:Codelist agencyID="ESTAT" id="OBS_FLAG" version="2.0" isPartial="true"><c:Name xml:lang="en">Observation flag.</c:Name><s:Code id="p"><c:Name xml:lang="en">provisional</c:Name></s:Code></s:Codelist>
</s:Codelists>
<s:DataStructures><s:DataStructure id="UNE_RT_M" agencyID="ESTAT" version="159.0"><s:DataStructureComponents><s:DimensionList id="DimensionDescriptor">
<s:Dimension id="s_adj" position="1"><s:ConceptIdentity><Ref agencyID="ESTAT" class="Concept" id="s_adj"/></s:ConceptIdentity><s:LocalRepresentation><s:Enumeration><Ref agencyID="ESTAT" class="Codelist" id="S_ADJ" package="codelist" version="1.12"/></s:Enumeration></s:LocalRepresentation></s:Dimension>
<s:Dimension id="geo" position="2"><s:ConceptIdentity><Ref agencyID="ESTAT" class="Concept" id="geo"/></s:ConceptIdentity><s:LocalRepresentation><s:Enumeration><Ref agencyID="ESTAT" class="Codelist" id="GEO" package="codelist" version="29.0"/></s:Enumeration></s:LocalRepresentation></s:Dimension>
<s:TimeDimension id="TIME_PERIOD" position="3"><s:LocalRepresentation><s:TextFormat textType="ObservationalTimePeriod"/></s:LocalRepresentation></s:TimeDimension>
</s:DimensionList></s:DataStructureComponents></s:DataStructure></s:DataStructures>
</m:Structures></m:Structure>`;

const dim = (label: string, labels: Record<string, string>) => ({
  label,
  category: {
    index: Object.fromEntries(Object.keys(labels).map((c, i) => [c, i])),
    label: labels,
  },
});
// nama_10_gdp de España y Francia en tres años, como lo da la API: `value` y `status` solo traen
// las celdas que tienen algo, por su posición en el cubo (geo × time, el tiempo el más rápido).
const pib = {
  version: '2.0',
  class: 'dataset',
  label: 'Gross domestic product (GDP) and main components - annual data',
  source: 'ESTAT',
  updated: '2026-12-02T23:00:00+0100',
  value: { '0': 1496277.0, '1': 1598588.0, '3': 2833826.4, '4': 2935236.2, '5': 2991055.9 },
  status: { '1': 'p', '2': 'c', '4': 'p', '5': 'bp' },
  id: ['freq', 'unit', 'na_item', 'geo', 'time'],
  size: [1, 1, 1, 2, 3],
  dimension: {
    freq: dim('Time frequency', { A: 'Annual' }),
    unit: dim('Unit of measure', { CP_MEUR: 'Current prices, million euro' }),
    na_item: dim('National accounts indicator (ESA 2010)', {
      B1GQ: 'Gross domestic product at market prices',
    }),
    geo: dim('Geopolitical entity (reporting)', { ES: 'Spain', FR: 'France' }),
    time: dim('Time', { '2023': '2023', '2024': '2024', '2025': '2025' }),
  },
  extension: {
    lang: 'EN',
    id: 'NAMA_10_GDP',
    status: { label: { p: 'provisional', c: 'confidential' } },
  },
};

describe('Eurostat', () => {
  it('searches datasets and tables once each, newest data first, and asks again after a failure or a day', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('', { status: 503 }))
      .mockResolvedValueOnce(new Response(toc));
    await expect(buscarConjunto(fetchImpl, 'unemployment')).rejects.toThrow('respondió 503');
    expect(await buscarConjunto(fetchImpl, 'unemployment monthly')).toEqual({
      total: 2,
      conjuntos: [
        {
          codigo: 'une_rt_m',
          nombre: 'Unemployment by sex and age - monthly data',
          actualizado: '2026-12-02',
          desde: '1983-01',
          hasta: '2026-10',
        },
        {
          codigo: 'ei_lm_m_vtgfix',
          nombre: 'Unemployment - monthly data - vintages from 2001 to 2020',
          actualizado: '2024-03-26',
          desde: '1980-01',
          hasta: '2020-11',
        },
      ],
    });
    expect((await buscarConjunto(fetchImpl, 'tps00001')).total).toBe(1);
    // Por el mes en que acaba cada periodo: el tercer trimestre acaba antes que octubre.
    const labour = await buscarConjunto(fetchImpl, 'labour');
    expect(labour.conjuntos.map((c) => c.codigo)).toEqual(['ei_lmlc_m', 'lfsi_sla_q']);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    // Un día después, el índice se vuelve a pedir: sus fechas ya no serían las de hoy.
    const ahora = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(ahora + 24 * 3600_000);
    fetchImpl.mockResolvedValueOnce(new Response(toc));
    await buscarConjunto(fetchImpl, 'labour');
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it('lists each dimension with its English names, and keeps whole the ones `q` does not match', async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => new Response(estructura));
    const result = await verDimensiones(fetchImpl, 'une_rt_m', 'spain');
    expect(fetchImpl).toHaveBeenCalledWith(
      `${API}/sdmx/2.1/dataflow/ESTAT/une_rt_m/latest?references=descendants&detail=referencepartial`,
      expect.anything(),
    );
    expect(result).toEqual({
      conjunto: 'UNE_RT_M',
      nombre: 'Unemployment by sex and age - monthly data',
      periodos: { desde: '1983-01', hasta: '2026-10' },
      dimensiones: [
        {
          id: 's_adj',
          nombre: 'Seasonal adjustment',
          total: 2,
          codigos: {
            NSA: 'Unadjusted data (i.e. neither seasonally adjusted nor calendar adjusted data)',
            SA: 'Seasonally adjusted data, not calendar adjusted data',
          },
          nota: undefined,
        },
        {
          id: 'geo',
          nombre: 'Geopolitical entity (reporting)',
          total: 3,
          codigos: { ES: 'Spain' },
          nota: undefined,
        },
      ],
    });
  });

  it('says which dataset does not exist instead of the bare status', async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => new Response('', { status: 404 }));
    await expect(verDimensiones(fetchImpl, 'nope_xx')).rejects.toThrow(
      'Eurostat no tiene el conjunto «nope_xx»',
    );
    await expect(datos(fetchImpl, 'nope_xx', ['ES'], 1)).rejects.toThrow('buscar_conjunto');
  });

  it('puts each value in its place of the cube with its period and flag, newest first', async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => Response.json(pib));
    const result = await datos(fetchImpl, 'nama_10_gdp', ['ES', 'FR'], 3, {
      UNIT: 'CP_MEUR',
      na_item: ['B1GQ'],
    });
    expect(fetchImpl).toHaveBeenCalledWith(
      `${API}/statistics/1.0/data/nama_10_gdp?format=JSON&lang=EN&lastTimePeriod=3&unit=CP_MEUR&na_item=B1GQ&geo=ES&geo=FR`,
      expect.anything(),
    );
    expect(result).toEqual({
      conjunto: 'Gross domestic product (GDP) and main components - annual data',
      actualizado: '2026-12-02T23:00:00+0100',
      fijas: {
        freq: 'Annual',
        unit: 'Current prices, million euro',
        na_item: 'Gross domestic product at market prices',
      },
      series: [
        {
          nombre: 'Spain',
          datos: [
            // Sin valor pero con marca: un dato que no se publica, no un cero.
            { periodo: '2025', valor: null, estado: 'confidential' },
            { periodo: '2024', valor: 1598588, estado: 'provisional' },
            { periodo: '2023', valor: 1496277, estado: undefined },
          ],
        },
        {
          nombre: 'France',
          datos: [
            // Una marca sin nombre en `extension.status` va con su código.
            { periodo: '2025', valor: 2991055.9, estado: 'bp' },
            { periodo: '2024', valor: 2935236.2, estado: 'provisional' },
            { periodo: '2023', valor: 2833826.4, estado: undefined },
          ],
        },
      ],
    });
  });

  it('follows the category index, not the order of the keys', async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () =>
      Response.json({
        ...pib,
        value: { '0': 6.2, '1': 10.3 },
        status: undefined,
        size: [1, 1, 1, 2, 1],
        dimension: {
          ...pib.dimension,
          // Eurostat pone la UE antes que España en el índice aunque se pidiera después.
          geo: {
            label: 'Geopolitical entity (reporting)',
            category: {
              index: { ES: 1, EU27_2020: 0 },
              label: { ES: 'Spain', EU27_2020: 'European Union - 27 countries (from 2020)' },
            },
          },
          time: dim('Time', { '2026-10': '2026-10' }),
        },
      }),
    );
    const { series } = await datos(fetchImpl, 'une_rt_m', ['ES', 'EU27_2020'], 1);
    expect(series).toEqual([
      {
        nombre: 'European Union - 27 countries (from 2020)',
        datos: [{ periodo: '2026-10', valor: 6.2, estado: undefined }],
      },
      { nombre: 'Spain', datos: [{ periodo: '2026-10', valor: 10.3, estado: undefined }] },
    ]);
  });

  it('refuses codes Eurostat dropped, oversized cubes, rejected filters and empty answers', async () => {
    const respond = (body: unknown, status = 200) =>
      vi.fn<typeof fetch>(async () => Response.json(body, { status }));
    // Con un código que no existe, Eurostat responde 200 y lo quita del índice sin avisar.
    await expect(
      datos(respond(pib), 'nama_10_gdp', ['ES', 'FR', 'XX'], 3, { unit: 'CP_MEUR' }),
    ).rejects.toThrow('no tiene «XX» en la dimensión geo');
    await expect(
      datos(respond({ ...pib, size: [1, 40, 30, 2, 3] }), 'nama_10_gdp', ['ES', 'FR'], 3),
    ).rejects.toThrow('La consulta da 7200 datos y el máximo es 1000');
    await expect(
      datos(respond({ error: [{ status: 400 }] }, 400), 'une_rt_m', ['ES'], 1, { foo: 'SA' }),
    ).rejects.toThrow('alguna dimensión de `filtros` no existe');
    await expect(
      datos(respond({ error: [{ status: 413 }] }, 413), 'nama_10_gdp', [], 60),
    ).rejects.toThrow('La consulta da demasiados datos y el máximo es 1000');
    // `ultimos` cuenta en el conjunto: un país sin el último periodo publicado no tiene datos.
    await expect(
      datos(respond({ ...pib, value: {}, status: undefined }), 'une_rt_m', ['ES', 'FR'], 1),
    ).rejects.toThrow('si alguno aún no ha publicado los más recientes, pide más periodos');
    await expect(datos(respond(pib), 'nama_10_gdp', [], 1, { geo: 'ES' })).rejects.toThrow(
      'va en `geo`',
    );
  });

  it('stops downloading a body too large for the cap, since Eurostat sends no Content-Length', async () => {
    const trozo = new TextEncoder().encode(`"${'x'.repeat(64_000)}",`);
    let enviados = 0;
    let cancelado = false;
    const cuerpo = new ReadableStream<Uint8Array>({
      pull(controller) {
        enviados++;
        controller.enqueue(trozo);
      },
      cancel() {
        cancelado = true;
      },
    });
    const fetchImpl = vi.fn<typeof fetch>(async () => new Response(cuerpo));
    await expect(datos(fetchImpl, 'nama_10_gdp', [], 60)).rejects.toThrow(
      'La consulta da demasiados datos',
    );
    expect(cancelado).toBe(true);
    expect(enviados).toBeLessThan(20);
  });

  it('rejects a body without the JSON-stat shape instead of guessing', async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () =>
      Response.json({ ...pib, id: ['freq', 'geo'], size: [1, 2] }),
    );
    await expect(datos(fetchImpl, 'nama_10_gdp', ['ES', 'FR'], 1)).rejects.toThrow(
      'no tienen el formato esperado',
    );
  });
});
