// @vitest-environment node
// CartoCiudad sin red: recortes de las respuestas reales del geocodificador (Puerta del Sol,
// Madrid), sin datos personales. Solo se comprueba el contrato del servidor, no el callejero.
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
  postalCode: '28012',
  geom: 'POINT(-3.7037 40.4165)',
  lat: 40.41652681555059,
  lng: -3.7037876690807514,
  portalNumber: 7,
  noNumber: false,
  refCatastral: '0444101VK4704C',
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
  it('geocodifica una dirección y normaliza la respuesta', async () => {
    const fetchImpl = conCartociudad(sol);
    const r = await llamar(createCartociudadMcp(fetchImpl), 'geocodificar_direccion', {
      direccion: 'Puerta del Sol, Madrid',
    });
    expect(r.isError).toBeUndefined();
    expect(primeraUrl(fetchImpl).origin + primeraUrl(fetchImpl).pathname).toBe(
      'https://www.cartociudad.es/geocoder/api/geocoder/find',
    );
    expect(primeraUrl(fetchImpl).searchParams.get('q')).toBe('Puerta del Sol, Madrid');
    expect(datos(r)).toEqual({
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
    });
    expect(r.content[1]?.text).toContain('Fuente original: CartoCiudad');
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

  it('dice que no hay coincidencia cuando la fuente responde 204', async () => {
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
    const fetchImpl = conCartociudad(sol);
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
    const fetchImpl = conCartociudad(sol);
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
