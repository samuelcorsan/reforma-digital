// @vitest-environment node
// Cita previa del Ayuntamiento de Alicante sin red: las capturas anonimizadas de
// testdata/ con el fetch mockeado, para las tres herramientas de lectura, la
// caché en memoria y los errores de la fuente.
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { API } from './cita';
import { createAlicanteMcp, type RespuestaHuecos, type RespuestaServicios } from './index';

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
};

function servidorMock(rutas: RutasMock = {}) {
  const base = new URL(API).pathname;
  const llamadas: string[] = [];
  const fetchImpl = vi.fn<typeof fetch>(async (input) => {
    if (typeof input !== 'string') throw new Error('La fuente debe recibir una URL de texto.');
    const url = new URL(input);
    llamadas.push(`${url.pathname}${url.search}`);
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
    return new Response('no encontrado', { status: 404 });
  });
  return { fetchImpl, llamadas };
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
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-12-10T09:00:00Z'));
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
      expect(cuerpoVacio.meta.aviso).toBeUndefined();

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
    } finally {
      vi.useRealTimers();
    }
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
        new Date(Date.UTC(2026, 11, 10 + indice)).toISOString().slice(0, 10);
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

  it('huecos_cita valida la cola, rechaza fechas pasadas y avisa si supera el horizonte', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-12-10T09:00:00Z'));
      const { fetchImpl, llamadas } = servidorMock();
      const servidor = createAlicanteMcp(fetchImpl);

      const colaMala = await llamar(servidor, 'huecos_cita', {
        servicio: 'R-Z',
        fecha: '2026-12-10',
      });
      expect(colaMala.isError).toBe(true);
      expect(textoDe(colaMala)).toBe(
        'La gestión R-Z de cita previa no existe. Las gestiones del área R son: R-A SANCIONES.',
      );
      expect(llamadas.filter((url) => url.includes('/citas-disponibles'))).toHaveLength(0);

      const pasada = await llamar(servidor, 'huecos_cita', {
        servicio: 'R-A',
        fecha: '2020-01-07',
      });
      expect(pasada.isError).toBe(true);
      expect(textoDe(pasada)).toBe(
        'La fecha 2020-01-07 ya ha pasado: hoy en Madrid es 2026-12-10. Elige un día a partir de hoy.',
      );

      const enHorizonte = await llamar(servidor, 'huecos_cita', {
        servicio: 'R-A',
        fecha: '2026-12-25',
      });
      expect(enHorizonte.isError).toBeFalsy();
      expect((JSON.parse(textoDe(enHorizonte)) as RespuestaHuecos).meta.aviso).toBeUndefined();

      const fueraHorizonte = await llamar(servidor, 'huecos_cita', {
        servicio: 'R-A',
        fecha: '2026-12-26',
      });
      expect(fueraHorizonte.isError).toBeFalsy();
      const cuerpoFuera = JSON.parse(textoDe(fueraHorizonte)) as RespuestaHuecos;
      expect(cuerpoFuera.huecos).toHaveLength(8);
      expect(cuerpoFuera.meta.aviso).toBe(
        'La fecha 2026-12-26 supera el horizonte de la gestión R-A (15 días, hasta el 2026-12-25).',
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it('proximo_hueco limita a 31 días por llamada, continúa con desde y avisa de solo_telefono', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-12-10T09:00:00Z'));
      const cola60 = JSON.stringify([
        {
          id: 'A',
          idServicio: 'R',
          nombre: 'SANCIONES',
          maxCitas: 60,
          motivo: false,
          colaRestringida: false,
        },
      ]);
      const tope = servidorMock({ colaR: cola60, slots: () => diaVacio });
      const servidorTope = createAlicanteMcp(tope.fetchImpl);
      const limitado = await llamar(servidorTope, 'proximo_hueco', { servicio: 'R-A' });
      const cuerpoLimitado = JSON.parse(textoDe(limitado)) as RespuestaHuecos;
      expect(cuerpoLimitado.huecos).toEqual([]);
      expect(cuerpoLimitado.meta.aviso).toBe(
        'No hay hueco hasta el 2027-01-10: se han mirado 31 días por llamada. Para seguir, llama otra vez con «desde»: 2027-01-11.',
      );
      expect(tope.llamadas.filter((url) => url.includes('fecha='))).toHaveLength(31);

      const continuacion = servidorMock({
        colaR: cola60,
        slots: (fecha) => (fecha === '2027-01-15' ? horasDia : diaVacio),
      });
      const sigue = await llamar(createAlicanteMcp(continuacion.fetchImpl), 'proximo_hueco', {
        servicio: 'R-A',
        desde: '2027-01-11',
      });
      const cuerpoSigue = JSON.parse(textoDe(sigue)) as RespuestaHuecos;
      expect(cuerpoSigue.huecos[0]).toMatchObject({ fecha: '2027-01-15', hora: '09:00' });
      expect(
        continuacion.llamadas
          .filter((url) => url.includes('fecha='))
          .map((url) => url.split('fecha=')[1]),
      ).toEqual(['2027-01-11', '2027-01-12', '2027-01-13', '2027-01-14', '2027-01-15']);

      const desdePasado = await llamar(servidorTope, 'proximo_hueco', {
        servicio: 'R-A',
        desde: '2026-12-10',
      });
      expect(desdePasado.isError).toBe(true);
      expect(textoDe(desdePasado)).toBe(
        'La fecha «desde» 2026-12-10 es anterior al inicio de la búsqueda (el 2026-12-11). El primer día que se consulta es mañana.',
      );

      const colaTelefono = JSON.stringify([
        {
          id: 'A',
          idServicio: 'R',
          nombre: 'SANCIONES',
          maxCitas: 15,
          motivo: false,
          colaRestringida: true,
        },
      ]);
      const telefono = servidorMock({
        colaR: colaTelefono,
        slots: (fecha) => (fecha === '2026-12-11' ? horasDia : diaVacio),
      });
      const conTelefono = await llamar(createAlicanteMcp(telefono.fetchImpl), 'proximo_hueco', {
        servicio: 'R-A',
      });
      const cuerpoTelefono = JSON.parse(textoDe(conTelefono)) as RespuestaHuecos;
      expect(cuerpoTelefono.huecos[0]).toMatchObject({ fecha: '2026-12-11', hora: '09:00' });
      expect(cuerpoTelefono.meta.aviso).toBe(
        'La gestión R-A no se reserva en línea: es solo por teléfono.',
      );

      const conRefrescar = await llamar(servidorTope, 'proximo_hueco', {
        servicio: 'R-A',
        refrescar: true,
      });
      expect(conRefrescar.isError).toBe(true);
      expect(textoDe(conRefrescar)).toContain('refrescar');
    } finally {
      vi.useRealTimers();
    }
  });

  it('avisa solo del tramo mirado cuando desde no parte de mañana', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-12-10T09:00:00Z'));
      const mock = servidorMock({ slots: () => diaVacio });
      const servidor = createAlicanteMcp(mock.fetchImpl);
      const cerca = JSON.parse(
        textoDe(await llamar(servidor, 'proximo_hueco', { servicio: 'R-A', desde: '2026-12-20' })),
      ) as RespuestaHuecos;
      expect(cerca.meta.aviso).toBe(
        'No hay hueco entre el 2026-12-20 y el 2026-12-25: el horizonte de la gestión llega hasta el 2026-12-25.',
      );
      const fuera = await llamar(servidor, 'proximo_hueco', {
        servicio: 'R-A',
        desde: '2027-02-01',
      });
      expect(fuera.isError).toBe(true);
      expect(textoDe(fuera)).toContain('más allá del horizonte');
    } finally {
      vi.useRealTimers();
    }
  });
});
