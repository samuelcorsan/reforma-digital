// @vitest-environment node
// CartoCiudad sin red: recortes de las respuestas reales del geocodificador (Puerta del Sol,
// Madrid; Calle Mayor de Pamplona, Corera, Palma de Gandía, Ariany y búsquedas por código postal),
// sin datos personales. Solo se comprueba el contrato del servidor, no el callejero.
import { describe, expect, it, vi } from 'vitest';
import { createCartociudadMcp } from './cartociudad';

async function llamar(
  server: ReturnType<typeof createCartociudadMcp>,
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

const sol = {
  id: '280790005778',
  province: 'Madrid',
  provinceCode: '28',
  comunidadAutonoma: 'Comunidad de Madrid',
  comunidadAutonomaCode: '13',
  muni: 'Madrid',
  muniCode: '28079',
  type: 'callejero',
  address: 'PUERTA DEL SOL',
  postalCode: '28013 28014',
  poblacion: 'Madrid',
  geom: 'MULTILINESTRING((-3.7042 40.4166,-3.7032 40.4167))',
  tip_via: 'PLAZA',
  lat: 40.41688155830121,
  lng: -3.7033910963756638,
  portalNumber: null,
  noNumber: null,
  stateMsg: '',
  extension: null,
  state: 0,
  refCatastral: null,
  countryCode: '011',
};
const portal = {
  ...sol,
  id: '13.PV.MUN_280790842318',
  type: 'portal',
  address: 'PUERTA DEL SOL',
  postalCode: '28012',
  geom: 'POINT(-3.7037 40.4165)',
  lat: 40.41652681555059,
  lng: -3.7037876690807514,
  portalNumber: 7,
  noNumber: false,
  refCatastral: '0444101VK4704C',
};
const corera = {
  ...portal,
  id: '17.PV.MUN_260530042553',
  province: 'La Rioja',
  comunidadAutonoma: 'La Rioja',
  muni: 'Corera',
  address: 'MAYOR',
  postalCode: '26144',
  poblacion: 'Corera',
  lat: 42.34047000093019,
  lng: -2.2218900000000392,
  portalNumber: 12,
  extension: '1',
};
const pamplona = {
  ...portal,
  id: '15.PV.MUN_312010096386',
  province: 'Navarra',
  comunidadAutonoma: 'Comunidad Foral de Navarra',
  muni: 'Pamplona/Iruña',
  address: 'CALLE / KALEA MAYOR / NAGUSIA 1, Pamplona/Iruña',
  postalCode: '31001',
  poblacion: 'Pamplona/Iruña',
  tip_via: 'CALLE / KALEA',
  lat: 42.81824087754024,
  lng: -1.6452478824816865,
  portalNumber: 1,
  refCatastral: '31201010996',
};
const palmaGandia = {
  ...portal,
  id: '10.46.G46_461870628299',
  province: 'València/Valencia',
  comunidadAutonoma: 'Comunitat Valenciana',
  muni: 'Palma de Gandía',
  address: 'CALLE SAN MIGUEL 1, Palma de Gandía',
  postalCode: '46724',
  poblacion: 'Palma de Gandía',
  lat: 38.924039207837964,
  lng: -0.2234781308169149,
  portalNumber: 1,
  refCatastral: '0822805YJ4102S',
};
const ariany999 = {
  ...portal,
  id: '04.07.G07_079010121948',
  province: 'Illes Balears',
  comunidadAutonoma: 'Illes Balears',
  muni: 'Ariany',
  address: 'CALLE MAJOR 999, Ariany',
  postalCode: '07529',
  poblacion: 'Ariany',
  lat: 39.65131672373496,
  lng: 3.1143267065221956,
  portalNumber: 999,
  refCatastral: '9993001ED0899S',
};
const madrid1 = {
  ...portal,
  id: '13.PV.MUN_280790145199',
  province: 'Madrid',
  comunidadAutonoma: 'Comunidad de Madrid',
  muni: 'Madrid',
  address: 'CALLE MAYOR 1, Madrid',
  postalCode: '28013',
  poblacion: 'Madrid',
  lat: 40.416461059323886,
  lng: -3.7046584169537073,
  portalNumber: 1,
  refCatastral: '0343302VK4704C',
};
const codpost = {
  id: '28013',
  province: null,
  provinceCode: null,
  comunidadAutonoma: null,
  comunidadAutonomaCode: null,
  muni: null,
  muniCode: null,
  type: 'Codpost',
  address: null,
  postalCode: '28013',
  poblacion: null,
  geom: 'POINT(-3.710476072940467 40.41837136928522)',
  tip_via: null,
  lat: 40.41837136928522,
  lng: -3.710476072940467,
  portalNumber: null,
  noNumber: null,
  stateMsg: '',
  extension: null,
  state: 0,
  refCatastral: null,
  countryCode: '011',
};
const sinPoblacion = {
  ...corera,
  id: '17.PV.MUN_010560029960',
  province: 'Araba/Álava',
  comunidadAutonoma: 'País Vasco/Euskadi',
  muni: 'Harana/Valle de Arana',
  address: 'CALLE MAYOR',
  postalCode: '01117',
  poblacion: null,
  lat: 42.759577000931166,
  lng: -2.319302000000066,
  portalNumber: 1,
  refCatastral: '05600011068',
};

const conCartociudad = (respuesta: unknown, status = 200) =>
  vi.fn<typeof fetch>(async () =>
    status === 204 ? new Response(null, { status }) : Response.json(respuesta, { status }),
  );

const primeraUrl = (fetchImpl: ReturnType<typeof conCartociudad>) => {
  const peticion = fetchImpl.mock.calls[0]?.[0];
  if (typeof peticion !== 'string') throw new Error('Se esperaba una petición como cadena.');
  return new URL(peticion);
};

describe('CartoCiudad', () => {
  it('geocodifica una dirección y normaliza las coincidencias', async () => {
    const fetchImpl = conCartociudad([sol]);
    const r = await llamar(createCartociudadMcp(fetchImpl), 'geocodificar_direccion', {
      direccion: 'Puerta del Sol, Madrid',
    });
    expect(r.isError).toBeUndefined();
    expect(primeraUrl(fetchImpl).origin + primeraUrl(fetchImpl).pathname).toBe(
      'https://www.cartociudad.es/geocoder/api/geocoder/candidates',
    );
    expect(primeraUrl(fetchImpl).searchParams.get('q')).toBe('Puerta del Sol, Madrid');
    expect(datos(r)).toEqual({
      consulta: 'Puerta del Sol, Madrid',
      resultados: [
        {
          id: '280790005778',
          tipo: 'callejero',
          direccion: 'PUERTA DEL SOL',
          via: 'PLAZA',
          portal: null,
          municipio: 'Madrid',
          provincia: 'Madrid',
          comunidad_autonoma: 'Comunidad de Madrid',
          poblacion: 'Madrid',
          codigo_postal: '28013 28014',
          coordenadas: { lat: 40.41688155830121, lon: -3.7033910963756638 },
          referencia_catastral: null,
          coincide_municipio: true,
          coincide_numero: null,
          avisos: [],
        },
      ],
    });
    expect(r.content[1]?.text).toContain('Fuente original: CartoCiudad');
  });

  it('prioriza la coincidencia del municipio y el número y marca las que no coinciden', async () => {
    const fetchImpl = conCartociudad([corera, pamplona]);
    const r = await llamar(createCartociudadMcp(fetchImpl), 'geocodificar_direccion', {
      direccion: 'Calle Mayor 1, Pamplona',
    });
    expect(r.isError).toBeUndefined();
    const resultado = datos(r);
    expect(resultado.aviso).toBeUndefined();
    expect(resultado.resultados).toHaveLength(2);
    expect(resultado.resultados[0]).toMatchObject({
      id: pamplona.id,
      municipio: 'Pamplona/Iruña',
      portal: 1,
      coincide_municipio: true,
      coincide_numero: true,
      avisos: [],
    });
    expect(resultado.resultados[1]).toMatchObject({
      id: corera.id,
      municipio: 'Corera',
      portal: 12,
      coincide_municipio: false,
      coincide_numero: false,
    });
    expect(resultado.resultados[1].avisos).toEqual([
      'El municipio (Corera) no coincide con el indicado («Pamplona»).',
      'El número de portal (12) no coincide con el pedido (1).',
    ]);
  });

  it('avisa si ninguna coincidencia corresponde al municipio pedido', async () => {
    const fetchImpl = conCartociudad([palmaGandia]);
    const r = await llamar(createCartociudadMcp(fetchImpl), 'geocodificar_direccion', {
      direccion: 'Calle San Miguel 1, Palma',
    });
    expect(r.isError).toBeUndefined();
    const resultado = datos(r);
    expect(resultado.aviso).toContain('municipio indicado («Palma»)');
    expect(resultado.resultados[0]).toMatchObject({
      id: palmaGandia.id,
      municipio: 'Palma de Gandía',
      coincide_municipio: false,
      coincide_numero: true,
    });
    expect(resultado.resultados[0].avisos).toEqual([
      'El municipio (Palma de Gandía) no coincide con el indicado («Palma»).',
    ]);
  });

  it('avisa si ninguna coincidencia corresponde al número pedido', async () => {
    const fetchImpl = conCartociudad([ariany999, madrid1]);
    const r = await llamar(createCartociudadMcp(fetchImpl), 'geocodificar_direccion', {
      direccion: 'Calle Mayor 9999, Madrid',
    });
    expect(r.isError).toBeUndefined();
    const resultado = datos(r);
    expect(resultado.aviso).toContain('número indicado (9999)');
    expect(resultado.resultados[0]).toMatchObject({
      id: madrid1.id,
      municipio: 'Madrid',
      portal: 1,
      coincide_municipio: true,
      coincide_numero: false,
    });
    const ariany = resultado.resultados.find((x: { id: string }) => x.id === ariany999.id);
    expect(ariany).toMatchObject({
      municipio: 'Ariany',
      portal: 999,
      coincide_municipio: false,
      coincide_numero: false,
    });
  });

  it('acepta campos nulos de población, municipio, provincia y dirección', async () => {
    const sinPoblacionFetch = conCartociudad([sinPoblacion]);
    const calleMayor = await llamar(
      createCartociudadMcp(sinPoblacionFetch),
      'geocodificar_direccion',
      { direccion: 'Calle Mayor 1' },
    );
    expect(calleMayor.isError).toBeUndefined();
    const resultado = datos(calleMayor);
    expect(resultado.aviso).toBeUndefined();
    expect(resultado.resultados[0]).toMatchObject({
      id: sinPoblacion.id,
      poblacion: null,
      portal: 1,
      coincide_municipio: null,
      coincide_numero: true,
      avisos: [],
    });

    const codpostFetch = conCartociudad([codpost]);
    const porCodigoPostal = await llamar(
      createCartociudadMcp(codpostFetch),
      'geocodificar_direccion',
      { direccion: '28013' },
    );
    expect(porCodigoPostal.isError).toBeUndefined();
    expect(datos(porCodigoPostal)).toMatchObject({
      consulta: '28013',
      resultados: [
        {
          id: '28013',
          tipo: 'Codpost',
          direccion: null,
          via: null,
          portal: null,
          municipio: null,
          provincia: null,
          comunidad_autonoma: null,
          poblacion: null,
          codigo_postal: '28013',
          coincide_municipio: null,
          coincide_numero: null,
          avisos: [],
        },
      ],
    });

    const inverso = await llamar(
      createCartociudadMcp(conCartociudad(codpost)),
      'geocodificar_inverso',
      { lat: 40.4183, lon: -3.7104 },
    );
    expect(inverso.isError).toBeUndefined();
    expect(datos(inverso)).toMatchObject({
      id: '28013',
      tipo: 'Codpost',
      direccion: null,
      municipio: null,
      provincia: null,
      comunidad_autonoma: null,
      poblacion: null,
    });
  });

  it('geocodifica inverso con latitud y longitud', async () => {
    const fetchImpl = conCartociudad(portal);
    const r = await llamar(createCartociudadMcp(fetchImpl), 'geocodificar_inverso', {
      lat: 40.4165,
      lon: -3.7037,
    });
    const url = primeraUrl(fetchImpl);
    expect(url.pathname).toBe('/geocoder/api/geocoder/reverseGeocode');
    expect(url.searchParams.get('lat')).toBe('40.4165');
    expect(url.searchParams.get('lon')).toBe('-3.7037');
    expect(datos(r)).toMatchObject({
      tipo: 'portal',
      portal: 7,
      referencia_catastral: '0444101VK4704C',
      codigo_postal: '28012',
    });
  });

  it('dice que no hay coincidencia cuando la fuente responde 204 o una lista vacía', async () => {
    const direccion = await llamar(
      createCartociudadMcp(conCartociudad(null, 204)),
      'geocodificar_direccion',
      { direccion: 'calle que no existe 1' },
    );
    expect(direccion).toMatchObject({
      isError: true,
      content: [
        { text: 'No se ha encontrado esa dirección. Prueba con el municipio o la provincia.' },
      ],
    });
    const vacia = await llamar(
      createCartociudadMcp(conCartociudad([])),
      'geocodificar_direccion',
      { direccion: 'calle que no existe 1' },
    );
    expect(vacia).toMatchObject({
      isError: true,
      content: [
        { text: 'No se ha encontrado esa dirección. Prueba con el municipio o la provincia.' },
      ],
    });
    const reverso = await llamar(
      createCartociudadMcp(conCartociudad(null, 204)),
      'geocodificar_inverso',
      { lat: 36, lon: -5.6 },
    );
    expect(reverso).toMatchObject({
      isError: true,
      content: [{ text: 'No se ha encontrado ninguna dirección en esas coordenadas.' }],
    });
  });

  it('valida la entrada antes de consultar la fuente', async () => {
    const fetchImpl = conCartociudad([sol]);
    const servidor = createCartociudadMcp(fetchImpl);
    expect((await llamar(servidor, 'geocodificar_direccion', { direccion: '  ' })).isError).toBe(
      true,
    );
    expect((await llamar(servidor, 'geocodificar_inverso', { lat: 100, lon: 0 })).isError).toBe(
      true,
    );
    expect((await llamar(servidor, 'geocodificar_inverso', { lat: 0, lon: 200 })).isError).toBe(
      true,
    );
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('explica si la fuente cae, limita, responde mal o algo ilegible', async () => {
    const caida = await llamar(
      createCartociudadMcp(
        vi.fn<typeof fetch>(async () => {
          throw new Error('se cortó la red');
        }),
      ),
      'geocodificar_direccion',
      { direccion: 'Madrid' },
    );
    expect(caida).toMatchObject({
      isError: true,
      content: [{ text: 'CartoCiudad no responde. Prueba más tarde.' }],
    });
    const saturada = await llamar(
      createCartociudadMcp(conCartociudad(null, 429)),
      'geocodificar_direccion',
      { direccion: 'Madrid' },
    );
    expect(saturada).toMatchObject({
      isError: true,
      content: [{ text: 'CartoCiudad recibe demasiadas consultas. Prueba más tarde.' }],
    });
    const otroError = await llamar(
      createCartociudadMcp(conCartociudad(null, 500)),
      'geocodificar_direccion',
      { direccion: 'Madrid' },
    );
    expect(otroError).toMatchObject({
      isError: true,
      content: [{ text: 'CartoCiudad respondió 500.' }],
    });
    const ilegible = await llamar(
      createCartociudadMcp(conCartociudad({ otra: 'cosa' })),
      'geocodificar_direccion',
      { direccion: 'Madrid' },
    );
    expect(ilegible).toMatchObject({
      isError: true,
      content: [{ text: 'CartoCiudad respondió algo que no se puede leer. Prueba más tarde.' }],
    });
  });

  it('reutiliza la caché y no guarda un fallo', async () => {
    const fetchImpl = conCartociudad([sol]);
    const servidor = createCartociudadMcp(fetchImpl);
    await llamar(servidor, 'geocodificar_direccion', { direccion: 'Madrid' });
    await llamar(servidor, 'geocodificar_direccion', { direccion: 'Madrid' });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const opciones = fetchImpl.mock.calls[0]?.[1];
    expect(opciones).toMatchObject({ redirect: 'error' });
    expect(opciones?.signal).toBeInstanceOf(AbortSignal);

    const fallo = conCartociudad(null, 500);
    const otro = createCartociudadMcp(fallo);
    await llamar(otro, 'geocodificar_direccion', { direccion: 'Madrid' });
    await llamar(otro, 'geocodificar_direccion', { direccion: 'Madrid' });
    expect(fallo).toHaveBeenCalledTimes(2);
  });
});
