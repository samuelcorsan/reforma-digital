// @vitest-environment node
// Respuestas reales capturadas el 15/12/2026 de la web de guardias del Consejo General, la API de los colegios de
// Castilla-La Mancha, el motor vcomm de Sevilla y los datos abiertos de Madrid (recortados a dos días), las mismas que
// usa farmacias-cli en sus tests, sin los nombres de los titulares. Los valores esperados son los que da la CLI con
// esas mismas respuestas y la misma hora.
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { guardia, provincias } from './guardia';

const leer = (nombre: string) => readFileSync(new URL(`../testdata/${nombre}`, import.meta.url));

/** Responde con la captura cuya clave está en la URL, o 404; guarda las URL pedidas. */
function red(rutas: Record<string, string>) {
  const pedidas: string[] = [];
  const fetch: typeof globalThis.fetch = async (url) => {
    const u = url instanceof Request ? url.url : url.toString();
    pedidas.push(u);
    const clave = Object.keys(rutas).find((k) => u.includes(k));
    return clave ? new Response(leer(rutas[clave]!)) : new Response('', { status: 404 });
  };
  return { fetch, pedidas };
}

const tarde = { hoy: '2026-12-15', ahora: '2026-12-15T14:10:00' };
const marbella = {
  'Provincia_pNew.asp?id=29': 'cgcof_29_formulario.html',
  'GuardiasNew.asp': 'cgcof_29_marbella_2026-12-15.html',
};

it('deduces the province and reads the CGCOF listing like the CLI', async () => {
  const { fetch, pedidas } = red(marbella);
  const r = await guardia({ municipio: 'Marbella' }, { fetch, ...tarde });
  expect(r).toMatchObject({
    provincia: { codigo: '29', nombre: 'Málaga' },
    municipio_ine: { codigo: '29069', nombre: 'Marbella' },
    cobertura: 'turnos',
    adaptador: 'cgcof',
    municipio_fuente: 'MARBELLA',
    total: 6,
  });
  expect(r.farmacias![0]).toEqual({
    nombre: null,
    direccion: 'PZ. PUENTE DE MALAGA',
    municipio: 'MARBELLA',
    zona: 'MARBELLA',
    codigo_postal: null,
    telefono: null,
    lat: null,
    lon: null,
    horario: { texto: 'De 9:30 a 22:00', inicio: '2026-12-15T09:30', fin: '2026-12-15T22:00' },
    tipo: 'presencial',
    id_fuente: '29000437',
    url: 'https://farmaciasguardia.farmaceuticos.com/web_guardias/datosNew.asp?id=29000437',
    abierta_ahora: true,
  });
  // La entidad &#241; del HTML en Latin-1 y la guardia de 24 horas que acaba mañana.
  expect(r.farmacias!.at(-1)!.horario).toEqual({
    texto: 'De 9:30 de hoy a 9:30 de mañana',
    inicio: '2026-12-15T09:30',
    fin: '2026-12-16T09:30',
  });
  expect(pedidas.at(-1)).toContain('date=15%2F12%2F2026');
});

it('keeps last night shifts from COFCAM and says which are open now', async () => {
  const { fetch } = red({ 'api.php': 'cofcam_toledo_2026-12-15.json' });
  const r = await guardia({ provincia: 'toledo', municipio: 'Toledo' }, { fetch, ...tarde });
  expect(r).toMatchObject({ total: 7 });
  expect(r.farmacias![0]).toMatchObject({
    telefono: '925229031',
    lat: 39.8701313,
    horario: { inicio: '2026-12-14T21:30', fin: '2026-12-15T09:30' },
    abierta_ahora: false,
  });
});

it('adds the shifts that started yesterday and are still open in the early morning', async () => {
  const { fetch } = red({ 'datos.madrid.es': 'madrid_2026-12-14_15.csv' });
  const r = await guardia(
    { provincia: '28', municipio: 'Madrid' },
    { fetch, hoy: '2026-12-15', ahora: '2026-12-15T08:00:00' },
  );
  expect(r).toMatchObject({ total: 87 });
  expect(r.farmacias![0]).toMatchObject({
    direccion: 'CL BLANCA DE CASTILLA, 11',
    municipio: 'Madrid',
    horario: { inicio: '2026-12-14T09:30', fin: '2026-12-15T09:30' },
    abierta_ahora: true,
  });
});

it('never turns an unreadable page into an empty list', async () => {
  const { fetch } = red({ ...marbella, 'GuardiasNew.asp': 'cofcam_toledo_2026-12-15.json' });
  const r = await guardia({ provincia: '29', municipio: 'Marbella' }, { fetch, ...tarde });
  expect(r).toMatchObject({ cobertura: 'enlace_oficial', adaptador: null, farmacias: null });
  expect(r.aviso).toContain(
    'no tiene la estructura esperada (el contenedor div.accordion del listado)',
  );
});

it('gives the official link where it cannot read the shifts', async () => {
  const { fetch, pedidas } = red({});
  const r = await guardia({ municipio: 'Barcelona' }, { fetch, ...tarde });
  expect(r).toMatchObject({
    guardias_url: 'https://www.farmaguia.net/desktop/',
    cobertura: 'enlace_oficial',
    farmacias: null,
  });
  expect(r.aviso).toMatch(/^La web de guardias de Barcelona rechaza las consultas automáticas\./);
  expect(pedidas).toEqual([]);
  expect(provincias().con_turnos).toBe(25);
});

it('reports a failing source as an error, not as no pharmacies', async () => {
  const { fetch } = red({});
  await expect(
    guardia({ provincia: 'toledo', municipio: 'Toledo' }, { fetch, ...tarde }),
  ).rejects.toMatchObject({
    code: 'upstream',
    message: 'Colegios de Farmacéuticos de Castilla-La Mancha (COFCAM) respondió HTTP 404.',
  });
});

it('asks which one when a municipality name is in several provinces', async () => {
  const { fetch } = red({});
  await expect(guardia({ municipio: 'Mieres' }, { fetch, ...tarde })).rejects.toMatchObject({
    code: 'usage',
    extra: {
      details: {
        candidatas: [
          { municipio: 'Mieres', provincia: 'Girona' },
          { municipio: 'Mieres', provincia: 'Asturias' },
        ],
      },
    },
  });
  await expect(
    guardia({ municipio: 'Marbella', fecha: '2026-02-31' }, { fetch, ...tarde }),
  ).rejects.toMatchObject({
    code: 'usage',
  });
});

it('keeps the Madrid Colegio guardia that started yesterday in the early morning', async () => {
  const { fetch } = red({ 'cofm.es/rest/farmacias': 'cofm_getafe_2026-12-15.json' });
  const r = await guardia(
    { municipio: 'Getafe' },
    { fetch, hoy: '2026-12-16', ahora: '2026-12-16T03:00:00' },
  );
  expect(r).toMatchObject({ cobertura: 'turnos', total: 1 });
  expect(r.farmacias![0]).toMatchObject({
    direccion: 'CL ESTUDIANTES, 4 C/V CL LEGANES, 47',
    horario: { inicio: '2026-12-15T09:30', fin: '2026-12-16T09:30' },
    abierta_ahora: true,
  });
});

it('finds Castelló de la Plana under the name the Diputación uses', async () => {
  const { fetch } = red({ 'dipcas.opendatasoft.com': 'castellon_2026-12-15.csv' });
  const r = await guardia({ municipio: 'Castelló de la Plana' }, { fetch, ...tarde });
  expect(r).toMatchObject({
    municipio_ine: { codigo: '12040' },
    total: 1,
  });
  expect(r.farmacias![0]).toMatchObject({ municipio: 'Castellón', abierta_ahora: true });
});

// Capturas en vivo del 17/12/2026 a las 00:07, recortadas y sin los nombres de los titulares. Aquí la CLI (cd9d111) falla.
it('does not pass off the Castellón file of yesterday as today', async () => {
  const { fetch, pedidas } = red({ 'dipcas.opendatasoft.com': 'castellon_2026-12-16.csv' });
  await expect(
    guardia(
      { municipio: 'Castelló de la Plana' },
      { fetch, hoy: '2026-12-17', ahora: '2026-12-17T00:07:00' },
    ),
  ).rejects.toMatchObject({ code: 'upstream' });
  expect(pedidas.at(-1)).toContain('cofcastellon.org');
});

it('shows the Madrid shifts still open before the Colegio publishes today', async () => {
  const { fetch } = red({ 'www.cofm.es': 'cofm_2026-12-17_madrugada.json' });
  const ctx = { fetch, hoy: '2026-12-17', ahora: '2026-12-17T00:07:00' };
  const r = await guardia({ provincia: '28', municipio: 'Getafe' }, ctx);
  expect(r).toMatchObject({ cobertura: 'turnos', total: 1 });
  expect(r.farmacias![0]).toMatchObject({
    municipio: 'GETAFE',
    horario: { inicio: '2026-12-16T09:30', fin: '2026-12-17T09:30' },
    abierta_ahora: true,
  });
  expect('avisos' in r && r.avisos.join()).toContain('todavía no ha publicado');
  // Sin las de hoy, un municipio sin ninguna abierta, o cualquiera pasadas las 9:30, es «no lo sé».
  for (const consulta of [
    guardia({ provincia: '28', municipio: 'Aranjuez' }, ctx),
    guardia({ provincia: '28', municipio: 'Getafe' }, { ...ctx, ahora: '2026-12-17T09:45:00' }),
  ])
    expect(await consulta).toMatchObject({ cobertura: 'enlace_oficial', farmacias: null });
});

it('keeps a Madrid pharmacy on duty two days in a row, published as one shift from yesterday', async () => {
  const { fetch } = red({ 'www.cofm.es': 'cofm_2026-12-17.json' });
  const r = await guardia(
    { provincia: '28', municipio: 'Getafe' },
    { fetch, hoy: '2026-12-17', ahora: '2026-12-17T14:10:00' },
  );
  expect(r).toMatchObject({ cobertura: 'turnos', total: 1 });
  expect(r.farmacias![0]).toMatchObject({
    horario: { inicio: '2026-12-16T09:30', fin: '2026-12-18T09:30' },
    abierta_ahora: true,
  });
});

// Sintético: la captura de Getafe del 15/12 con una guardia más que empieza al día siguiente.
it('does not show a Madrid Colegio shift that starts tomorrow as one of today', async () => {
  const { fetch } = red({ 'cofm.es/rest/farmacias': 'cofm_getafe_con_manana.json' });
  const r = await guardia({ provincia: '28', municipio: 'Getafe' }, { fetch, ...tarde });
  expect(r.farmacias!.map((f) => f.id_fuente)).not.toContain('99999');
  expect(r).toMatchObject({ total: 1 });
});

const sevilla = {
  'farmaceuticosdesevilla.es/buscador': 'vcomm_pagina_sintetica.html',
  'farmaceuticosdesevilla.es/wp-admin/admin-ajax.php': 'vcomm_sevilla_2026-12-15.json',
};

it('reads the new vcomm engine and keeps only the shifts of that day', async () => {
  const { fetch, pedidas } = red(sevilla);
  const r = await guardia({ municipio: 'Sevilla' }, { fetch, ...tarde });
  expect(pedidas.at(-1)).toContain('admin-ajax.php');
  expect(r).toMatchObject({ adaptador: 'vcomm', total: 2 });
  expect(r.farmacias![0]).toMatchObject({
    nombre: 'FARMACIA 1',
    direccion: 'C/ Pagés del Corro, 2. Locales 1 y 2',
    horario: { inicio: '2026-12-15T09:30', fin: '2026-12-15T22:00' },
    abierta_ahora: true,
  });
});

it('adds last night shifts in the early morning also when the date of today is given', async () => {
  const { fetch } = red(sevilla);
  const r = await guardia(
    { municipio: 'Sevilla', fecha: '2026-12-15' },
    { fetch, hoy: '2026-12-15', ahora: '2026-12-15T02:00:00' },
  );
  expect(r.farmacias!.map((f) => f.direccion)).toContain('Carretera Su Eminencia, 6');
  expect(r.farmacias!.find((f) => f.direccion === 'Carretera Su Eminencia, 6')).toMatchObject({
    abierta_ahora: true,
  });
});

it('uses the time of the Canary Islands for abierta_ahora in Las Palmas', async () => {
  const { fetch } = red({
    'coflaspalmas.es/es/buscador': 'vcomm_pagina_sintetica.html',
    'coflaspalmas.es/wp-admin/admin-ajax.php': 'vcomm_laspalmas_sintetico.json',
  });
  // 22:30 en Madrid son las 21:30 en Canarias: la guardia de 9:30 a 22:00 sigue abierta.
  const r = await guardia(
    { provincia: '35', municipio: 'Telde' },
    { fetch, hoy: '2026-12-15', ahora: '2026-12-15T22:30:00' },
  );
  expect(r.farmacias![0]).toMatchObject({ abierta_ahora: true });
});

it('finds El Acebrón as ACEBRON, EL and answers «no lo sé» for a town the source does not list', async () => {
  const { fetch } = red({ 'cofcam.es/api.php': 'cofcam_cuenca_sintetico.json' });
  const r = await guardia({ provincia: '16', municipio: 'El Acebrón' }, { fetch, ...tarde });
  expect(r).toMatchObject({ cobertura: 'turnos', total: 1 });
  const otro = await guardia({ provincia: '16', municipio: 'Tarancón' }, { fetch, ...tarde });
  expect(otro).toMatchObject({ cobertura: 'enlace_oficial', farmacias: null });
  expect(otro.aviso).toContain('No encuentro Tarancón');
});

// Capturas reales del 15/12/2026 de las mismas webs que usa farmacias-cli en test_guardias_portales.py, con los nombres
// de los titulares cambiados por «FARMACIA n».
type Caso = {
  provincia: string;
  municipio: string;
  rutas: Record<string, string>;
  total?: number;
  esperada: Record<string, string>;
  horario: { inicio: string; fin: string };
};

it.each<Caso>([
  {
    provincia: '01',
    municipio: 'Vitoria-Gasteiz',
    rutas: { 'cofalava.org': 'alava_formulario.html' },
    esperada: { direccion: 'C/ BULEVAR DE SALBURUA 5', telefono: '945771543' },
    horario: { inicio: '2026-12-15T09:00', fin: '2026-12-15T22:00' },
  },
  {
    provincia: '03',
    municipio: 'Benidorm',
    rutas: {
      locations: 'alicante_locations.json',
      pharmacies: 'alicante_benidorm_2026-12-15.json',
    },
    total: 1,
    esperada: { direccion: 'AV. EUROPA, Nº12' },
    horario: { inicio: '2026-12-15T09:30', fin: '2026-12-16T09:30' },
  },
  {
    provincia: '30',
    municipio: 'Fortuna',
    rutas: { 'api/pharmacies': 'murcia_region_2026-12-15.json' },
    total: 1,
    esperada: { direccion: 'CALLE SAN JOSE, Nº 28', telefono: '968685007' },
    horario: { inicio: '2026-12-15T00:00', fin: '2026-12-16T00:00' },
  },
  {
    provincia: '36',
    municipio: 'Vigo',
    rutas: { 'cofpo.org': 'pontevedra_vigo_2026-12-15.json' },
    total: 33,
    esperada: { direccion: 'Travesia de Vigo, 156', telefono: '986276949' },
    horario: { inicio: '2026-12-15T09:30', fin: '2026-12-15T22:00' },
  },
  {
    provincia: '39',
    municipio: 'Santander',
    rutas: {
      'guardias.json': 'cantabria_guardias.json',
      'telefonos.json': 'cantabria_telefonos.json',
    },
    esperada: { direccion: 'CL. CALVO SOTELO, 2' },
    horario: { inicio: '2026-12-15T09:00', fin: '2026-12-15T22:00' },
  },
])(
  'reads $municipio like the CLI',
  async ({ provincia, municipio, rutas, total, esperada, horario }) => {
    const { fetch } = red(rutas);
    const r = await guardia({ provincia, municipio }, { fetch, ...tarde });
    expect(r).toMatchObject({ cobertura: 'turnos', ...(total ? { total } : {}) });
    expect(r.farmacias).toContainEqual(
      expect.objectContaining({ ...esperada, horario: expect.objectContaining(horario) }),
    );
  },
);

it('reads another date in Murcia from the calendar, but not for a town with too many pharmacies', async () => {
  const { fetch, pedidas } = red({
    '/calendar': 'murcia_calendario_94.json',
    'api/pharmacies': 'murcia_region_2026-12-15.json',
  });
  const r = await guardia(
    { provincia: '30', municipio: 'Fortuna', fecha: '2025-12-16' },
    { fetch, ...tarde },
  );
  // Las dos farmacias de Fortuna reciben aquí el mismo calendario capturado (el de la farmacia 94, que llega a 2025).
  expect(r).toMatchObject({ cobertura: 'turnos', total: 2 });
  expect(pedidas.at(-1)).toContain('/calendar');
  const murcia = await guardia(
    { provincia: '30', municipio: 'Murcia', fecha: '2026-12-16' },
    { fetch, ...tarde },
  );
  expect(murcia).toMatchObject({ cobertura: 'enlace_oficial', farmacias: null });
});

it('says so when last night shifts cannot be read in the early morning', async () => {
  const { fetch } = red({ 'api/pharmacies': 'murcia_region_2026-12-15.json' });
  const r = await guardia(
    { provincia: '30' },
    { fetch, hoy: '2026-12-15', ahora: '2026-12-15T08:00:00' },
  );
  expect(r).toMatchObject({ cobertura: 'turnos' });
  expect('avisos' in r && r.avisos.join()).toContain(
    'No he podido leer las guardias que empezaron ayer',
  );
});

it('finds Fuente Álamo de Murcia, which the source calls Fuente Alamo', async () => {
  const { fetch } = red({ 'api/pharmacies': 'murcia_region_2026-12-15.json' });
  const r = await guardia(
    { provincia: '30', municipio: 'Fuente Álamo de Murcia' },
    { fetch, ...tarde },
  );
  expect(r).toMatchObject({ cobertura: 'turnos', total: 1 });
  expect(r.farmacias![0]).toMatchObject({ municipio: 'Fuente Alamo' });
});

it('does not answer «none on duty» for another date in Murcia or outside Madrid capital', async () => {
  const { fetch } = red({
    '/calendar': 'murcia_calendario_94.json',
    'api/pharmacies': 'murcia_region_2026-12-15.json',
    'cofm.es/rest/farmacias': 'cofm_2026-12-17.json',
  });
  for (const args of [
    { provincia: '30', municipio: 'Fortuna', fecha: '2031-01-01' },
    { provincia: '30', municipio: 'Villanueva del Segura', fecha: '2026-12-16' },
    { provincia: '28', municipio: 'Getafe', fecha: '2026-12-16' },
  ])
    expect(
      await guardia(args, { fetch, hoy: '2026-12-17', ahora: '2026-12-17T14:10:00' }),
    ).toMatchObject({ cobertura: 'enlace_oficial', farmacias: null });
});
