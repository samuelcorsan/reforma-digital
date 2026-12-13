// @vitest-environment node
// Banco de España sin red: el índice y los CSV, recortados de los reales (be1107, be11a, be0209,
// be2225, be0942 y be1901), para lo que se puede romper al leerlos.
import { describe, expect, it, vi } from 'vitest';
import { buscarCuadro, datosSerie, leerCapitulo, verCuadro } from './banco-espana';

// Los CSV del Banco van en Latin-1: un byte por carácter.
const latin1 = (lineas: string[]) =>
  new Response(Uint8Array.from(lineas.join('\r\n') + '\r\n', (c) => c.charCodeAt(0)));

// be11a: una serie trimestral y una mensual en el mismo cuadro, con «_» donde no hay dato.
const be11a = [
  '"CÓDIGO DE LA SERIE",DTNPDE2010_S00000_APU,DMNSEC2010_S00000_AES',
  '"NÚMERO SECUENCIAL",2359357,2332439',
  '"ALIAS DE LA SERIE","BE_11_A.1","BE_11_A.3"',
  '"DESCRIPCIÓN DE LA SERIE","PDE2010.AAPP.CAPACIDAD O NECESIDAD DE FINANCIACION","PDE (SEC 2010). Estado. Capacidad (+) o necesidad (-) de financiación"',
  '"DESCRIPCIÓN DE LAS UNIDADES","Millones de euros","Miles de euros"',
  '"FRECUENCIA","TRIMESTRAL","MENSUAL"',
  '"ENE 2026","_",-5266000',
  '"FEB 2026","_",0',
  '"MAR 2026",-12020,"_"',
  '"ABR 2026","_",-9120000',
  '"MAY 2026","_","_"',
  '"JUN 2026","_","_"',
  '"FUENTE","",""',
  '"NOTAS","","Serie discontinuada"',
];

describe('Banco de España', () => {
  it('reads the chapter index with its sections, and skips tables published only as PDF', () => {
    const capitulo = `<h1 class="block-introduction__title">22. Mercados secundarios de valores</h1>
      <ul><li><a class="js-showItemList" href="javascript:;"><span><strong>A) Deuda pública</strong></span></a>
      <ul class="hide-element" data-subcategory="true"><li>
        <a class="js-showItemList" href="javascript:;"><strong>Letras del Tesoro</strong></a>
        <ul class="hide-element" data-subcategory="true">
          <li><strong>22.3 - Saldos nominales. Cartera a vencimiento</strong>
            <a href="/webbe/es/estadisticas/compartido/datos/pdf/a2203.pdf">PDF</a>
            <a href="/webbe/es/estadisticas/compartido/datos/csv/be2203.csv">CSV</a></li>
          <li><strong>22.9 - Solo en PDF</strong>
            <a href="/webbe/es/estadisticas/compartido/datos/pdf/a2209.pdf">PDF</a></li>
        </ul></li></ul></li>
      <li><a class="js-showItemList" href="javascript:;"><strong>B) Mercado bursátil</strong></a>
      <ul class="hide-element" data-subcategory="true">
        <li><strong>22.25 - Índice de cotización</strong>
          <a href="/webbe/es/estadisticas/compartido/datos/csv/be2225.csv">CSV</a></li>
      </ul></li></ul>`;
    expect(leerCapitulo(capitulo)).toEqual([
      {
        id: 'be2203',
        numero: '22.3',
        titulo: 'Saldos nominales. Cartera a vencimiento',
        capitulo: '22. Mercados secundarios de valores',
        seccion: 'A) Deuda pública · Letras del Tesoro',
      },
      {
        id: 'be2225',
        numero: '22.25',
        titulo: 'Índice de cotización',
        capitulo: '22. Mercados secundarios de valores',
        seccion: 'B) Mercado bursátil',
      },
    ]);
    // Un capítulo sin cuadros es un cambio de la página, no un capítulo vacío.
    expect(() => leerCapitulo('<h1>5. Instituciones Financieras</h1><ul></ul>')).toThrow(
      'capítulo «5. Instituciones Financieras» sin cuadros',
    );
  });

  it('searches the index once per process, and asks again after a failure', async () => {
    const pagina = (body: string) => new Response(body);
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('', { status: 503 }))
      .mockResolvedValueOnce(pagina('<a href="capitulo-11.html">11</a>'))
      .mockResolvedValueOnce(
        pagina(`<h1>11. Administraciones Públicas</h1>
          <strong>11.7 - Deuda según el Protocolo de Déficit Excesivo (PDE). Porcentajes del PIB pm</strong>
          <a href="/datos/csv/be1107.csv">CSV</a>`),
      );
    await expect(buscarCuadro(fetchImpl, 'deuda')).rejects.toThrow('respondió 503');
    expect(await buscarCuadro(fetchImpl, 'deficit pib')).toEqual({
      total: 1,
      cuadros: [
        {
          id: 'be1107',
          cuadro: '11.7',
          titulo: 'Deuda según el Protocolo de Déficit Excesivo (PDE). Porcentajes del PIB pm',
          capitulo: '11. Administraciones Públicas',
        },
      ],
    });
    expect((await buscarCuadro(fetchImpl, 'euribor')).total).toBe(0);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it('decodes Latin-1 and gives each series its last published value in its own period', async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => latin1(be11a));
    expect(await verCuadro(fetchImpl, 'be11a')).toEqual({
      cuadro: 'be11a',
      total: 2,
      series: [
        {
          codigo: 'DTNPDE2010_S00000_APU',
          alias: 'BE_11_A.1',
          descripcion: 'PDE2010.AAPP.CAPACIDAD O NECESIDAD DE FINANCIACION',
          unidades: 'Millones de euros',
          frecuencia: 'trimestral',
          ultimo: { periodo: '2026-T1', valor: -12020 },
        },
        {
          codigo: 'DMNSEC2010_S00000_AES',
          alias: 'BE_11_A.3',
          descripcion: 'PDE (SEC 2010). Estado. Capacidad (+) o necesidad (-) de financiación',
          unidades: 'Miles de euros',
          frecuencia: 'mensual',
          // Mayo y junio son «_»: el último dato es abril, no un cero.
          ultimo: { periodo: '2026-04', valor: -9120000 },
          notas: 'Serie discontinuada',
        },
      ],
    });
    expect(fetchImpl).toHaveBeenCalledWith(
      'https://www.bde.es/webbe/es/estadisticas/compartido/datos/csv/be11a.csv',
      expect.anything(),
    );
  });

  it('keeps gaps as null, newest first, within the range and the cap', async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => latin1(be11a));
    const serie = await datosSerie(fetchImpl, 'be11a', 'be_11_a.3', 2, '2026-02');
    // Mayo y junio, sin dato tras el último, no son periodos de la serie; marzo, entre dos datos, sí.
    expect(serie.total).toBe(3);
    expect(serie.nota).toContain('2 periodos más recientes');
    expect(serie.datos).toEqual([
      { periodo: '2026-04', valor: -9120000 },
      { periodo: '2026-03', valor: null },
    ]);
    // Un cero publicado es un cero.
    expect(
      (await datosSerie(fetchImpl, 'be11a', 'DMNSEC2010_S00000_AES', 10, '2026-02', '2026-02'))
        .datos,
    ).toEqual([{ periodo: '2026-02', valor: 0 }]);
    // Un año en `desde` empieza en enero; en `hasta`, acaba en diciembre.
    expect(
      (await datosSerie(fetchImpl, 'be11a', 'BE_11_A.3', 10, '2026', '2026-01')).datos,
    ).toEqual([{ periodo: '2026-01', valor: -5266000 }]);
    expect(
      (await datosSerie(fetchImpl, 'be11a', 'BE_11_A.1', 10, '2026-03', '2026')).datos,
    ).toEqual([{ periodo: '2026-T1', valor: -12020 }]);
    await expect(datosSerie(fetchImpl, 'be11a', 'BE_11_A.1', 10, '2020', '2024')).rejects.toThrow(
      'de 2026-T1 a 2026-T1',
    );
    await expect(datosSerie(fetchImpl, 'be11a', 'BE_11_A.9', 10)).rejects.toThrow(
      'no tiene la serie',
    );
    await expect(datosSerie(fetchImpl, 'be11a', 'BE_11_A.1', 10, '2025', '2020')).rejects.toThrow(
      '`desde` (2025) es posterior a `hasta` (2020)',
    );
  });

  it('asks for the alias when a table repeats a series code', async () => {
    const repetida = [
      be11a[0]!.replace('DMNSEC2010_S00000_AES', 'DTNPDE2010_S00000_APU'),
      ...be11a.slice(1),
    ];
    const fetchImpl = vi.fn<typeof fetch>(async () => latin1(repetida));
    await expect(datosSerie(fetchImpl, 'be11a', 'DTNPDE2010_S00000_APU', 10)).rejects.toThrow(
      'por su alias (BE_11_A.1, BE_11_A.3)',
    );
    expect((await datosSerie(fetchImpl, 'be11a', 'BE_11_A.3', 1)).datos).toEqual([
      { periodo: '2026-04', valor: -9120000 },
    ]);
  });

  it('reads annual, semiannual and date-valued series, and the «...» of unavailable data', async () => {
    const cabecera = (codigos: string, frecuencias: string) => {
      const n = codigos.split(',').length;
      const fila = (nombre: string, valor: string) =>
        `"${nombre}",${Array.from({ length: n }, () => `"${valor}"`).join(',')}`;
      return [
        `"NOMBRE DE LA SERIE",${codigos}`,
        fila('NÚMERO SECUENCIAL', '1'),
        `"ALIAS DE LA SERIE",${codigos
          .split(',')
          .map((c) => `"${c}"`)
          .join(',')}`,
        fila('DESCRIPCIÓN DE LA SERIE', 'Descripción'),
        fila('DESCRIPCIÓN DE LAS UNIDADES', 'Unidades'),
        `"FRECUENCIA",${frecuencias}`,
      ];
    };
    const pie = (n: number) => [`"FUENTE"${',""'.repeat(n)}`, `"NOTAS"${',""'.repeat(n)}`];
    const fetchImpl = vi
      .fn<typeof fetch>()
      // be0209: cuadro solo anual, por años.
      .mockResolvedValueOnce(
        latin1([
          ...cabecera('A', '"ANUAL"'),
          '"2023",105.3',
          '"2024","..."',
          '"2025",100.5',
          ...pie(1),
        ]),
      )
      // be0942: anual y semestral juntos, por meses.
      .mockResolvedValueOnce(
        latin1([
          ...cabecera('A,S', '"ANUAL","SEMESTRAL"'),
          '"JUN 2025","_",1983',
          '"DIC 2025",189652,2010',
          ...pie(2),
        ]),
      )
      // be1901: el día de la subasta va como fecha.
      .mockResolvedValueOnce(
        latin1([...cabecera('F', '"MENSUAL"'), '"NOV 2026",2026-Dic-02', ...pie(1)]),
      );
    expect((await datosSerie(fetchImpl, 'be0209', 'A', 10)).datos).toEqual([
      { periodo: '2025', valor: 100.5 },
      { periodo: '2024', valor: null },
      { periodo: '2023', valor: 105.3 },
    ]);
    const mixto = await verCuadro(fetchImpl, 'be0942');
    expect(mixto.series.map((s) => s.ultimo)).toEqual([
      { periodo: '2025', valor: 189652 },
      { periodo: '2025-S2', valor: 2010 },
    ]);
    expect((await verCuadro(fetchImpl, 'be1901')).series[0]!.ultimo).toEqual({
      periodo: '2026-11',
      valor: '2026-Dic-02',
    });
  });

  it('refuses a changed format and says when a table does not exist', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(latin1(['<html>Mantenimiento</html>']))
      .mockResolvedValueOnce(latin1([...be11a.slice(0, 6), '"T1 2026",1,2']))
      .mockResolvedValueOnce(new Response('', { status: 404 }));
    await expect(verCuadro(fetchImpl, 'be11a')).rejects.toThrow('cabecera del CSV');
    await expect(verCuadro(fetchImpl, 'be11a')).rejects.toThrow('periodo «T1 2026»');
    await expect(verCuadro(fetchImpl, 'be9999')).rejects.toThrow('No hay ningún cuadro «be9999»');
  });
});
