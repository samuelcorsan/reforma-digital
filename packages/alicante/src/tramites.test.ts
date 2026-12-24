// @vitest-environment node
// Trámites y carpeta ciudadana del Ayuntamiento de Alicante sin red: las capturas recortadas de
// testdata/ con el fetch mockeado, para las tres herramientas de lectura, la caché en memoria y
// los errores de la fuente.
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import {
  createAlicanteMcp,
  type RespuestaEnlaceCarpeta,
  type RespuestaTramite,
  type RespuestaTramites,
} from './index';

const fixture = (nombre: string) =>
  readFileSync(new URL(`../testdata/${nombre}`, import.meta.url), 'utf8');

const catalogo = fixture('servicios.html');
const ficha = fixture('ficha-tramite-empadronamiento.html');
const carpeta = fixture('carpeta-ciudadana.html');

const CATALOGO_URL = 'https://sedeelectronica.alicante.es/servicios.php';
const FICHA_URL = 'https://www.alicante.es/es/node/1793';
const CARPETA_URL = 'https://sedeelectronica.alicante.es/carpeta-ciudadana/';
const TRAMITADOR_URBA =
  'https://bpm.alicante.es/OAC/TramitadorExt.jsp?useClave=true&texpcod=URBA&idioma=es';
const TRAMITADOR_ES03 =
  'https://bpm.alicante.es/OAC/TramitadorExt.jsp?idioma=es&texpcod=ES03&useClave=true';
const CARPETA_ACCESO = 'https://sedeelectronica.alicante.es/carpeta-ciudadana/identifica-clave.php';
const INSTRUCCIONES = 'Abre este enlace e identifícate tú. Este programa no puede hacerlo por ti.';
const CONTENIDOS_CARPETA = [
  'Tributos municipales',
  'Datos de empadronamiento',
  'Multas de tráfico',
  'Expedientes municipales y registro municipal de entrada y salida',
];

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
  catalogo?: string;
  ficha?: string;
  carpeta?: string;
};

function servidorMock(rutas: RutasMock = {}) {
  const llamadas: string[] = [];
  const fetchImpl = vi.fn<typeof fetch>(async (input) => {
    if (typeof input !== 'string') throw new Error('La fuente debe recibir una URL de texto.');
    llamadas.push(input);
    if (input === CATALOGO_URL) return new Response(rutas.catalogo ?? catalogo, { status: 200 });
    if (input === FICHA_URL) return new Response(rutas.ficha ?? ficha, { status: 200 });
    if (input === CARPETA_URL) return new Response(rutas.carpeta ?? carpeta, { status: 200 });
    return new Response('no encontrado', { status: 404 });
  });
  return { fetchImpl, llamadas };
}

describe('Trámites y carpeta ciudadana de Alicante', () => {
  it('busca en el catálogo con filtros, límite, lista vacía y fila tramitadora', async () => {
    const { fetchImpl } = servidorMock();
    const servidor = createAlicanteMcp(fetchImpl);
    const todo = await llamar(servidor, 'buscar_tramites', {});
    expect(todo.isError).toBeFalsy();
    const cuerpo = JSON.parse(textoDe(todo)) as RespuestaTramites;
    expect(cuerpo.schema_version).toBe(1);
    expect(cuerpo.tramites).toHaveLength(17);
    expect(cuerpo.meta).toMatchObject({ desde_cache: false, total: 17 });
    expect(cuerpo.atribucion.fuente).toBe('Ayuntamiento de Alicante');
    expect(textoDe(todo, 1)).toContain('Fuente: Ayuntamiento de Alicante');

    expect(cuerpo.tramites[0]).toMatchObject({
      id: '44953',
      titulo: 'Realización de trámites con IMPULSALICANTE Agencia Local de Desarrollo',
      area: 'Agencia Local de Desarrollo',
      descripcion: null,
      documentos: null,
      lugares: null,
      enlace_online: null,
      auth: null,
      handoff: null,
    });

    const tramitador = cuerpo.tramites.find((t) => t.enlace_online !== null);
    expect(tramitador).toMatchObject({
      id: TRAMITADOR_URBA,
      titulo: 'Trámites Concejalía de Urbanismo',
      area: 'Urbanismo',
      descripcion: null,
      documentos: null,
      lugares: null,
      enlace_online: TRAMITADOR_URBA,
      auth: 'clave',
    });
    expect(tramitador?.handoff).toEqual({
      requerido: true,
      nivel: 'alto',
      metodos: ['clave', 'certificado'],
      url: TRAMITADOR_URBA,
      instrucciones: INSTRUCCIONES,
    });

    const porArea = await llamar(createAlicanteMcp(servidorMock().fetchImpl), 'buscar_tramites', {
      area: 'PADRÓN',
    });
    const cuerpoArea = JSON.parse(textoDe(porArea)) as RespuestaTramites;
    expect(cuerpoArea.tramites).toHaveLength(10);
    expect(cuerpoArea.tramites.every((t) => t.area === 'Padrón de habitantes')).toBe(true);

    const combinado = await llamar(createAlicanteMcp(servidorMock().fetchImpl), 'buscar_tramites', {
      area: 'PADRÓN',
      texto: 'EMPADRONAMIENTO',
      grep: 'colectivo',
    });
    const cuerpoCombinado = JSON.parse(textoDe(combinado)) as RespuestaTramites;
    expect(cuerpoCombinado.tramites).toHaveLength(1);
    expect(cuerpoCombinado.tramites[0]?.titulo).toBe(
      'Informe o certificado de empadronamiento colectivo',
    );

    const sinRegex = await llamar(createAlicanteMcp(servidorMock().fetchImpl), 'buscar_tramites', {
      texto: 'empa.*ento',
    });
    const cuerpoSinRegex = JSON.parse(textoDe(sinRegex)) as RespuestaTramites;
    expect(cuerpoSinRegex.tramites).toEqual([]);
    expect(cuerpoSinRegex.meta.total).toBe(0);

    const limitado = await llamar(createAlicanteMcp(servidorMock().fetchImpl), 'buscar_tramites', {
      limite: 2,
    });
    const cuerpoLimite = JSON.parse(textoDe(limitado)) as RespuestaTramites;
    expect(cuerpoLimite.tramites).toHaveLength(2);
    expect(cuerpoLimite.meta.total).toBe(17);

    const vacio = await llamar(createAlicanteMcp(servidorMock().fetchImpl), 'buscar_tramites', {
      texto: 'no-existe-xyz',
    });
    expect(vacio.isError).toBeFalsy();
    const cuerpoVacio = JSON.parse(textoDe(vacio)) as RespuestaTramites;
    expect(cuerpoVacio.tramites).toEqual([]);
    expect(cuerpoVacio.meta.total).toBe(0);
  });

  it('muestra la ficha de un trámite con descripción, documentos, lugares y handoff', async () => {
    const { fetchImpl, llamadas } = servidorMock();
    const servidor = createAlicanteMcp(fetchImpl);
    const respuesta = await llamar(servidor, 'ver_tramite', { id: '1793' });
    expect(respuesta.isError).toBeFalsy();
    const cuerpo = JSON.parse(textoDe(respuesta)) as RespuestaTramite;
    expect(cuerpo.tramites).toHaveLength(1);
    const tramite = cuerpo.tramites[0];
    expect(tramite).toMatchObject({
      id: '1793',
      titulo: 'Altas y cambios de domicilio en el Padrón Municipal de Habitantes',
      area: 'Padrón de habitantes',
      enlace_online: TRAMITADOR_ES03,
      auth: 'clave',
    });
    expect(tramite?.descripcion).toContain('Inscripción en el Padrón Municipal de Habitantes');
    expect(tramite?.descripcion).not.toContain('<');
    expect(tramite?.documentos).toHaveLength(3);
    expect(tramite?.documentos?.[0]).toEqual({
      titulo:
        'Todos los documentos a presentar tienen que estar en vigor y deben ser originales, salvo que se indique lo contrario.',
      url: null,
    });
    expect(tramite?.lugares).toEqual([
      "Oficina de Atención Ciudadana (OAC) 'Séneca'",
      "Oficina de Atención Ciudadana (OAC) 'Labradores'",
    ]);
    expect(tramite?.handoff).toEqual({
      requerido: true,
      nivel: 'alto',
      metodos: ['clave', 'certificado'],
      url: TRAMITADOR_ES03,
      instrucciones: INSTRUCCIONES,
    });
    expect(cuerpo.meta.total).toBe(1);
    expect(llamadas).toEqual([CATALOGO_URL, FICHA_URL]);
    expect(llamadas).not.toContain(TRAMITADOR_ES03);
  });

  it('responde desde el catálogo si la ficha no se puede pedir, como la fila del tramitador', async () => {
    const { fetchImpl, llamadas } = servidorMock();
    const respuesta = await llamar(createAlicanteMcp(fetchImpl), 'ver_tramite', {
      id: TRAMITADOR_URBA,
    });
    expect(respuesta.isError).toBeFalsy();
    const cuerpo = JSON.parse(textoDe(respuesta)) as RespuestaTramite;
    const tramite = cuerpo.tramites[0];
    expect(tramite).toMatchObject({
      id: TRAMITADOR_URBA,
      titulo: 'Trámites Concejalía de Urbanismo',
      area: 'Urbanismo',
      descripcion: null,
      documentos: null,
      lugares: null,
      enlace_online: TRAMITADOR_URBA,
      auth: 'clave',
    });
    expect(tramite?.handoff?.url).toBe(TRAMITADOR_URBA);
    expect(llamadas).toEqual([CATALOGO_URL]);
  });

  it('marca auth certificado cuando la ficha enlaza fuera del tramitador', async () => {
    const fichaCertificado = `<!DOCTYPE html><html><head>
<link rel="canonical" href="https://www.alicante.es/es/tramites/con-certificado" />
</head><body>
<span property="dc:title" content="Trámite con certificado"></span>
<div class="field field-name-field-tramite-con-certificado"><div class="field-item even">Sí</div></div>
<div class="field field-name-field-tramite-enlace"><a href="https://www.alicante.es/es/contenidos/tramites-sede-electronica">Acceso</a></div>
</body></html>`;
    const { fetchImpl } = servidorMock({ ficha: fichaCertificado });
    const respuesta = await llamar(createAlicanteMcp(fetchImpl), 'ver_tramite', { id: '1793' });
    expect(respuesta.isError).toBeFalsy();
    const cuerpo = JSON.parse(textoDe(respuesta)) as RespuestaTramite;
    expect(cuerpo.tramites[0]).toMatchObject({
      titulo: 'Trámite con certificado',
      area: 'Padrón de habitantes',
      descripcion: null,
      documentos: null,
      lugares: null,
      enlace_online: 'https://www.alicante.es/es/contenidos/tramites-sede-electronica',
      auth: 'certificado',
      handoff: null,
    });
  });

  it('falla con un identificador que no está en el catálogo o está vacío', async () => {
    const mock = servidorMock();
    const servidor = createAlicanteMcp(mock.fetchImpl);
    const desconocido = await llamar(servidor, 'ver_tramite', { id: '999999' });
    expect(desconocido.isError).toBe(true);
    expect(textoDe(desconocido)).toContain('999999');
    expect(textoDe(desconocido)).toContain('buscar_tramites');
    expect(mock.llamadas).toEqual([CATALOGO_URL]);

    const vacio = servidorMock();
    const sinId = await llamar(createAlicanteMcp(vacio.fetchImpl), 'ver_tramite', { id: '' });
    expect(sinId.isError).toBe(true);
    expect(textoDe(sinId)).toContain('id');
    expect(vacio.llamadas).toEqual([]);
  });

  it('avisa de que el catálogo cambió en vez de devolver una lista vacía', async () => {
    const { fetchImpl } = servidorMock({
      catalogo: '<html><body><h2>Catálogo</h2></body></html>',
    });
    const respuesta = await llamar(createAlicanteMcp(fetchImpl), 'buscar_tramites', {});
    expect(respuesta.isError).toBe(true);
    expect(textoDe(respuesta)).toBe(
      'La web del Ayuntamiento ha cambiado: el catálogo y las fichas de trámites ya no responden como antes.',
    );
  });

  it('devuelve el enlace de la carpeta ciudadana para una sección', async () => {
    const { fetchImpl, llamadas } = servidorMock();
    const servidor = createAlicanteMcp(fetchImpl);
    const respuesta = await llamar(servidor, 'enlace_carpeta', { seccion: 'padron' });
    expect(respuesta.isError).toBeFalsy();
    const cuerpo = JSON.parse(textoDe(respuesta)) as RespuestaEnlaceCarpeta;
    expect(cuerpo.enlaces).toHaveLength(1);
    expect(cuerpo.enlaces[0]).toEqual({
      id: 'carpeta-ciudadana',
      seccion: 'Datos de empadronamiento',
      contenidos: CONTENIDOS_CARPETA,
      handoff: {
        requerido: true,
        nivel: 'alto',
        metodos: ['clave', 'certificado'],
        url: CARPETA_ACCESO,
        instrucciones: INSTRUCCIONES,
      },
    });
    expect(cuerpo.consulta).toEqual({ seccion: 'padron' });
    expect(cuerpo.meta.total).toBe(1);
    expect(textoDe(respuesta, 1)).toContain('Fuente: Ayuntamiento de Alicante');
    expect(llamadas).toEqual([CARPETA_URL]);

    const acentos = await llamar(servidor, 'enlace_carpeta', { seccion: 'PADRÓN' });
    const cuerpoAcentos = JSON.parse(textoDe(acentos)) as RespuestaEnlaceCarpeta;
    expect(cuerpoAcentos.enlaces[0]?.seccion).toBe('Datos de empadronamiento');
  });

  it('rechaza secciones ambiguas, desconocidas, cortas y notificaciones', async () => {
    const ambiguo = await llamar(createAlicanteMcp(servidorMock().fetchImpl), 'enlace_carpeta', {
      seccion: 'municipales',
    });
    expect(ambiguo.isError).toBe(true);
    expect(textoDe(ambiguo)).toContain('Tributos municipales');
    expect(textoDe(ambiguo)).toContain('Expedientes municipales');

    const desconocido = await llamar(
      createAlicanteMcp(servidorMock().fetchImpl),
      'enlace_carpeta',
      { seccion: 'vegetales' },
    );
    expect(desconocido.isError).toBe(true);
    expect(textoDe(desconocido)).toContain('vegetales');
    for (const contenido of CONTENIDOS_CARPETA) {
      expect(textoDe(desconocido)).toContain(contenido);
    }

    for (const corta of ['', ' ', 'y', 'tra', 'io']) {
      const mock = servidorMock();
      const respuesta = await llamar(createAlicanteMcp(mock.fetchImpl), 'enlace_carpeta', {
        seccion: corta,
      });
      expect(respuesta.isError).toBe(true);
      expect(textoDe(respuesta)).toContain('demasiado corto');
      expect(textoDe(respuesta)).toContain('Tributos municipales');
      expect(mock.llamadas).toEqual([]);
    }

    const notificaciones = servidorMock();
    const respuesta = await llamar(createAlicanteMcp(notificaciones.fetchImpl), 'enlace_carpeta', {
      seccion: 'notificaciones',
    });
    expect(respuesta.isError).toBe(true);
    expect(textoDe(respuesta)).toContain('notificaciones');
    expect(textoDe(respuesta)).toContain('no publica');
    expect(notificaciones.llamadas).toEqual([]);
  });

  it('avisa de que la carpeta ciudadana cambió si los contenidos no son los cuatro esperados', async () => {
    const body = `<h3>¿Qué es la Carpeta Ciudadana?</h3>
<ul><li>Tributos municipales.</li><li>Datos de empadronamiento.</li><li>Multas de tráfico.</li></ul>
<a href="identifica-clave.php">Acceder a la Carpeta Ciudadana</a>`;
    const { fetchImpl } = servidorMock({ carpeta: body });
    const respuesta = await llamar(createAlicanteMcp(fetchImpl), 'enlace_carpeta', {
      seccion: 'tributos',
    });
    expect(respuesta.isError).toBe(true);
    expect(textoDe(respuesta)).toBe(
      'La web del Ayuntamiento ha cambiado: la carpeta ciudadana ya no responde como antes.',
    );

    const fuera = `<h3>¿Qué es la Carpeta Ciudadana?</h3>
<ul><li>Tributos municipales.</li><li>Datos de empadronamiento.</li><li>Multas de tráfico.</li><li>Expedientes municipales y registro municipal de entrada y salida.</li></ul>
<a href="https://evil.example/login">Acceder a la Carpeta Ciudadana</a>`;
    const otro = servidorMock({ carpeta: fuera });
    const malEnlace = await llamar(createAlicanteMcp(otro.fetchImpl), 'enlace_carpeta', {
      seccion: 'tributos',
    });
    expect(malEnlace.isError).toBe(true);
    expect(textoDe(malEnlace)).toBe(
      'La web del Ayuntamiento ha cambiado: la carpeta ciudadana ya no responde como antes.',
    );
  });

  it('traduce los fallos de la fuente a mensajes en español', async () => {
    const casos: [number, string][] = [
      [403, 'La Sede Electrónica bloqueó la consulta de los trámites.'],
      [
        429,
        'La Sede Electrónica pide esperar: el catálogo de trámites recibió demasiadas peticiones.',
      ],
      [503, 'La Sede Electrónica no responde bien ahora mismo.'],
      [
        404,
        'La web del Ayuntamiento ha cambiado: el catálogo y las fichas de trámites ya no responden como antes.',
      ],
    ];
    for (const [status, mensaje] of casos) {
      const fetchImpl = vi.fn<typeof fetch>(async () => new Response('x', { status }));
      const respuesta = await llamar(createAlicanteMcp(fetchImpl), 'buscar_tramites', {});
      expect(respuesta.isError).toBe(true);
      expect(textoDe(respuesta)).toBe(mensaje);
    }

    const sinRed = vi.fn<typeof fetch>(async () => {
      throw new Error('sin red');
    });
    const red = await llamar(createAlicanteMcp(sinRed), 'buscar_tramites', {});
    expect(red.isError).toBe(true);
    expect(textoDe(red)).toBe('No hay conexión con la Sede Electrónica ahora mismo.');

    const carpetaBloqueada = vi.fn<typeof fetch>(async () => new Response('x', { status: 403 }));
    const bloqueo = await llamar(createAlicanteMcp(carpetaBloqueada), 'enlace_carpeta', {
      seccion: 'tributos',
    });
    expect(bloqueo.isError).toBe(true);
    expect(textoDe(bloqueo)).toBe(
      'La Sede Electrónica bloqueó la consulta de la carpeta ciudadana.',
    );
  });

  it('sirve de la caché en memoria y refrescar la salta', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-12-10T09:00:00Z'));
      const { fetchImpl, llamadas } = servidorMock();
      const servidor = createAlicanteMcp(fetchImpl);
      const primera = await llamar(servidor, 'buscar_tramites', {});
      expect((JSON.parse(textoDe(primera)) as RespuestaTramites).meta).toMatchObject({
        desde_cache: false,
        edad_segundos: 0,
      });
      vi.setSystemTime(new Date('2026-12-10T09:00:30Z'));
      const segunda = await llamar(servidor, 'buscar_tramites', { texto: 'empadronamiento' });
      expect((JSON.parse(textoDe(segunda)) as RespuestaTramites).meta).toMatchObject({
        desde_cache: true,
        edad_segundos: 30,
      });
      expect(llamadas.filter((url) => url === CATALOGO_URL)).toHaveLength(1);
      const refrescada = await llamar(servidor, 'buscar_tramites', {
        texto: 'empadronamiento',
        refrescar: true,
      });
      expect((JSON.parse(textoDe(refrescada)) as RespuestaTramites).meta.desde_cache).toBe(false);
      expect(llamadas.filter((url) => url === CATALOGO_URL)).toHaveLength(2);

      const fichaUno = await llamar(servidor, 'ver_tramite', { id: '1793' });
      expect((JSON.parse(textoDe(fichaUno)) as RespuestaTramite).meta.desde_cache).toBe(false);
      const fichaDos = await llamar(servidor, 'ver_tramite', { id: '1793' });
      expect((JSON.parse(textoDe(fichaDos)) as RespuestaTramite).meta.desde_cache).toBe(true);
      expect(llamadas.filter((url) => url === FICHA_URL)).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('rechaza los argumentos que no conoce en las tres herramientas', async () => {
    const servidor = createAlicanteMcp(servidorMock().fetchImpl);
    const busqueda = await llamar(servidor, 'buscar_tramites', { zona: 'R' });
    expect(busqueda.isError).toBe(true);
    expect(textoDe(busqueda)).toContain('zona');
    const ficha = await llamar(servidor, 'ver_tramite', { id: '1793', idioma: 'es' });
    expect(ficha.isError).toBe(true);
    expect(textoDe(ficha)).toContain('idioma');
    const enlace = await llamar(servidor, 'enlace_carpeta', { seccion: 'padron', offline: true });
    expect(enlace.isError).toBe(true);
    expect(textoDe(enlace)).toContain('offline');
  });
  it('marca auth ninguna cuando la ficha no publica enlace online', async () => {
    const sinEnlace = `<!DOCTYPE html><html><head>
<link rel="canonical" href="https://www.alicante.es/es/tramites/sin-enlace" /></head><body>
<span property="dc:title" content="Trámite sin enlace"></span>
<div class="field field-name-field-tramite-descripcion"><div class="field-item">Haz algo.</div></div>
</body></html>`;
    const { fetchImpl } = servidorMock({ ficha: sinEnlace });
    const respuesta = await llamar(createAlicanteMcp(fetchImpl), 'ver_tramite', { id: '1793' });
    expect(respuesta.isError).toBeFalsy();
    const tramite = (JSON.parse(textoDe(respuesta)) as RespuestaTramite).tramites[0];
    expect(tramite?.enlace_online).toBeNull();
    expect(tramite?.auth).toBe('ninguna');
    expect(tramite?.handoff).toBeNull();
  });

  it('fecha la ficha con su propia consulta cuando el catálogo se refresca', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-12-10T09:00:00Z'));
      const { fetchImpl, llamadas } = servidorMock();
      const servidor = createAlicanteMcp(fetchImpl);
      await llamar(servidor, 'buscar_tramites', {});
      vi.setSystemTime(new Date('2026-12-10T10:00:00Z'));
      await llamar(servidor, 'ver_tramite', { id: '1793' });
      vi.setSystemTime(new Date('2026-12-11T09:01:00Z'));
      const respuesta = await llamar(servidor, 'ver_tramite', { id: '1793' });
      const meta = (JSON.parse(textoDe(respuesta)) as RespuestaTramite).meta;
      expect(meta.consultado).toBe('2026-12-10T10:00:00.000Z');
      expect(meta.desde_cache).toBe(true);
      expect(meta.edad_segundos).toBe(23 * 3600 + 60);
      expect(llamadas.filter((url) => url === FICHA_URL)).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
