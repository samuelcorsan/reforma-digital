// @vitest-environment node
// Deportes del Ayuntamiento de Alicante sin red: las capturas recortadas de testdata/ con el
// fetch mockeado, para sports_facilities y sports_calendar, sus filtros, la caché en memoria y
// los errores de la fuente.
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { createAlicanteMcp, type RespuestaCalendario, type RespuestaInstalaciones } from './index';

const fixture = (nombre: string) =>
  readFileSync(new URL(`../testdata/${nombre}`, import.meta.url), 'utf8');

const guia = fixture('deportes-guia.html');
const horarios = fixture('deportes-horarios.html');
const actividades = fixture('deportes-actividades.html');
const tramites = fixture('deportes-tramites.html');
const slugs = [
  'complejo-piscinas-monte-tossal-jose-antonio-chicoy',
  'piscina-municipal-luis-asensi-antigua-cochera-tranvias',
  'piscina-municipal-parque',
  'polideportivo-parque',
  'polideportivo-monte-tossal-antiguo-hipodromo',
  'campo-futbol-cabo',
  'campo-futbol-divina-pastora-sandra-panos',
  'centro-tecnificacion-alicante',
] as const;
const fichas = Object.fromEntries(
  slugs.map((slug) => [slug, fixture(`deportes-ficha-${slug}.html`)]),
) as Record<string, string>;

const GUIA_URL = 'https://www.alicante.es/es/equipamientos/deportes';
const FICHA_URL = 'https://www.alicante.es/es/equipamientos/';
const HORARIOS_URL =
  'https://www.alicante.es/es/noticias/horario-bano-libre-piscinas-municipales-4';
const ACTIVIDADES_URL =
  'https://www.alicante.es/es/contenidos/actividades-deportivas-municipales-cursos-y-actividades-fisicas';
const TRAMITES_URL = 'https://www.alicante.es/es/tramites/deportes';

const MENSAJE_CAMBIADO =
  'La web del Ayuntamiento ha cambiado: las páginas de deportes ya no responden como antes.';
const MENSAJE_SIN_CACHE = 'El modo sin red no tiene páginas de deportes en caché.';
const MENSAJE_LIMITE_NEGATIVO =
  'El argumento «limit» no admite números negativos: usa un número de resultados positivo, o cero para no limitar.';
const MENSAJE_FOR = 'El argumento «for» debe ser uno de: personas, menores, entidades.';
const MENSAJE_SEASON = 'El argumento «season» debe tener la forma AAAA-AAAA, como 2026-2027.';
const AVISO_OPEN_NOW =
  'La fuente no publica el estado de apertura en vivo de las instalaciones: open_now es null en todas y no se calcula. Lo que publica es el horario de cada ficha y, para las piscinas, la noticia de horarios con sus fechas de entrada en vigor (enlazada en cada instalación): https://www.alicante.es/es/noticias/horario-bano-libre-piscinas-municipales-4';
const AVISO_FILTROS_INSTALACIONES =
  'La fuente no ofrece filtrado en el origen: «kind» y «grep» se aplican sobre las fichas leídas de la guía.';
const AVISO_FUENTES_CALENDARIO = `Las ventanas de la temporada salen de la página de actividades deportivas municipales (${ACTIVIDADES_URL}) y los plazos de cada trámite del listado de la Concejalía (${TRAMITES_URL}). Cada entrada lleva su página.`;
const AVISO_FILTROS_CALENDARIO =
  'La fuente no ofrece filtrado en el origen: «season» y «for» se aplican sobre las entradas leídas.';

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

type Respuestas = {
  guia?: string;
  fichas?: Record<string, string>;
  horarios?: string;
  actividades?: string;
  tramites?: string;
  estado?: number;
  red?: boolean;
  redireccion?: string;
  antiBot?: boolean;
};

function servidorMock(respuestas: Respuestas = {}) {
  const llamadas: string[] = [];
  const fetchImpl = vi.fn<typeof fetch>(async (input) => {
    if (typeof input !== 'string') throw new Error('La fuente debe recibir una URL de texto.');
    llamadas.push(input);
    if (respuestas.red === true) throw new Error('sin red');
    if (respuestas.redireccion !== undefined) {
      return new Response('', { status: 302, headers: { location: respuestas.redireccion } });
    }
    if (respuestas.estado !== undefined) {
      return new Response('x', { status: respuestas.estado });
    }
    if (respuestas.antiBot === true) {
      return new Response('<html>Just a moment...</html>', {
        status: 200,
        headers: { server: 'cloudflare' },
      });
    }
    if (input === GUIA_URL) return new Response(respuestas.guia ?? guia, { status: 200 });
    if (input === HORARIOS_URL)
      return new Response(respuestas.horarios ?? horarios, { status: 200 });
    if (input === ACTIVIDADES_URL) {
      return new Response(respuestas.actividades ?? actividades, { status: 200 });
    }
    if (input === TRAMITES_URL)
      return new Response(respuestas.tramites ?? tramites, { status: 200 });
    if (input.startsWith(FICHA_URL)) {
      const slug = input.slice(FICHA_URL.length);
      const cuerpo = respuestas.fichas?.[slug] ?? fichas[slug];
      if (cuerpo === undefined) return new Response('no encontrado', { status: 404 });
      return new Response(cuerpo, { status: 200 });
    }
    return new Response('no encontrado', { status: 404 });
  });
  return { fetchImpl, llamadas };
}

function cuerpoInstalaciones(resultado: Resultado): RespuestaInstalaciones {
  expect(resultado.isError).toBeFalsy();
  expect(textoDe(resultado, 1)).toContain('Fuente: Ayuntamiento de Alicante, deportes');
  return JSON.parse(textoDe(resultado)) as RespuestaInstalaciones;
}

function cuerpoCalendario(resultado: Resultado): RespuestaCalendario {
  expect(resultado.isError).toBeFalsy();
  expect(textoDe(resultado, 1)).toContain('Fuente: Ayuntamiento de Alicante, deportes');
  return JSON.parse(textoDe(resultado)) as RespuestaCalendario;
}

describe('Deportes del Ayuntamiento de Alicante', () => {
  it('sports_facilities devuelve las instalaciones con sus campos y la reserva publicada', async () => {
    const { fetchImpl, llamadas } = servidorMock();
    const respuesta = await llamar(createAlicanteMcp(fetchImpl), 'sports_facilities', {});
    const parsed = cuerpoInstalaciones(respuesta);
    const porId = new Map(parsed.instalaciones.map((instalacion) => [instalacion.id, instalacion]));

    expect(parsed.schema_version).toBe(1);
    expect(parsed.consulta).toEqual({ kind: null, open_now: false, grep: null, limit: 0 });
    expect(parsed.instalaciones).toHaveLength(8);
    expect(parsed.meta).toMatchObject({ desde_cache: false, total: 8 });
    expect(parsed.meta.aviso).toBeUndefined();
    expect(parsed.atribucion).toMatchObject({
      fuente: 'Ayuntamiento de Alicante',
      url: GUIA_URL,
    });
    expect(llamadas).toHaveLength(10);
    expect(llamadas[0]).toBe(GUIA_URL);

    expect(porId.get('complejo-piscinas-monte-tossal-jose-antonio-chicoy')).toEqual({
      id: 'complejo-piscinas-monte-tossal-jose-antonio-chicoy',
      url: `${FICHA_URL}complejo-piscinas-monte-tossal-jose-antonio-chicoy`,
      nombre: 'Complejo de Piscinas Monte Tossal "José Antonio Chicoy"',
      tipo: 'Piscinas',
      ruta_tipo: 'Instalaciones deportivas › Piscinas',
      tipo_via: 'Calle',
      calle: 'Foguerer Romeu Zarandieta',
      numero: '2',
      codigo_postal: '03005',
      direccion: 'Calle Foguerer Romeu Zarandieta 2, 03005',
      url_guia: 'https://guiaurbana.alicante.es?lat=38.3555228183233&lon=-0.493429899215698&z=8',
      latitud: 38.3555228183233,
      longitud: -0.493429899215698,
      horario: [
        'El horario de baño libre se indica en el siguiente enlace: Horario Baño Libre Piscinas Municipales de Alicante',
      ],
      url_horario: HORARIOS_URL,
      horas: expect.any(Array),
      reservable_en_linea: null,
      texto_reserva: null,
      abierto_ahora: null,
    });

    expect(porId.get('campo-futbol-cabo')).toMatchObject({
      tipo: 'Campos de fútbol',
      direccion: 'Calle Palangre 11, 03540',
      horario: ['A consultar en la instalación o en las oficinas de la Concejalía.'],
      url_horario: null,
      horas: [],
      reservable_en_linea: false,
      texto_reserva:
        'Lugar y forma de reserva: En las Oficinas de la Concejalía de Deportes de Alicante.',
      abierto_ahora: null,
    });
    expect(porId.get('campo-futbol-divina-pastora-sandra-panos')).toMatchObject({
      calle: 'Fortuny, s/n',
      numero: null,
      direccion: 'Calle Fortuny, s/n, 03009',
    });
    expect(porId.get('centro-tecnificacion-alicante')).toMatchObject({
      tipo: 'Pabellones deportivos',
      ruta_tipo: 'Instalaciones deportivas › Pabellones deportivos',
      horario: [],
      url_horario: null,
      horas: [],
      reservable_en_linea: null,
      texto_reserva: null,
    });
  });

  it('sports_facilities asigna la noticia de horarios a su piscina y no al polideportivo', async () => {
    const parsed = cuerpoInstalaciones(
      await llamar(createAlicanteMcp(servidorMock().fetchImpl), 'sports_facilities', {}),
    );
    const porId = new Map(parsed.instalaciones.map((instalacion) => [instalacion.id, instalacion]));

    const monte = porId.get('complejo-piscinas-monte-tossal-jose-antonio-chicoy');
    expect(monte?.horas).toHaveLength(3);
    expect(monte?.horas[0]).toEqual({
      instalacion: 'PISCINA MUNICIPAL MONTE TOSSAL "JOSÉ ANTONIO CHICOY"',
      espacio: 'PISCINA INTERIOR',
      dias: 'Lunes a viernes',
      franjas: ['8:00-21:30'],
      estado: null,
      literal: 'Lunes a viernes de 8:00h a 21:30h',
      entrada_en_vigor: null,
    });
    expect(monte?.horas[2]).toMatchObject({
      espacio: 'PISCINA EXTERIOR',
      dias: null,
      franjas: [],
      estado: 'cerrada',
      literal: 'CERRADA al baño libre.',
      entrada_en_vigor: null,
    });

    const luis = porId.get('piscina-municipal-luis-asensi-antigua-cochera-tranvias');
    expect(luis?.horas).toHaveLength(2);
    expect(luis?.horas[0]).toMatchObject({
      instalacion: 'PISCINA MUNICIPAL FLORIDA-BABEL "LUIS ASENSI"',
      entrada_en_vigor: '2026-09-07',
    });

    const via = porId.get('piscina-municipal-parque');
    expect(via?.horas).toHaveLength(2);
    expect(via?.horas[0]).toMatchObject({
      dias: 'Lunes a viernes',
      franjas: ['8:00-11:00', '11:30-14:30'],
      estado: null,
      entrada_en_vigor: '2026-09-28',
    });
    expect(via?.horas[1]).toMatchObject({
      dias: 'Sábados y domingos',
      franjas: [],
      estado: 'cerrada',
      entrada_en_vigor: '2026-09-28',
    });

    expect(porId.get('polideportivo-parque')?.horas).toEqual([]);
    expect(porId.get('polideportivo-monte-tossal-antiguo-hipodromo')?.horas).toEqual([]);
  });

  it('sports_facilities filtra por kind, grep, limit y open_now sin inventar el estado', async () => {
    const servidor = () => createAlicanteMcp(servidorMock().fetchImpl);

    const piscinas = cuerpoInstalaciones(
      await llamar(servidor(), 'sports_facilities', { kind: 'PISCINAS' }),
    );
    expect(piscinas.instalaciones).toHaveLength(3);
    expect(piscinas.instalaciones.every((instalacion) => instalacion.tipo === 'Piscinas')).toBe(
      true,
    );
    expect(piscinas.meta.total).toBe(3);
    expect(piscinas.meta.aviso).toBe(AVISO_FILTROS_INSTALACIONES);
    expect(piscinas.consulta).toMatchObject({ kind: 'PISCINAS', limit: 0 });

    const direccion = cuerpoInstalaciones(
      await llamar(servidor(), 'sports_facilities', { grep: 'Foguerer Romeu' }),
    );
    expect(direccion.instalaciones.map((instalacion) => instalacion.id)).toEqual([
      'complejo-piscinas-monte-tossal-jose-antonio-chicoy',
    ]);

    const regex = cuerpoInstalaciones(
      await llamar(servidor(), 'sports_facilities', { grep: 'Pisc.*Parque' }),
    );
    expect(regex.instalaciones).toEqual([]);
    expect(regex.meta.total).toBe(0);

    const limitada = cuerpoInstalaciones(
      await llamar(servidor(), 'sports_facilities', { limit: 2 }),
    );
    expect(limitada.instalaciones).toHaveLength(2);
    expect(limitada.meta.total).toBe(8);

    const abierto = cuerpoInstalaciones(
      await llamar(servidor(), 'sports_facilities', { open_now: true, kind: 'piscinas' }),
    );
    expect(abierto.instalaciones.map((instalacion) => instalacion.abierto_ahora)).toEqual([
      null,
      null,
      null,
    ]);
    expect(abierto.meta.aviso).toBe(`${AVISO_OPEN_NOW} ${AVISO_FILTROS_INSTALACIONES}`);

    const mock = servidorMock();
    const negativo = await llamar(createAlicanteMcp(mock.fetchImpl), 'sports_facilities', {
      limit: -1,
    });
    expect(negativo.isError).toBe(true);
    expect(textoDe(negativo)).toBe(MENSAJE_LIMITE_NEGATIVO);
    expect(mock.llamadas).toEqual([]);
  });

  it('sports_facilities reutiliza la caché en memoria y refresh y offline la respetan', async () => {
    const mock = servidorMock();
    const servidor = createAlicanteMcp(mock.fetchImpl);

    const primera = cuerpoInstalaciones(await llamar(servidor, 'sports_facilities', {}));
    expect(primera.meta.desde_cache).toBe(false);
    expect(mock.llamadas).toHaveLength(10);

    const segunda = cuerpoInstalaciones(await llamar(servidor, 'sports_facilities', {}));
    expect(segunda.meta.desde_cache).toBe(true);
    expect(segunda.instalaciones).toEqual(primera.instalaciones);
    expect(mock.llamadas).toHaveLength(10);

    const refrescada = cuerpoInstalaciones(
      await llamar(servidor, 'sports_facilities', { refresh: true }),
    );
    expect(refrescada.meta.desde_cache).toBe(false);
    expect(mock.llamadas).toHaveLength(20);

    const offline = cuerpoInstalaciones(
      await llamar(servidor, 'sports_facilities', { offline: true }),
    );
    expect(offline.meta.desde_cache).toBe(true);
    expect(offline.instalaciones).toEqual(primera.instalaciones);
    expect(mock.llamadas).toHaveLength(20);

    const vacio = servidorMock();
    const sinCache = await llamar(createAlicanteMcp(vacio.fetchImpl), 'sports_facilities', {
      offline: true,
    });
    expect(sinCache.isError).toBe(true);
    expect(textoDe(sinCache)).toBe(MENSAJE_SIN_CACHE);
    expect(vacio.llamadas).toEqual([]);
  });

  it('sports_facilities clasifica los errores y una forma distinta es la web cambiada', async () => {
    const casos: [Respuestas, string][] = [
      [{ estado: 403 }, 'El portal bloqueó la consulta de las páginas de deportes.'],
      [
        { estado: 429 },
        'El portal pide esperar: las páginas de deportes recibieron demasiadas peticiones.',
      ],
      [{ estado: 500 }, 'El portal no responde bien ahora mismo.'],
      [{ estado: 404 }, MENSAJE_CAMBIADO],
      [{ red: true }, 'No hay conexión con el portal del Ayuntamiento ahora mismo.'],
      [
        { redireccion: 'https://evil.example/deportes' },
        'La página de deportes lleva a un servidor ajeno al portal: la consulta se ha detenido antes de salir.',
      ],
      [{ antiBot: true }, 'El portal bloqueó la consulta de las páginas de deportes.'],
      [{ guia: '<html>sin listado</html>' }, MENSAJE_CAMBIADO],
      [
        { fichas: { 'campo-futbol-cabo': '<html><body>otra ficha</body></html>' } },
        MENSAJE_CAMBIADO,
      ],
      [{ horarios: '<html><body>sin noticia</body></html>' }, MENSAJE_CAMBIADO],
    ];
    for (const [respuestas, mensaje] of casos) {
      const resultado = await llamar(
        createAlicanteMcp(servidorMock(respuestas).fetchImpl),
        'sports_facilities',
        {},
      );
      expect(resultado.isError).toBe(true);
      expect(textoDe(resultado)).toBe(mensaje);
      expect(resultado.content).toHaveLength(1);
    }
  });

  it('sports_calendar ordena ventanas y plazos de trámites y filtra por temporada', async () => {
    const { fetchImpl, llamadas } = servidorMock();
    const parsed = cuerpoCalendario(
      await llamar(createAlicanteMcp(fetchImpl), 'sports_calendar', { season: '2026-2027' }),
    );

    expect(parsed.schema_version).toBe(1);
    expect(parsed.consulta).toEqual({ season: '2026-2027', for: null });
    expect(parsed.meta).toMatchObject({ desde_cache: false, total: 9 });
    expect(parsed.meta.aviso).toBe(`${AVISO_FUENTES_CALENDARIO} ${AVISO_FILTROS_CALENDARIO}`);
    expect(parsed.atribucion).toMatchObject({
      fuente: 'Ayuntamiento de Alicante',
      url: ACTIVIDADES_URL,
    });
    expect(llamadas).toEqual([ACTIVIDADES_URL, TRAMITES_URL]);
    expect(parsed.entradas).toHaveLength(9);

    expect(parsed.entradas.map((entrada) => [entrada.desde, entrada.titulo])).toEqual([
      ['2026-02-18', 'Solicitud de reservas para campus deportivos en Instalaciones Municipales'],
      ['2026-05-25', 'Matriculación online (verano 2026)'],
      ['2026-08-17', 'Preinscripción online'],
      [
        '2026-09-14',
        'Inscripción de equipos o colectivos de deportistas para los campeonatos del Deporte Escolar Municipal de Alicante',
      ],
      ['2026-09-21', 'Pago'],
      ['2026-09-21', 'Sorteo'],
      ['2026-09-29', 'Vacantes online: adulto'],
      ['2026-10-01', 'Vacantes online: menores'],
      ['2026-12-02', 'Subvenciones Deporte Federado 2026 - Requerimiento justificación'],
    ]);

    const preinscripcion = parsed.entradas.find((entrada) => entrada.tipo === 'preinscripcion');
    expect(preinscripcion).toEqual({
      id: 'ventana-preinscripcion-preinscripcion-online',
      tipo: 'preinscripcion',
      titulo: 'Preinscripción online',
      para: [],
      temporada: '2026-2027',
      desde: '2026-08-17',
      hasta: '2026-09-17',
      texto: 'Preinscripción online : del lunes 17 de agosto al jueves 17 de septiembre 2026',
      url: ACTIVIDADES_URL,
    });
    const verano = parsed.entradas.find((entrada) => entrada.tipo === 'matriculacion');
    expect(verano).toMatchObject({
      temporada: '2026',
      desde: '2026-05-25',
      hasta: null,
      para: [],
    });
    const escolar = parsed.entradas.find((entrada) => entrada.id.includes('deporte-escolar'));
    expect(escolar).toEqual({
      id: 'tramite-inscripcion-de-equipos-o-colectivos-de-deportistas-para-los-campeonatos-del-deporte-escolar-municipal-de-alicante',
      tipo: 'tramite',
      titulo:
        'Inscripción de equipos o colectivos de deportistas para los campeonatos del Deporte Escolar Municipal de Alicante',
      para: ['entidades', 'menores'],
      temporada: null,
      desde: '2026-09-14',
      hasta: '2026-12-19',
      texto: 'De 14 Sep 2026 hasta 19 Dic 2026',
      url: 'https://www.alicante.es/es/tramites/inscripcion-equipos-o-colectivos-deportistas-campeonatos-del-deporte-escolar-municipal',
    });
  });

  it('sports_calendar aplica for y season y valida sus argumentos antes de pedir la fuente', async () => {
    const servidor = () => createAlicanteMcp(servidorMock().fetchImpl);

    const menores = cuerpoCalendario(
      await llamar(servidor(), 'sports_calendar', { for: 'menores' }),
    );
    expect(menores.consulta).toEqual({ season: null, for: 'menores' });
    expect(menores.meta.aviso).toBe(AVISO_FUENTES_CALENDARIO + ' ' + AVISO_FILTROS_CALENDARIO);
    expect(menores.entradas.some((entrada) => entrada.titulo === 'Vacantes online: menores')).toBe(
      true,
    );
    expect(menores.entradas.some((entrada) => entrada.titulo === 'Vacantes online: adulto')).toBe(
      false,
    );
    expect(
      menores.entradas.some((entrada) => entrada.titulo.startsWith('Inscripción de equipos')),
    ).toBe(true);
    for (const entrada of menores.entradas) {
      if (entrada.para.length === 0) continue;
      expect(entrada.para).toContain('menores');
    }
    expect(menores.entradas.some((entrada) => entrada.titulo === 'Preinscripción online')).toBe(
      true,
    );

    const entidades = cuerpoCalendario(
      await llamar(servidor(), 'sports_calendar', { for: 'entidades' }),
    );
    expect(
      entidades.entradas.some((entrada) =>
        entrada.titulo.startsWith('Solicitud de reservas de temporada 2025-2026'),
      ),
    ).toBe(true);
    expect(
      entidades.entradas.some((entrada) => entrada.titulo === 'Vacantes online: menores'),
    ).toBe(false);
    expect(entidades.entradas.some((entrada) => entrada.titulo === 'Preinscripción online')).toBe(
      true,
    );

    const anteriores = cuerpoCalendario(
      await llamar(servidor(), 'sports_calendar', { season: '2025-2026' }),
    );
    expect(
      anteriores.entradas.some((entrada) =>
        entrada.titulo.startsWith('Solicitud de reservas de temporada 2025-2026'),
      ),
    ).toBe(true);
    expect(anteriores.entradas.some((entrada) => entrada.titulo === 'Preinscripción online')).toBe(
      true,
    );

    const mock = servidorMock();
    const malFor = await llamar(createAlicanteMcp(mock.fetchImpl), 'sports_calendar', {
      for: 'mayores',
    });
    expect(malFor.isError).toBe(true);
    expect(textoDe(malFor)).toBe(MENSAJE_FOR);
    const malSeason = await llamar(createAlicanteMcp(mock.fetchImpl), 'sports_calendar', {
      season: '2027',
    });
    expect(malSeason.isError).toBe(true);
    expect(textoDe(malSeason)).toBe(MENSAJE_SEASON);
    expect(mock.llamadas).toEqual([]);
  });

  it('sports_calendar cachea las dos páginas, respeta offline y falla si cambian de forma', async () => {
    const mock = servidorMock();
    const servidor = createAlicanteMcp(mock.fetchImpl);
    const primera = cuerpoCalendario(await llamar(servidor, 'sports_calendar', {}));
    expect(primera.meta.desde_cache).toBe(false);
    expect(mock.llamadas).toEqual([ACTIVIDADES_URL, TRAMITES_URL]);

    const segunda = cuerpoCalendario(await llamar(servidor, 'sports_calendar', {}));
    expect(segunda.meta.desde_cache).toBe(true);
    expect(segunda.entradas).toEqual(primera.entradas);
    expect(mock.llamadas).toHaveLength(2);

    const offline = cuerpoCalendario(await llamar(servidor, 'sports_calendar', { offline: true }));
    expect(offline.meta.desde_cache).toBe(true);
    expect(offline.entradas).toEqual(primera.entradas);
    expect(mock.llamadas).toHaveLength(2);

    const vacio = servidorMock();
    const sinCache = await llamar(createAlicanteMcp(vacio.fetchImpl), 'sports_calendar', {
      offline: true,
    });
    expect(sinCache.isError).toBe(true);
    expect(textoDe(sinCache)).toBe(MENSAJE_SIN_CACHE);
    expect(vacio.llamadas).toEqual([]);

    for (const respuestas of [
      { actividades: '<html><body>sin temporada</body></html>' },
      { tramites: '<html><body>sin filas</body></html>' },
      { estado: 403 },
      { red: true },
    ] as Respuestas[]) {
      const resultado = await llamar(
        createAlicanteMcp(servidorMock(respuestas).fetchImpl),
        'sports_calendar',
        {},
      );
      expect(resultado.isError).toBe(true);
    }
    for (const respuestas of [
      { actividades: '<html><body>sin temporada</body></html>' },
      { tramites: '<html>sin filas</html>' },
    ] as Respuestas[]) {
      const cambiar = await llamar(
        createAlicanteMcp(servidorMock(respuestas).fetchImpl),
        'sports_calendar',
        {},
      );
      expect(textoDe(cambiar)).toBe(MENSAJE_CAMBIADO);
    }
  });

  it('sports_facilities rechaza una página cortada o una ficha sin campos como la web ha cambiado', async () => {
    const media = guia.slice(0, Math.floor(guia.length / 2));
    const cortada = await llamar(
      createAlicanteMcp(servidorMock({ guia: media }).fetchImpl),
      'sports_facilities',
      {},
    );
    expect(textoDe(cortada)).toBe(MENSAJE_CAMBIADO);

    const sinCampos =
      '<html><body><div class="node-type-equipamientos"><h1 id="page-title">Polideportivo</h1></div></body></html>';
    const primera = slugs[0];
    const ficha = await llamar(
      createAlicanteMcp(servidorMock({ fichas: { ...fichas, [primera]: sinCampos } }).fetchImpl),
      'sports_facilities',
      {},
    );
    expect(textoDe(ficha)).toBe(MENSAJE_CAMBIADO);
  });
});
