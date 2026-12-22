// @vitest-environment node
// Cita previa del Ayuntamiento de Alicante sin red: las capturas anonimizadas de
// testdata/ con el fetch mockeado, para las cuatro herramientas de lectura, la
// caché en memoria y los errores de la fuente.
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { API, maskDocument } from './cita';
import {
  createAlicanteMcp,
  type RespuestaCita,
  type RespuestaHuecos,
  type RespuestaServicios,
} from './index';

const fixture = (nombre: string) =>
  readFileSync(new URL(`../testdata/${nombre}`, import.meta.url), 'utf8');

const servicio = fixture('servicio.json');
const colaR = fixture('cola.json');
const colaY = fixture('cola-Y.json');
const diaVacio = fixture('citas-disponibles-2026-12-11.json');
const horasDia = JSON.stringify([
  '09:00:00',
  '11:15:00',
  '11:30:00',
  '11:45:00',
  '12:00:00',
  '12:15:00',
  '12:30:00',
  '12:45:00',
]);
const citaEjemplo = JSON.stringify({
  codCita: '202612120900R1',
  idServicio: 'R',
  idCola: 'A',
  fecha: '2026-12-12',
  hora: '09:00',
  estado: 'confirmada',
  documento: '12345678Z',
});

type Resultado = { isError?: boolean; content: { text: string }[] };

async function llamar(
  servidor: ReturnType<typeof createAlicanteMcp>,
  nombre: string,
  args: Record<string, unknown>,
): Promise<Resultado> {
  const response = await servidor.fetch(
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
        params: { name: nombre, arguments: args },
      }),
    }),
  );
  const texto = await response.text();
  const match = /^data: (.*)$/m.exec(texto);
  const body = JSON.parse(match?.[1] ?? texto) as { result: Resultado };
  return body.result;
}

function textoDe(resultado: Resultado, indice = 0): string {
  const bloque = resultado.content[indice];
  if (bloque === undefined) throw new Error(`La respuesta no trae el bloque ${indice}.`);
  return bloque.text;
}

type RutasMock = {
  slots?: (fecha: string) => string;
  colaR?: string;
  cita?: { status: number; body: string };
};

function servidorMock(rutas: RutasMock = {}) {
  const base = new URL(API).pathname;
  const llamadas: string[] = [];
  const metodos: string[] = [];
  const fetchImpl = vi.fn<typeof fetch>(async (input, init) => {
    if (typeof input !== 'string') throw new Error('La fuente debe recibir una URL de texto.');
    const url = new URL(input);
    llamadas.push(`${url.pathname}${url.search}`);
    metodos.push(init?.method ?? 'GET');
    if (url.pathname === `${base}/servicio`) return new Response(servicio, { status: 200 });
    if (url.pathname === `${base}/cola`) {
      if (url.searchParams.get('idServicio') === 'R')
        return new Response(rutas.colaR ?? colaR, { status: 200 });
      if (url.searchParams.get('idServicio') === 'Y') return new Response(colaY, { status: 200 });
      return new Response('[]', { status: 200 });
    }
    if (url.pathname === `${base}/citas-disponibles`) {
      const fecha = url.searchParams.get('fecha') ?? '';
      if (rutas.slots !== undefined) return new Response(rutas.slots(fecha), { status: 200 });
      return new Response(fecha === '2026-12-11' ? diaVacio : horasDia, { status: 200 });
    }
    if (url.pathname === `${base}/consultar-cita-previa`) {
      const cita = rutas.cita ?? { status: 200, body: citaEjemplo };
      return new Response(cita.body, { status: cita.status });
    }
    return new Response('no encontrado', { status: 404 });
  });
  return { fetchImpl, llamadas, metodos };
}

describe('Cita previa de Alicante', () => {
  it('lists the gestiones with area filter, limit and the valid areas on an unknown one', async () => {
    const { fetchImpl } = servidorMock();
    const servidor = createAlicanteMcp(fetchImpl);
    const todo = await llamar(servidor, 'servicios_cita', {});
    expect(todo.isError).toBeFalsy();
    const cuerpo = JSON.parse(textoDe(todo)) as RespuestaServicios;
    expect(cuerpo.schema_version).toBe(1);
    expect(cuerpo.servicios).toHaveLength(2);
    expect(cuerpo.servicios[0]).toMatchObject({
      id: 'cita-R-A',
      id_area: 'R',
      id_cola: 'A',
      area: 'Tráfico',
      nombre: 'SANCIONES',
      oficina: 'C/ Capitán Dema 2, 03012',
      telefono: '[[TELEFONO_OCULTO]]',
      correo: '[[CORREO_OCULTO]]',
      solo_telefono: false,
      dias_anticipacion: 15,
      requiere_motivo: false,
    });
    const registro = cuerpo.servicios.find((s) => s.id === 'cita-Y-K');
    expect(registro).toMatchObject({
      id_area: 'Y',
      id_cola: 'K',
      area: 'Servicios Sociales',
      oficina: null,
      telefono: null,
      correo: null,
      dias_anticipacion: 15,
      requiere_motivo: true,
    });
    expect(registro?.descripcion).toContain(
      'C/ Santos Médicos, 8 - 03002\nTel.: [[TELEFONO_OCULTO]]\nEmail: [[CORREO_OCULTO]]',
    );
    expect(registro?.descripcion).not.toContain('<');
    expect(cuerpo.meta).toMatchObject({ desde_cache: false, total: 2 });
    expect(cuerpo.atribucion.fuente).toBe('Ayuntamiento de Alicante');
    expect(textoDe(todo, 1)).toContain('Fuente: Ayuntamiento de Alicante');

    const filtrado = servidorMock();
    const porArea = await llamar(createAlicanteMcp(filtrado.fetchImpl), 'servicios_cita', {
      area: ' r ',
    });
    const cuerpoArea = JSON.parse(textoDe(porArea)) as RespuestaServicios;
    expect(cuerpoArea.servicios).toHaveLength(1);
    expect(cuerpoArea.servicios[0]?.id).toBe('cita-R-A');
    expect(filtrado.llamadas).toContain('/citaprevia/api/cola?idServicio=R');
    expect(filtrado.llamadas).not.toContain('/citaprevia/api/cola?idServicio=Y');

    const limitado = await llamar(servidor, 'servicios_cita', {
      limite: 1,
      refrescar: true,
    });
    const cuerpoLimite = JSON.parse(textoDe(limitado)) as RespuestaServicios;
    expect(cuerpoLimite.servicios).toHaveLength(1);
    expect(cuerpoLimite.meta.total).toBe(2);

    const desconocida = await llamar(servidor, 'servicios_cita', { area: 'Z' });
    expect(desconocida.isError).toBe(true);
    expect(textoDe(desconocida)).toContain('El área de cita previa "Z" no existe.');
    expect(textoDe(desconocida)).toContain('R Tráfico');
    expect(textoDe(desconocida)).toContain('Y Servicios Sociales');
  });

  it('answers the slots of a day and an empty day is zero slots and no error', async () => {
    const { fetchImpl } = servidorMock();
    const servidor = createAlicanteMcp(fetchImpl);
    const vacio = await llamar(servidor, 'huecos_cita', {
      servicio: 'R-A',
      fecha: '2026-12-11',
    });
    expect(vacio.isError).toBeFalsy();
    const cuerpoVacio = JSON.parse(textoDe(vacio)) as RespuestaHuecos;
    expect(cuerpoVacio.huecos).toEqual([]);
    expect(cuerpoVacio.meta.total).toBe(0);

    const lleno = await llamar(servidor, 'huecos_cita', {
      servicio: ' r-a ',
      fecha: '2026-12-10',
    });
    const cuerpoLleno = JSON.parse(textoDe(lleno)) as RespuestaHuecos;
    expect(cuerpoLleno.huecos).toHaveLength(8);
    expect(cuerpoLleno.huecos[0]).toEqual({
      id: 'cita-hueco-R-A-20261210-0900',
      id_area: 'R',
      id_cola: 'A',
      fecha: '2026-12-10',
      hora: '09:00',
    });
    expect(cuerpoLleno.meta).toMatchObject({ desde_cache: false, total: 8 });

    const limitado = await llamar(servidor, 'huecos_cita', {
      servicio: 'R-A',
      fecha: '2026-12-10',
      limite: 2,
    });
    const cuerpoLimite = JSON.parse(textoDe(limitado)) as RespuestaHuecos;
    expect(cuerpoLimite.huecos).toHaveLength(2);
    expect(cuerpoLimite.meta.total).toBe(8);
    expect(cuerpoLimite.meta.desde_cache).toBe(true);

    const fechaMala = await llamar(servidor, 'huecos_cita', {
      servicio: 'R-A',
      fecha: '11/12/2026',
    });
    expect(fechaMala.isError).toBe(true);
    expect(textoDe(fechaMala)).toContain('usa el formato AAAA-MM-DD');

    const areaMala = await llamar(servidor, 'huecos_cita', {
      servicio: 'Z-Q',
      fecha: '2026-12-10',
    });
    expect(areaMala.isError).toBe(true);
    expect(textoDe(areaMala)).toContain('El área de cita previa "Z" no existe.');
  });

  it('caches a day for two minutes and refrescar bypasses the cache', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-12-10T09:00:00Z'));
      const { fetchImpl, llamadas } = servidorMock({
        slots: () => JSON.stringify(['09:00:00', '16:30:00']),
      });
      const servidor = createAlicanteMcp(fetchImpl);
      const primera = await llamar(servidor, 'huecos_cita', {
        servicio: 'R-A',
        fecha: '2026-12-10',
      });
      const cuerpoPrimera = JSON.parse(textoDe(primera)) as RespuestaHuecos;
      expect(cuerpoPrimera.meta.desde_cache).toBe(false);
      expect(cuerpoPrimera.meta.aviso).toBeUndefined();
      const consultasHuecos = () =>
        llamadas.filter((url) => url.includes('/citas-disponibles')).length;
      expect(consultasHuecos()).toBe(1);

      vi.setSystemTime(new Date('2026-12-10T09:00:30Z'));
      const segunda = await llamar(servidor, 'huecos_cita', {
        servicio: 'R-A',
        fecha: '2026-12-10',
      });
      const cuerpoSegunda = JSON.parse(textoDe(segunda)) as RespuestaHuecos;
      expect(cuerpoSegunda.meta.desde_cache).toBe(true);
      expect(cuerpoSegunda.meta.edad_segundos).toBe(30);
      expect(cuerpoSegunda.meta.aviso).toContain('Cortesía: la consulta de esta gestión');
      expect(consultasHuecos()).toBe(1);

      const refrescada = await llamar(servidor, 'huecos_cita', {
        servicio: 'R-A',
        fecha: '2026-12-10',
        refrescar: true,
      });
      const cuerpoRefrescada = JSON.parse(textoDe(refrescada)) as RespuestaHuecos;
      expect(cuerpoRefrescada.meta.desde_cache).toBe(false);
      expect(cuerpoRefrescada.meta.aviso).toBeUndefined();
      expect(consultasHuecos()).toBe(2);

      vi.setSystemTime(new Date('2026-12-10T09:03:00Z'));
      const expirada = await llamar(servidor, 'huecos_cita', {
        servicio: 'R-A',
        fecha: '2026-12-10',
      });
      const cuerpoExpirada = JSON.parse(textoDe(expirada)) as RespuestaHuecos;
      expect(cuerpoExpirada.meta.desde_cache).toBe(false);
      expect(consultasHuecos()).toBe(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it('finds the first slot with manana, tarde and antes_de, and explains an empty walk', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-12-10T09:00:00Z'));
      const mock = servidorMock({
        slots: (fecha) => {
          if (fecha === '2026-12-11') return diaVacio;
          if (fecha === '2026-12-12') return JSON.stringify(['09:00:00', '16:30:00']);
          return JSON.stringify(['10:00:00', '17:00:00']);
        },
      });
      const servidor = createAlicanteMcp(mock.fetchImpl);
      const manana = await llamar(servidor, 'proximo_hueco', {
        servicio: 'R-A',
        manana: true,
      });
      const cuerpoManana = JSON.parse(textoDe(manana)) as RespuestaHuecos;
      expect(cuerpoManana.huecos).toEqual([
        {
          id: 'cita-hueco-R-A-20261212-0900',
          id_area: 'R',
          id_cola: 'A',
          fecha: '2026-12-12',
          hora: '09:00',
        },
      ]);
      expect(cuerpoManana.meta.total).toBe(1);
      const diasPedidos = () =>
        mock.llamadas.filter((url) => url.includes('fecha=')).map((url) => url.split('fecha=')[1]);
      expect(diasPedidos()).toEqual(['2026-12-11', '2026-12-12']);

      const tarde = await llamar(servidor, 'proximo_hueco', {
        servicio: 'R-A',
        tarde: true,
      });
      const cuerpoTarde = JSON.parse(textoDe(tarde)) as RespuestaHuecos;
      expect(cuerpoTarde.huecos[0]?.hora).toBe('16:30');

      const acotado = servidorMock({
        slots: (fecha) => (fecha === '2026-12-13' ? horasDia : diaVacio),
      });
      const hastaAntes = await llamar(createAlicanteMcp(acotado.fetchImpl), 'proximo_hueco', {
        servicio: 'R-A',
        antes_de: '2026-12-12',
      });
      const cuerpoAntes = JSON.parse(textoDe(hastaAntes)) as RespuestaHuecos;
      expect(cuerpoAntes.huecos).toEqual([]);
      expect(cuerpoAntes.meta.total).toBe(0);
      expect(cuerpoAntes.meta.aviso).toBe('No hay hueco antes del 2026-12-12 (antes_de).');
      expect(
        acotado.llamadas
          .filter((url) => url.includes('fecha='))
          .map((url) => url.split('fecha=')[1]),
      ).toEqual(['2026-12-11', '2026-12-12']);

      const sinHueco = servidorMock({ slots: () => diaVacio });
      const vacio = await llamar(createAlicanteMcp(sinHueco.fetchImpl), 'proximo_hueco', {
        servicio: 'R-A',
      });
      const cuerpoVacio = JSON.parse(textoDe(vacio)) as RespuestaHuecos;
      expect(cuerpoVacio.huecos).toEqual([]);
      expect(cuerpoVacio.meta.aviso).toBe(
        'No hay hueco en el horizonte de la gestión (15 días desde el 2026-12-11).',
      );
      expect(sinHueco.llamadas.filter((url) => url.includes('fecha='))).toHaveLength(15);
      const sinTarde = await llamar(createAlicanteMcp(sinHueco.fetchImpl), 'proximo_hueco', {
        servicio: 'R-A',
        tarde: true,
      });
      const cuerpoSinTarde = JSON.parse(textoDe(sinTarde)) as RespuestaHuecos;
      expect(cuerpoSinTarde.meta.aviso).toBe(
        'No hay tarde con hueco en el horizonte de la gestión (15 días desde el 2026-12-11).',
      );

      const excluyentes = await llamar(servidor, 'proximo_hueco', {
        servicio: 'R-A',
        manana: true,
        tarde: true,
      });
      expect(excluyentes.isError).toBe(true);
      expect(textoDe(excluyentes)).toBe(
        'Los argumentos «manana» y «tarde» son excluyentes: elige uno de los dos.',
      );

      const antesPasado = await llamar(servidor, 'proximo_hueco', {
        servicio: 'R-A',
        antes_de: '2026-12-10',
      });
      expect(antesPasado.isError).toBe(true);
      expect(textoDe(antesPasado)).toBe(
        'La fecha «antes_de» 2026-12-10 es anterior al inicio de la búsqueda (el 2026-12-11). El primer día que se consulta es mañana.',
      );

      const gestionMala = await llamar(servidor, 'proximo_hueco', { servicio: 'R-Z' });
      expect(gestionMala.isError).toBe(true);
      expect(textoDe(gestionMala)).toBe(
        'La gestión R-Z de cita previa no existe. Las gestiones del área R son: R-A SANCIONES.',
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it('no guarda en la caché más de quinientas respuestas distintas', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-12-10T09:00:00Z'));
      const { fetchImpl, llamadas } = servidorMock();
      const servidor = createAlicanteMcp(fetchImpl);
      const fechaDe = (indice: number) =>
        new Date(Date.UTC(2026, 0, 1 + indice)).toISOString().slice(0, 10);
      const pedir = (indice: number) =>
        llamar(servidor, 'huecos_cita', { servicio: 'R-A', fecha: fechaDe(indice) });
      const deHuecos = () => llamadas.filter((url) => url.includes('/citas-disponibles')).length;
      for (let indice = 0; indice <= 500; indice++) await pedir(indice);
      // La 501 desaloja la primera: volver a pedirla sale otra vez a la fuente.
      const antes = deHuecos();
      await pedir(0);
      expect(deHuecos()).toBe(antes + 1);
      // La última sigue en la caché: no sale a la fuente y lo dice.
      const antesUltima = deHuecos();
      const ultima = await pedir(500);
      expect(deHuecos()).toBe(antesUltima);
      expect((JSON.parse(textoDe(ultima)) as RespuestaHuecos).meta.desde_cache).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('desescapa las entidades HTML de la descripción, no solo las cinco básicas', async () => {
    const conEntidades = JSON.stringify([
      {
        id: 'A',
        idServicio: 'R',
        nombre: 'SANCIONES',
        descripcion: 'Línea1<br>&aacute;rea &nbsp; fin &amp; m&aacute;s &#233; &euro;',
        maxCitas: 15,
        motivo: false,
        colaRestringida: false,
      },
    ]);
    const { fetchImpl } = servidorMock({ colaR: conEntidades });
    const respuesta = await llamar(createAlicanteMcp(fetchImpl), 'servicios_cita', {});
    const cuerpo = JSON.parse(textoDe(respuesta)) as RespuestaServicios;
    expect(cuerpo.servicios[0]?.descripcion).toBe('Línea1\nárea fin & más é €');
  });

  it('rechaza los argumentos que no conoce en vez de ignorarlos', async () => {
    const { fetchImpl } = servidorMock();
    const servidor = createAlicanteMcp(fetchImpl);
    const sobra = await llamar(servidor, 'servicios_cita', { zona: 'R' });
    expect(sobra.isError).toBe(true);
    expect(textoDe(sobra)).toContain('zona');
    const acentuado = await llamar(servidor, 'proximo_hueco', { servicio: 'R-A', mañana: true });
    expect(acentuado.isError).toBe(true);
  });

  it('consults a booked cita with the masked document and a GET only', async () => {
    const { fetchImpl, llamadas, metodos } = servidorMock();
    const servidor = createAlicanteMcp(fetchImpl);
    const respuesta = await llamar(servidor, 'ver_cita', {
      codigo: '202612120900R1',
      documento: '12345678-Z',
    });
    expect(respuesta.isError).toBeFalsy();
    const cuerpo = JSON.parse(textoDe(respuesta)) as RespuestaCita;
    expect(cuerpo.citas).toHaveLength(1);
    expect(cuerpo.citas[0]).toMatchObject({
      id: 'cita-202612120900R1',
      id_area: 'R',
      id_cola: 'A',
      codigo: '202612120900R1',
      fecha: '2026-12-12',
      hora: '09:00',
      estado: 'confirmada',
      documento_enmascarado: '***678Z*',
    });
    expect(textoDe(respuesta)).not.toContain('12345678');
    expect(llamadas).toContain(
      '/citaprevia/api/consultar-cita-previa?codigoCita=202612120900R1&tipoDocumento=1&documentoIdentidad=12345678-Z',
    );
    expect(metodos).not.toContain('POST');
  });

  it('turns a refused consultation into a readable source error', async () => {
    const fetchImpl = vi.fn<typeof fetch>(
      async () =>
        new Response(
          JSON.stringify({ status: 400, error: 'Bad Request', message: 'Código de cita inválido' }),
          { status: 400 },
        ),
    );
    const respuesta = await llamar(createAlicanteMcp(fetchImpl), 'ver_cita', {
      codigo: 'NOEXISTE',
      documento: '12345678Z',
    });
    expect(respuesta.isError).toBe(true);
    expect(textoDe(respuesta)).toBe(
      'La cita previa no reconoce esos datos: Código de cita inválido.',
    );
  });

  it('masks a document keeping the last four alphanumerics', () => {
    expect(maskDocument('12345678-Z')).toBe('***678Z*');
    expect(maskDocument('X-1234567-L')).toBe('***567L*');
    expect(maskDocument('12')).toBe('***12*');
  });
});
