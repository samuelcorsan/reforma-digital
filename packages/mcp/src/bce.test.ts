// @vitest-environment node
// BCE sin red: respuestas SDMX-JSON reales del ECB Data Portal (diciembre de 2026), recortadas a los
// atributos TITLE, UNIT y OBS_STATUS. En la de los bonos se ha quitado un mes de Alemania y se ha
// puesto un dato que falta en España, con el estado M que da el BCE, para probar los huecos.
import { describe, expect, it, vi } from 'vitest';
import { bono10Anos, createBceMcp, euribor, primaDeRiesgo } from './bce';

const dimension = (id: string, ...values: [string, string][]) => ({
  id,
  values: values.map(([id, name]) => ({ id, name })),
});

// IRS M.ES+DE.L.L40.CI.0000.EUR.N.Z: Alemania va antes que España en la estructura, y le falta
// 2026-09 (posición 1); España no tiene el dato de 2026-10.
const bonos = {
  dataSets: [
    {
      series: {
        '0:0:0:0:0:0:0:0:0': {
          attributes: [0, 0],
          observations: { '0': [3.185, 0], '2': [3.416, 0] },
        },
        '0:1:0:0:0:0:0:0:0': {
          attributes: [1, 0],
          observations: { '0': [3.635, 0], '1': [3.935, 0], '2': [null, 1] },
        },
      },
    },
  ],
  structure: {
    dimensions: {
      series: [
        dimension('FREQ', ['M', 'Monthly']),
        dimension('REF_AREA', ['DE', 'Germany'], ['ES', 'Spain']),
        dimension('IR_TYPE', ['L', 'Long-term interest rate for convergence purposes']),
        dimension('TR_TYPE', ['L40', 'Debt security issued']),
        dimension('MATURITY_CAT', ['CI', '10 years']),
        dimension('BS_COUNT_SECTOR', ['0000', 'Unspecified counterpart sector']),
        dimension('CURRENCY_TRANS', ['EUR', 'Euro']),
        dimension('IR_BUS_COV', ['N', 'New business']),
        dimension('IR_FV_TYPE', ['Z', 'Unspecified']),
      ],
      observation: [
        dimension(
          'TIME_PERIOD',
          ['2026-08', '2026-08'],
          ['2026-09', '2026-09'],
          ['2026-10', '2026-10'],
        ),
      ],
    },
    attributes: {
      series: [
        {
          id: 'TITLE_COMPL',
          values: [
            { name: 'Germany, Long-term interest rate for convergence purposes' },
            { name: 'Spain, Long-term interest rate for convergence purposes' },
          ],
        },
        { id: 'UNIT', values: [{ id: 'PC', name: 'Percent' }] },
      ],
      observation: [
        {
          id: 'OBS_STATUS',
          values: [
            { id: 'A', name: 'Normal value' },
            { id: 'M', name: 'Missing value; data cannot exist' },
          ],
        },
      ],
    },
  },
};

// FM M.U2.EUR.RT.MM.EURIBOR1MD_+EURIBOR1YD_.HSTA, los dos últimos meses.
const euribores = {
  dataSets: [
    {
      series: {
        '0:0:0:0:0:0:0': {
          attributes: [0, 0],
          observations: { '0': [2.4358182, 0], '1': [2.4712381, 0] },
        },
        '0:0:0:0:0:1:0': {
          attributes: [1, 0],
          observations: { '1': [3.3139048, 0], '0': [3.2385909, 0] },
        },
      },
    },
  ],
  structure: {
    dimensions: {
      series: [
        dimension('FREQ', ['M', 'Monthly']),
        dimension('REF_AREA', ['U2', 'Euro area (changing composition)']),
        dimension('CURRENCY', ['EUR', 'Euro']),
        dimension('PROVIDER_FM', ['RT', 'Refinitiv']),
        dimension('INSTRUMENT_FM', ['MM', 'Money Market']),
        dimension(
          'PROVIDER_FM_ID',
          ['EURIBOR1MD_', 'Euribor 1-month'],
          ['EURIBOR1YD_', 'Euribor 1-year'],
        ),
        dimension('DATA_TYPE_FM', [
          'HSTA',
          'Historical close, average of observations through period',
        ]),
      ],
      observation: [dimension('TIME_PERIOD', ['2026-10', '2026-10'], ['2026-11', '2026-11'])],
    },
    attributes: {
      series: [
        {
          id: 'TITLE',
          values: [{ name: 'Euribor 1-month' }, { name: 'Euribor 1-year' }],
        },
        { id: 'UNIT', values: [{ id: 'PCPA', name: 'Percent per annum' }] },
      ],
      observation: [{ id: 'OBS_STATUS', values: [{ id: 'A', name: 'Normal value' }] }],
    },
  },
};

function fuente(...respuestas: Response[]) {
  return vi.fn<typeof fetch>(async () => {
    const siguiente = respuestas.shift();
    if (!siguiente) throw new Error('Petición inesperada');
    return siguiente;
  });
}

describe('BCE', () => {
  it('maps series and observation positions to their keys, periods and statuses', async () => {
    const { series } = await bono10Anos(fuente(Response.json(bonos)), ['ES', 'DE'], {});
    expect(series).toEqual([
      {
        clave: 'IRS.M.DE.L.L40.CI.0000.EUR.N.Z',
        atributos: {
          TITLE_COMPL: 'Germany, Long-term interest rate for convergence purposes',
          UNIT: 'PC: Percent',
        },
        observaciones: [
          { periodo: '2026-08', valor: 3.185, atributos: { OBS_STATUS: 'A: Normal value' } },
          { periodo: '2026-10', valor: 3.416, atributos: { OBS_STATUS: 'A: Normal value' } },
        ],
      },
      expect.objectContaining({
        clave: 'IRS.M.ES.L.L40.CI.0000.EUR.N.Z',
        observaciones: [
          expect.objectContaining({ periodo: '2026-08', valor: 3.635 }),
          expect.objectContaining({ periodo: '2026-09', valor: 3.935 }),
          {
            periodo: '2026-10',
            valor: null,
            atributos: { OBS_STATUS: 'M: Missing value; data cannot exist' },
          },
        ],
      }),
    ]);
  });

  it('computes the spread only for the months with both yields, and labels it as its own', async () => {
    const prima = await primaDeRiesgo(fuente(Response.json(bonos)), {});
    expect(prima.prima).toEqual([{ periodo: '2026-08', puntos_basicos: 45 }]);
    expect(prima.sin_calcular).toEqual([
      { periodo: '2026-09', motivo: 'Falta el dato de Alemania.' },
      { periodo: '2026-10', motivo: 'Falta el dato de España.' },
    ]);
    expect(prima.calculo).toMatch(/reforma-digital, no publicado por el BCE/);
    expect(prima.claves).toEqual({
      minuendo: 'IRS.M.ES.L.L40.CI.0000.EUR.N.Z',
      sustraendo: 'IRS.M.DE.L.L40.CI.0000.EUR.N.Z',
    });
    expect(prima.series.map((s) => s.clave)).toEqual([
      'IRS.M.DE.L.L40.CI.0000.EUR.N.Z',
      'IRS.M.ES.L.L40.CI.0000.EUR.N.Z',
    ]);
  });

  it('does not report as missing a month that only fell outside the other series window', async () => {
    // Con los dos últimos meses de cada una, Alemania aún no tiene 2026-10 y llega hasta 2026-08.
    const desfasadas = {
      ...bonos,
      dataSets: [
        {
          series: {
            '0:0:0:0:0:0:0:0:0': {
              attributes: [0, 0],
              observations: { '0': [3.185, 0], '1': [3.473, 0] },
            },
            '0:1:0:0:0:0:0:0:0': {
              attributes: [1, 0],
              observations: { '1': [3.935, 0], '2': [4.066, 0] },
            },
          },
        },
      ],
    };
    const prima = await primaDeRiesgo(fuente(Response.json(desfasadas)), { ultimos: 2 });
    expect(prima.prima).toEqual([{ periodo: '2026-09', puntos_basicos: 46.2 }]);
    expect(prima.sin_calcular).toEqual([
      { periodo: '2026-10', motivo: 'Falta el dato de Alemania.' },
    ]);
  });

  it('names both countries when a month lacks both yields', async () => {
    const sinNinguno = {
      ...bonos,
      dataSets: [
        {
          series: {
            '0:0:0:0:0:0:0:0:0': {
              attributes: [0, 0],
              observations: { '0': [3.185, 0], '1': [null, 1] },
            },
            '0:1:0:0:0:0:0:0:0': {
              attributes: [1, 0],
              observations: { '0': [3.635, 0], '1': [null, 1] },
            },
          },
        },
      ],
    };
    const prima = await primaDeRiesgo(fuente(Response.json(sinNinguno)), {});
    expect(prima.sin_calcular).toEqual([
      { periodo: '2026-09', motivo: 'Falta el dato de España y de Alemania.' },
    ]);
  });

  it('refuses a spread when no month has both yields', async () => {
    const soloEspana = {
      ...bonos,
      dataSets: [
        {
          series: {
            '0:0:0:0:0:0:0:0:0': { attributes: [0, 0], observations: { '1': [3.473, 0] } },
            '0:1:0:0:0:0:0:0:0': { attributes: [1, 0], observations: { '0': [3.635, 0] } },
          },
        },
      ],
    };
    await expect(primaDeRiesgo(fuente(Response.json(soloEspana)), {})).rejects.toThrow(
      /ningún periodo con los dos datos/,
    );
  });

  it('asks for the tenors and the range, and says when the range had more data', async () => {
    const pedir = fuente(Response.json(euribores));
    const datos = await euribor(pedir, ['1m', '12m'], { desde: '2026-10', ultimos: 1 });
    const pedida = pedir.mock.calls[0]?.[0];
    if (typeof pedida !== 'string') throw new Error('Se esperaba una petición con URL.');
    const url = new URL(pedida);
    expect(url.pathname).toBe('/service/data/FM/M.U2.EUR.RT.MM.EURIBOR1MD_+EURIBOR1YD_.HSTA');
    expect(url.searchParams.get('startPeriod')).toBe('2026-10');
    expect(url.searchParams.get('lastNObservations')).toBe('2');
    expect(datos.series.map((s) => [s.clave, s.observaciones])).toEqual([
      [
        'FM.M.U2.EUR.RT.MM.EURIBOR1MD_.HSTA',
        [{ periodo: '2026-11', valor: 2.4712381, atributos: { OBS_STATUS: 'A: Normal value' } }],
      ],
      [
        'FM.M.U2.EUR.RT.MM.EURIBOR1YD_.HSTA',
        [{ periodo: '2026-11', valor: 3.3139048, atributos: { OBS_STATUS: 'A: Normal value' } }],
      ],
    ]);
    expect(datos.nota).toMatch(/más observaciones desde 2026-10 que las 1 que se dan/);
  });

  it('reports missing data and an unavailable source as errors, not as data', async () => {
    const sinDatos = Response.json({ detail: 'No results found.' }, { status: 404 });
    await expect(euribor(fuente(sinDatos), ['12m'], {})).rejects.toThrow(
      /El BCE no tiene datos de FM M\.U2\.EUR\.RT\.MM\.EURIBOR1YD_\.HSTA/,
    );
    const caido = new Response('<html>ECB Data Portal</html>', { status: 503 });
    await expect(euribor(fuente(caido), ['12m'], {})).rejects.toThrow(/respondió 503/);
  });

  it('says there is no data in the requested range when the ECB answers with an empty body', async () => {
    // Así responde el BCE a un periodo futuro o a un día en una serie mensual: 200 y nada más.
    const vacia = new Response('', { status: 200 });
    await expect(bono10Anos(fuente(vacia), ['ES'], { desde: '2027-01' })).rejects.toThrow(
      /El BCE no tiene datos de IRS M\.ES\..* desde 2027-01\. Las series mensuales se piden como AAAA-MM/,
    );
  });

  it('rejects a day that does not exist before asking the ECB', async () => {
    const pedir = fuente();
    const response = await createBceMcp(pedir).fetch(
      new Request('http://localhost/mcp', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
          'mcp-protocol-version': '2025-06-18',
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/call',
          params: { name: 'euribor', arguments: { desde: '2026-02-31' } },
        }),
      }),
    );
    const texto = await response.text();
    expect(texto).toMatch(/Esa fecha no existe/);
    expect(pedir).not.toHaveBeenCalled();
  });

  it('rejects a response whose positions are not in its structure', async () => {
    const rota = {
      ...euribores,
      dataSets: [
        { series: { '0:0:0:0:0:0:0': { attributes: [0, 0], observations: { '7': [2.4, 0] } } } },
      ],
    };
    await expect(euribor(fuente(Response.json(rota)), ['1m'], {})).rejects.toThrow(
      /formato que no se reconoce/,
    );
  });
});
