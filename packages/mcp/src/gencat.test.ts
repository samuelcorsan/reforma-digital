// @vitest-environment node
// Trámites de la Generalitat sin red: filas sintéticas con la forma de las del catálogo (diciembre de
// 2026) y los casos raros que se han visto en él.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buscarTramite, verTramite } from './gencat';

type Fila = Record<string, unknown>;

/** El catálogo de prueba: responde según el `$where` y el `$group` de la consulta. */
function catalogo({
  indice = [],
  plazos = [],
  fichas = {},
  modificado = () => 'Mon, 21 Dec 2026 17:02:28 GMT',
}: {
  indice?: Fila[];
  plazos?: Fila[];
  fichas?: Record<string, Fila[]>;
  /** El `Last-Modified` de la respuesta a cada `$where`. */
  modificado?: (where: string) => string | undefined;
}) {
  return vi.fn<typeof fetch>(async (input) => {
    const params = new URL(input instanceof Request ? input.url : input).searchParams;
    const where = params.get('$where')!;
    const [, id, idioma] = /^id='(\d+)' and idioma='(\w+)'$/.exec(where) ?? [];
    // Sin orden, la API no garantiza que los pasos lleguen seguidos.
    if (id) expect(params.get('$order')).toBe(':id');
    const fecha = modificado(where);
    const init = { headers: fecha ? { 'Last-Modified': fecha } : undefined };
    if (id) return Response.json(fichas[`${id} ${idioma}`] ?? [], init);
    return Response.json(where.includes('pas_termini1_inici') ? plazos : indice, init);
  });
}

const tramite = (
  id: string,
  idioma: string,
  t_tol: string,
  que_es: string,
  tipus = 'Registros',
) => ({
  id,
  idioma,
  t_tol,
  que_es,
  tipus,
  perfils: 'Ciudadanía|Familias',
  categories: 'Por temas|Familia',
  organisme_promotor_nom: 'Direcció General de Prestacions Socials',
  urls: { url: `https://web.gencat.cat/${idioma}/seu-electronica/tramitacio/${id}` },
});

const indice = [
  tramite('9070', 'es', 'Prestación para familias con hijos', 'Ayuda para la familia numerosa.'),
  tramite('8624', 'ca', 'Títol de família nombrosa', 'Document que reconeix la família.'),
  tramite('8624', 'es', 'Título de familia numerosa', 'Documento que reconoce a tu familia.'),
  tramite('8308', 'es', 'Licencia de caza', 'Permite cazar en Cataluña.', 'Concesiones y Permisos'),
  tramite(
    '24738',
    'ca',
    "Concurs de canvi de destinació de l'Agència",
    'Selecció de personal laboral.',
  ),
];

beforeEach(() => {
  // En Madrid ya es 22 de diciembre; en UTC, todavía 21.
  vi.useFakeTimers({ now: new Date('2026-12-21T23:30:00Z'), toFake: ['Date'] });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('buscar_tramite', () => {
  it('finds a procedure in either language, singular or plural, with the title first', async () => {
    const fetchImpl = catalogo({ indice });
    for (const q of ['familias numerosas', 'família nombrosa']) {
      const { tramites } = await buscarTramite(fetchImpl, q, false, 10);
      expect(tramites[0]).toMatchObject({ id: '8624', nombre: 'Título de familia numerosa' });
    }
    // Un índice para todas las búsquedas, hasta que caduca.
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    vi.setSystemTime(new Date('2026-12-22T01:00:00Z'));
    await buscarTramite(fetchImpl, 'caza', false, 10);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('says which results miss words of the search and which are only in Catalan', async () => {
    const result = await buscarTramite(catalogo({ indice }), 'licencia de caza mayor', false, 10);
    expect(result.total_con_todas_las_palabras).toBe(0);
    expect(result.tramites).toMatchObject([{ id: '8308', coincidencia_parcial: true }]);
    const { tramites } = await buscarTramite(catalogo({ indice }), 'personal laboral', false, 10);
    expect(tramites).toMatchObject([{ id: '24738', solo_en_catalan: true }]);
  });

  it('refuses a search without meaningful words', async () => {
    const fetchImpl = catalogo({ indice });
    await expect(buscarTramite(fetchImpl, 'de la', false, 10)).rejects.toThrow('ninguna palabra');
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('puts first the procedures with every word, however the others score', async () => {
    const { total_con_todas_las_palabras, tramites } = await buscarTramite(
      catalogo({
        indice: [
          tramite('7216', 'es', 'Licencia de pesca recreativa subacuática', 'Pesca en el mar.'),
          tramite('8363', 'es', 'Pesca en aguas interiores', 'Pesca recreativa continental.'),
        ],
      }),
      'pesca recreativa continental',
      false,
      1,
    );
    expect(total_con_todas_las_palabras).toBe(1);
    expect(tramites).toMatchObject([{ id: '8363' }]);
  });

  it('asks again after a failure, and never shows a changed catalogue as an empty one', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({}, { status: 503 }))
      .mockResolvedValueOnce(Response.json([{ id: '8624', titol: 'Títol de família nombrosa' }]))
      .mockResolvedValueOnce(Response.json([]))
      .mockResolvedValueOnce(Response.json(indice));
    const busca = () => buscarTramite(fetchImpl, 'caza', false, 10);
    await expect(busca()).rejects.toThrow('respondió 503');
    await expect(busca()).rejects.toThrow('no tiene el formato esperado');
    await expect(busca()).rejects.toThrow('no tiene el formato esperado');
    expect((await busca()).tramites).toHaveLength(1);
  });

  it('with solo_abiertos keeps only the application windows open today in Madrid', async () => {
    const ayudas = ['1', '2', '3', '4', '5', '6', '7'].map((id) =>
      tramite(id, 'es', `Ayudas ${id}`, 'Ayudas.', 'Ayudas, becas y subvenciones'),
    );
    const plazo = (
      id: string,
      desde: string,
      hasta?: string,
      modalidad = 'Solicitar la ayuda',
    ) => ({
      id,
      idioma: 'es',
      modalitat_titol: modalidad,
      modalitat_terminis: 'Texto oficial del plazo.',
      pas_titol: modalidad,
      pas_termini1_inici: `${desde}T00:00:00.000`,
      ...(hasta && { pas_termini1_fi: `${hasta}T00:00:00.000` }),
    });
    const plazos = [
      plazo('1', '2026-12-09', '2026-12-22'), // Cierra hoy: aún se puede pedir.
      plazo('2', '2026-12-01', '2026-12-21'), // Cerró ayer en Madrid; en UTC, hoy.
      plazo('3', '2026-12-22', '2027-01-25'), // Puede abrir hoy o mañana: no se afirma.
      plazo('4', '2026-09-30', '2027-01-29', 'Justificar la subvención'),
      plazo('5', '2026-09-30', '2027-01-29', 'Al·legar o desistir'),
      plazo('6', '2020-01-01'), // Sin fecha de cierre.
      // Un proceso selectivo con sus fases sin título: no se sabe qué se puede pedir.
      {
        ...plazo('7', '2026-12-09', '2027-01-08'),
        modalitat_titol: undefined,
        pas_titol: undefined,
      },
      // El paso también cuenta: es la misma modalidad de solicitar, ya concedida.
      { ...plazo('2', '2026-12-09', '2027-01-08'), pas_titol: 'Justifica la ayuda' },
      { ...plazo('1', '2026-12-09', '2026-12-22', "Sol·licitar l'ajut"), idioma: 'ca' },
      { ...plazo('8', '2026-12-09', '2026-12-30', "Sol·licitar l'ajut"), idioma: 'ca' },
    ];
    const { total_con_todas_las_palabras, tramites } = await buscarTramite(
      catalogo({
        indice: [...ayudas, tramite('8', 'ca', 'Ajuts per a ajudes', 'Ajudes. Ayudas.')],
        plazos,
      }),
      'ayudas',
      true,
      10,
    );
    expect(total_con_todas_las_palabras).toBe(2);
    expect(tramites.map((t) => t.id).sort()).toEqual(['1', '8']);
    expect(tramites.find((t) => t.id === '1')!.plazos_abiertos).toEqual([
      {
        modalidad: 'Solicitar la ayuda',
        paso: 'Solicitar la ayuda',
        cierra: '2026-12-22',
        plazo: 'Texto oficial del plazo.',
      },
    ]);
  });

  it('with solo_abiertos leaves out partial matches and rejects dates in another format', async () => {
    const plazo = (pas_termini1_inici: string, pas_termini1_fi: string) => ({
      id: '8308',
      idioma: 'es',
      modalitat_titol: 'Solicitar',
      pas_termini1_inici,
      pas_termini1_fi,
    });
    const abiertos = (q: string, desde: string, hasta: string) =>
      buscarTramite(catalogo({ indice, plazos: [plazo(desde, hasta)] }), q, true, 10);
    const [desde, hasta] = ['2026-12-01T00:00:00.000', '2027-01-31T00:00:00.000'];
    expect((await abiertos('caza', desde, hasta)).tramites).toHaveLength(1);
    expect((await abiertos('caza mayor', desde, hasta)).tramites).toEqual([]);
    await expect(abiertos('caza', '01/12/2026', '31/01/2027')).rejects.toThrow('formato esperado');
  });

  it('gives the date of the data, and warns when it is old or unknown', async () => {
    const buscar = (modificado: () => string | undefined) =>
      buscarTramite(catalogo({ indice, modificado }), 'caza', false, 10);
    // 23:30 UTC del 18 es 19 en Madrid, y hace justo tres días.
    const reciente = await buscar(() => 'Fri, 18 Dec 2026 23:30:00 GMT');
    expect(reciente.catalogo_actualizado).toBe('2026-12-19');
    expect(reciente.aviso).toBeUndefined();
    const antiguo = await buscar(() => 'Fri, 18 Dec 2026 23:29:59 GMT');
    expect(antiguo.aviso).toContain('son del 2026-12-19, no de hoy');
    const sinFecha = await buscar(() => undefined);
    expect(sinFecha.catalogo_actualizado).toBe('La fuente no indica la fecha.');
    expect(sinFecha.aviso).toContain('No se sabe de cuándo es');
  });

  it('with solo_abiertos and no results, gives the oldest date and says what is left out', async () => {
    const cerrado = {
      id: '8308',
      idioma: 'es',
      modalitat_titol: 'Solicitar',
      pas_termini1_inici: '2026-01-01T00:00:00.000',
      pas_termini1_fi: '2026-01-31T00:00:00.000',
    };
    const [viejo, nuevo] = ['Wed, 16 Dec 2026 17:02:28 GMT', 'Mon, 21 Dec 2026 17:02:28 GMT'];
    // El índice guardado puede ser anterior a los plazos, o al revés.
    for (const [delIndice, deLosPlazos] of [
      [nuevo, viejo],
      [viejo, nuevo],
    ]) {
      const modificado = (where: string) =>
        where.includes('pas_termini1_inici') ? deLosPlazos : delIndice;
      const result = await buscarTramite(
        catalogo({ indice, plazos: [cerrado], modificado }),
        'caza',
        true,
        10,
      );
      expect(result.tramites).toEqual([]);
      expect(result.catalogo_actualizado).toBe('2026-12-16');
      expect(result.aviso).toContain('Pueden faltar convocatorias nuevas');
      expect(result.nota).toContain('No salen los trámites sin fechas');
    }
  });
});

describe('ver_tramite', () => {
  const base = {
    t_tol: 'Becas para estudios no universitarios',
    que_es: 'Becas &lt;MEC&gt;.',
    tipus: 'Ayudas, becas y subvenciones',
    organisme_promotor_nom: "Direcció General d'Atenció a la Comunitat Educativa",
    urls: { url: 'https://web.gencat.cat/es/seu-electronica/tramitacio/247' },
  };
  const solicitar = {
    ...base,
    modalitat_titol: 'Solicitar la beca',
    modalitat_terminis: 'Del 7 al 28 de septiembre de 2026.',
    modalitat_requisits: 'Estar matriculado.',
  };
  const beca = [
    { ...solicitar, pas_id: '10', pas_titol: 'Recibe la respuesta' },
    {
      ...solicitar,
      pas_id: '2',
      pas_titol: 'Consulta el estado',
      canal_internet_descripcio: 'Consúltalo en el área privada.',
      canal_internet_platdep_titol: 'Área privada',
      canal_internet_platdep_url: 'https://ovt.gencat.cat/carpeta',
    },
    // La misma fila otra vez, sin título: solo trae otro enlace del paso 2.
    {
      ...solicitar,
      pas_id: '2',
      canal_internet_platcorp_nom: 'Estado de mis trámites',
      canal_internet_platcorp_url: 'https://ovt.gencat.cat/estado',
      canal_presencial_formulari: 'Área privada',
      canal_presencial_formulari_2: { url: 'https://web.gencat.cat/formulario.pdf' },
      pas_termini1_fi: '2026-09-28T00:00:00.000',
      pas_termini2_inici: '2026-12-01T00:00:00.000',
      pas_termini2_fi: '2027-01-25T00:00:00.000',
    },
    { ...base, modalitat_titol: 'Presentar un recurso', modalitat_terminis: '1 mes.', pas_id: '1' },
  ];

  it('lists the variants without their detail, and gives the one asked for', async () => {
    const fetchImpl = catalogo({ fichas: { '247 es': beca } });
    const lista = await verTramite(fetchImpl, '247', 'es');
    expect(lista.que_es).toBe('Becas <MEC>.');
    expect(lista.modalidades).toEqual([
      { nombre: 'Solicitar la beca', plazo: 'Del 7 al 28 de septiembre de 2026.' },
      { nombre: 'Presentar un recurso', plazo: '1 mes.' },
    ]);
    expect(lista.nota).toContain('Pide una modalidad');

    const { modalidades } = await verTramite(fetchImpl, '247', 'es', 'solicitar la BECA');
    expect(modalidades).toHaveLength(1);
    expect(modalidades[0]).toMatchObject({
      requisitos: 'Estar matriculado.',
      pasos: [
        {
          titulo: 'Consulta el estado',
          plazos: [
            { segun_fechas: 'cerrado', cierra: '2026-09-28' },
            { segun_fechas: 'abierto', cierra: '2027-01-25' },
          ],
          canales: {
            internet: {
              texto: 'Consúltalo en el área privada.',
              enlaces: [
                { nombre: 'Área privada', url: 'https://ovt.gencat.cat/carpeta' },
                { nombre: 'Estado de mis trámites', url: 'https://ovt.gencat.cat/estado' },
              ],
            },
            presencial: {
              enlaces: [{ nombre: 'Área privada', url: 'https://web.gencat.cat/formulario.pdf' }],
            },
            telefono: undefined,
          },
        },
        { titulo: 'Recibe la respuesta' },
      ],
    });
    await expect(verTramite(fetchImpl, '247', 'es', 'Renovar')).rejects.toThrow(
      'Tiene: «Solicitar la beca», «Presentar un recurso»',
    );
  });

  it('keeps both variants when they share a name but not their requirements', async () => {
    const fila = { ...solicitar, pas_id: '1' };
    const fetchImpl = catalogo({
      fichas: { '23802 es': [fila, { ...fila, modalitat_requisits: 'Convocatoria anterior.' }] },
    });
    const { modalidades } = await verTramite(fetchImpl, '23802', 'es', 'Solicitar la beca');
    expect(modalidades).toMatchObject([
      { requisitos: 'Estar matriculado.' },
      { requisitos: 'Convocatoria anterior.' },
    ]);
  });

  it('keeps apart the unnamed phases of a selection process', async () => {
    const fila = (pas_id: string, cierra?: string) => ({
      ...base,
      pas_id,
      ...(cierra && { pas_termini1_fi: `${cierra}T00:00:00.000` }),
    });
    const fetchImpl = catalogo({
      fichas: {
        '24692 es': [fila('1', '2026-10-23'), fila('2'), fila('1', '2027-01-08'), fila('2')],
      },
    });
    const { modalidades } = await verTramite(fetchImpl, '24692', 'es', base.t_tol);
    expect(modalidades).toMatchObject([
      { sin_titulo: true, pasos: [{ plazos: [{ cierra: '2026-10-23' }] }, { plazos: [] }] },
      { sin_titulo: true, pasos: [{ plazos: [{ cierra: '2027-01-08' }] }, { plazos: [] }] },
    ]);
  });

  it('never gives an opening date as exact, next to the official text', async () => {
    const con = (desde?: string, hasta?: string) => ({
      ...solicitar,
      pas_id: '1',
      ...(desde && { pas_termini1_inici: `${desde}T00:00:00.000` }),
      ...(hasta && { pas_termini1_fi: `${hasta}T00:00:00.000` }),
    });
    const plazo = async (desde?: string, hasta?: string) => {
      const ficha = await verTramite(
        catalogo({ fichas: { '247 es': [con(desde, hasta)] } }),
        '247',
        'es',
      );
      expect(ficha.modalidades[0]!.plazo).toBe('Del 7 al 28 de septiembre de 2026.');
      return ficha.modalidades[0];
    };
    const casos: [string | undefined, string | undefined, object[]][] = [
      [
        '2026-09-06',
        '2026-09-28',
        [{ segun_fechas: 'cerrado', abre: '2026-09-06 o el día siguiente', cierra: '2026-09-28' }],
      ],
      [
        '2026-12-21',
        '2027-01-25',
        [{ segun_fechas: 'abierto', abre: '2026-12-21 o el día siguiente', cierra: '2027-01-25' }],
      ],
      [
        '2026-12-22',
        '2027-01-25',
        [
          {
            segun_fechas: 'abre_hoy_o_manana',
            abre: '2026-12-22 o el día siguiente',
            cierra: '2027-01-25',
          },
        ],
      ],
      [
        '2027-02-01',
        undefined,
        [{ segun_fechas: 'aun_no_abierto', abre: '2027-02-01 o el día siguiente' }],
      ],
      [undefined, '2027-01-25', [{ segun_fechas: 'apertura_desconocida', cierra: '2027-01-25' }]],
      [undefined, undefined, []],
    ];
    for (const [desde, hasta, plazos] of casos)
      expect(await plazo(desde, hasta)).toMatchObject({ pasos: [{ plazos }] });
  });

  it('falls back to Catalan when there is no Spanish version, and says so', async () => {
    const fetchImpl = catalogo({ fichas: { '24738 ca': [{ ...solicitar, pas_id: '1' }] } });
    expect(await verTramite(fetchImpl, '24738', 'es')).toMatchObject({ solo_en_catalan: true });
    await expect(verTramite(fetchImpl, '99999', 'es')).rejects.toThrow('ningún trámite con el id');
  });

  it('gives the date of the data it shows, and warns when it is old', async () => {
    const fetchImpl = catalogo({
      fichas: { '247 es': beca, '24738 ca': beca },
      modificado: (where) =>
        where.includes("idioma='ca'")
          ? 'Wed, 16 Dec 2026 17:02:28 GMT'
          : 'Mon, 21 Dec 2026 17:02:28 GMT',
    });
    const reciente = await verTramite(fetchImpl, '247', 'es');
    expect(reciente.catalogo_actualizado).toBe('2026-12-21');
    expect(reciente.aviso).toBeUndefined();
    const antigua = await verTramite(fetchImpl, '24738', 'es');
    expect(antigua.catalogo_actualizado).toBe('2026-12-16');
    expect(antigua.aviso).toContain('son del 2026-12-16, no de hoy');
  });

  it('marks the texts it cuts', async () => {
    const largo = { ...solicitar, modalitat_documentacio: 'a'.repeat(19_439), pas_id: '1' };
    const { modalidades } = await verTramite(
      catalogo({ fichas: { '247 es': [largo] } }),
      '247',
      'es',
    );
    expect(modalidades[0]).toMatchObject({
      documentacion: `${'a'.repeat(4000)}… [recortado: sigue en la ficha oficial]`,
    });
  });
});
