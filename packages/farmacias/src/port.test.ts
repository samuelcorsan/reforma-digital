// @vitest-environment node
// Respuestas reales capturadas el 15/12/2026 de la web de guardias del Consejo General, la API de los colegios de
// Castilla-La Mancha y el motor vcomm de Sevilla, las mismas que usa farmacias-cli en sus tests, sin los nombres de los
// titulares. Los valores esperados son los que da la CLI con esas mismas respuestas y la misma hora.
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
  expect(provincias().con_turnos).toBe(18);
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
