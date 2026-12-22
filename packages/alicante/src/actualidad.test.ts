// @vitest-environment node
// Noticias y agenda del Ayuntamiento de Alicante sin red: las capturas recortadas de
// testdata/ con el fetch mockeado, para news y events, sus filtros, la caché en memoria, el
// aviso de profundidad del listado y los errores de la fuente.
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { createAlicanteMcp, type RespuestaEventos, type RespuestaNoticias } from './index';

const fixture = (nombre: string) =>
  readFileSync(new URL(`../testdata/${nombre}`, import.meta.url), 'utf8');

const noticias = fixture('noticias.html');
const agenda = fixture('agenda.html');

const NOTICIAS_URL = 'https://www.alicante.es/es/noticias';
const AGENDA_URL = 'https://www.alicante.es/es/agenda';
const MENSAJE_CAMBIADO =
  'La web del Ayuntamiento ha cambiado: las noticias y la agenda del portal ya no responden como antes.';
const AVISO_PAGINAS =
  'Se leyeron 1 de 118 páginas de la lista de noticias: el resto sigue en el portal (sube «limit» para leer más).';
const AVISO_SIN_MAS = 'La lista de noticias no anuncia más páginas que las leídas.';
const AVISO_TRUNCADO =
  'Se leyeron 1 de 118 páginas de la lista de noticias: una página posterior no se pudo leer. Vuelve a intentarlo más tarde.';
const SEGUNDA_PAGINA =
  '<div class="views-row views-row-1 views-row-odd views-row-first"><div class="views-row-inner"><h2><a href="/es/noticias/segunda-pagina">Segunda página</a></h2></div></div>';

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
  noticias?: string;
  pagina?: string;
  agenda?: string;
  estado?: number;
  estadoPagina?: number;
};

function servidorMock(respuestas: Respuestas = {}) {
  const llamadas: string[] = [];
  const fetchImpl = vi.fn<typeof fetch>(async (input) => {
    if (typeof input !== 'string') throw new Error('La fuente debe recibir una URL de texto.');
    llamadas.push(input);
    if (input === NOTICIAS_URL) {
      if (respuestas.estado !== undefined) {
        return new Response('x', { status: respuestas.estado });
      }
      return new Response(respuestas.noticias ?? noticias, { status: 200 });
    }
    if (input.startsWith(`${NOTICIAS_URL}?page=`)) {
      if (respuestas.estadoPagina !== undefined) {
        return new Response('x', { status: respuestas.estadoPagina });
      }
      return new Response(respuestas.pagina ?? SEGUNDA_PAGINA, { status: 200 });
    }
    if (input === AGENDA_URL) {
      if (respuestas.estado !== undefined) {
        return new Response('x', { status: respuestas.estado });
      }
      return new Response(respuestas.agenda ?? agenda, { status: 200 });
    }
    return new Response('no encontrado', { status: 404 });
  });
  return { fetchImpl, llamadas };
}

function cuerpoNoticias(resultado: Resultado): RespuestaNoticias {
  expect(resultado.isError).toBeFalsy();
  expect(textoDe(resultado, 1)).toContain('Fuente: Ayuntamiento de Alicante, noticias');
  return JSON.parse(textoDe(resultado)) as RespuestaNoticias;
}

function cuerpoEventos(resultado: Resultado): RespuestaEventos {
  expect(resultado.isError).toBeFalsy();
  expect(textoDe(resultado, 1)).toContain('Fuente: Ayuntamiento de Alicante, agenda');
  return JSON.parse(textoDe(resultado)) as RespuestaEventos;
}

// Recorta del fixture el campo de fecha de una fila de la agenda, para probar
// un evento sin fecha sobre la forma capturada.
function sinFecha(html: string, slug: string): string {
  const fila = html.indexOf(`about="/es/agenda/${slug}"`);
  const marca = html.indexOf('field-name-field-agenda-fecha', fila);
  const inicio = html.lastIndexOf('<div class="field field-name-field-agenda-fecha', marca);
  const cierre = '</div></div></div></div>';
  const fin = html.indexOf(cierre, inicio);
  if (fila < 0 || inicio < 0 || fin < 0) throw new Error(`No se pudo quitar la fecha de ${slug}.`);
  return html.slice(0, inicio) + html.slice(fin + cierre.length);
}

// Recorta del fixture un campo de la fila (descripción u horas), que la agenda
// publica como un div con dos envoltorios.
function sinCampo(html: string, slug: string, clase: string): string {
  const fila = html.indexOf(`about="/es/agenda/${slug}"`);
  const inicio = html.indexOf(`<div class="field ${clase}`, fila);
  const cierre = '</div></div></div>';
  const fin = html.indexOf(cierre, inicio);
  if (fila < 0 || inicio < 0 || fin < 0) throw new Error(`No se pudo quitar ${clase} de ${slug}.`);
  return html.slice(0, inicio) + html.slice(fin + cierre.length);
}

describe('Noticias y agenda de Alicante', () => {
  it('news devuelve las noticias con entradilla, fecha y url, y deja ausente lo que la fuente no publica', async () => {
    const { fetchImpl, llamadas } = servidorMock();
    const parsed = cuerpoNoticias(await llamar(createAlicanteMcp(fetchImpl), 'news', {}));

    expect(parsed.schema_version).toBe(1);
    expect(parsed.consulta).toEqual({ since: null, until: null, grep: null, limit: 0 });
    expect(parsed.noticias).toHaveLength(7);
    expect(parsed.noticias[0]).toEqual({
      id: 'alicante-abre-nuevo-parque-torreta-29-elementos-juego-y-areas-deportivas',
      titulo:
        'Alicante abre el nuevo Parque de La Torreta con 29 elementos de juego y áreas deportivas',
      entradilla:
        'El Ayuntamiento ha invertido cinco millones de euros en la zona verde y espacio lúdico intergeneracional, que cuenta con grandes toboganes,tirolina, rocódromo, petanca y calistenia',
      publicada_en: '2026-12-10T00:00:00+01:00',
      url: 'https://www.alicante.es/es/noticias/alicante-abre-nuevo-parque-torreta-29-elementos-juego-y-areas-deportivas',
    });
    expect(parsed.noticias[1]).toMatchObject({
      titulo:
        'Paul Klee, Picasso y Juan Gris dialogan en el MACA en la exposición "Contexto Vanguardia"',
    });
    expect(parsed.noticias[3]).toMatchObject({
      titulo:
        "'Cigarreras.Grandes Exposiciones’ abre sus puertas de la mano de la colección Casa de Alba",
    });
    expect(parsed.noticias[3]?.entradilla).toContain(
      '"Arte y poder en la colección de la Casa de Alba”',
    );
    expect(parsed.noticias[6]).toEqual({
      id: 'arte-y-poder-coleccion-casa-alba-trae-obras-mengs-durero-y-ribera',
      titulo:
        '"Arte y poder en la colección de la Casa de Alba" trae las obras de Mengs, Durero y Ribera',
      entradilla:
        '"la imponente imagen del Gran Duque nos invita a sumergirnos en este recorrido fascinante que estamos deseando que conozcan alicantinos y visitantes”',
      publicada_en: null,
      url: 'https://www.alicante.es/es/noticias/arte-y-poder-coleccion-casa-alba-trae-obras-mengs-durero-y-ribera',
    });
    expect(parsed.meta).toMatchObject({
      desde_cache: false,
      total: 7,
      aviso: AVISO_PAGINAS,
    });
    expect(parsed.atribucion).toMatchObject({
      fuente: 'Ayuntamiento de Alicante',
      url: NOTICIAS_URL,
    });
    expect(llamadas).toEqual([NOTICIAS_URL]);

    const sinEntradilla = noticias.replace(/<p class="field-content">[\s\S]*?<\/p>/, '');
    const ausente = cuerpoNoticias(
      await llamar(
        createAlicanteMcp(servidorMock({ noticias: sinEntradilla }).fetchImpl),
        'news',
        {},
      ),
    );
    expect(ausente.noticias[0]?.entradilla).toBeNull();
  });

  it('news filtra por ventana de fechas, grep sin expresiones regulares y límite', async () => {
    const ventana = cuerpoNoticias(
      await llamar(createAlicanteMcp(servidorMock().fetchImpl), 'news', {
        since: '2026-12-04',
        until: '2026-12-10',
      }),
    );
    expect(ventana.noticias.map((noticia) => noticia.publicada_en)).toEqual([
      '2026-12-10T00:00:00+01:00',
      '2026-12-10T00:00:00+01:00',
      '2026-12-04T00:00:00+01:00',
    ]);
    expect(ventana.meta.total).toBe(3);
    expect(ventana.consulta).toEqual({
      since: '2026-12-04',
      until: '2026-12-10',
      grep: null,
      limit: 0,
    });

    const desde = cuerpoNoticias(
      await llamar(createAlicanteMcp(servidorMock().fetchImpl), 'news', {
        since: '2026-12-04',
      }),
    );
    expect(desde.noticias).toHaveLength(3);
    expect(desde.noticias.every((noticia) => noticia.publicada_en !== null)).toBe(true);

    const vacio = cuerpoNoticias(
      await llamar(createAlicanteMcp(servidorMock().fetchImpl), 'news', { since: '' }),
    );
    expect(vacio.consulta.since).toBeNull();
    expect(vacio.noticias).toHaveLength(7);

    const titulo = cuerpoNoticias(
      await llamar(createAlicanteMcp(servidorMock().fetchImpl), 'news', { grep: 'TORRETA' }),
    );
    expect(titulo.noticias.map((noticia) => noticia.id)).toEqual([
      'alicante-abre-nuevo-parque-torreta-29-elementos-juego-y-areas-deportivas',
    ]);

    const entradilla = cuerpoNoticias(
      await llamar(createAlicanteMcp(servidorMock().fetchImpl), 'news', { grep: 'LÚDICO' }),
    );
    expect(entradilla.noticias).toHaveLength(1);

    const sinRegex = cuerpoNoticias(
      await llamar(createAlicanteMcp(servidorMock().fetchImpl), 'news', { grep: 'imp.*s' }),
    );
    expect(sinRegex.noticias).toEqual([]);
    expect(sinRegex.meta.total).toBe(0);

    const limitado = cuerpoNoticias(
      await llamar(createAlicanteMcp(servidorMock().fetchImpl), 'news', { limit: 2 }),
    );
    expect(limitado.noticias).toHaveLength(2);
    expect(limitado.meta.total).toBe(7);
  });

  it('news camina una página por petición hasta las que pide el límite y nunca pasa del máximo', async () => {
    const dosPaginas = servidorMock();
    const caminado = cuerpoNoticias(
      await llamar(createAlicanteMcp(dosPaginas.fetchImpl), 'news', { limit: 40 }),
    );
    expect(dosPaginas.llamadas).toEqual([NOTICIAS_URL, `${NOTICIAS_URL}?page=1`]);
    expect(caminado.noticias).toHaveLength(8);
    expect(caminado.noticias[7]).toMatchObject({
      id: 'segunda-pagina',
      titulo: 'Segunda página',
      entradilla: null,
      publicada_en: null,
      url: 'https://www.alicante.es/es/noticias/segunda-pagina',
    });
    expect(caminado.meta).toMatchObject({
      total: 8,
      aviso:
        'Se leyeron 2 de 118 páginas de la lista de noticias: el resto sigue en el portal (sube «limit» para leer más).',
    });

    const tope = servidorMock({ pagina: noticias });
    const muchas = cuerpoNoticias(
      await llamar(createAlicanteMcp(tope.fetchImpl), 'news', { limit: 5000 }),
    );
    expect(tope.llamadas).toHaveLength(10);
    expect(tope.llamadas[0]).toBe(NOTICIAS_URL);
    expect(tope.llamadas[9]).toBe(`${NOTICIAS_URL}?page=9`);
    expect(muchas.meta.aviso).toContain('Se leyeron 10 de 118 páginas');

    const sinPaginador = cuerpoNoticias(
      await llamar(
        createAlicanteMcp(servidorMock({ noticias: SEGUNDA_PAGINA }).fetchImpl),
        'news',
        {},
      ),
    );
    expect(sinPaginador.meta.aviso).toBe(AVISO_SIN_MAS);
  });

  it('news reporta una página posterior ilegible como recorte y no como error', async () => {
    const { fetchImpl } = servidorMock({ estadoPagina: 500 });
    const truncado = cuerpoNoticias(
      await llamar(createAlicanteMcp(fetchImpl), 'news', { limit: 40 }),
    );
    expect(truncado.noticias).toHaveLength(7);
    expect(truncado.meta.total).toBe(7);
    expect(truncado.meta.aviso).toBe(AVISO_TRUNCADO);
    expect(truncado.meta.aviso).not.toContain('sube');
  });

  it('news rechaza fechas, límites inválidos y argumentos no declarados antes de tocar la red', async () => {
    const mock = servidorMock();
    const servidor = createAlicanteMcp(mock.fetchImpl);

    const fecha = await llamar(servidor, 'news', { since: '10/12/2026' });
    expect(fecha.isError).toBe(true);
    expect(textoDe(fecha)).toBe(
      'El argumento «since» "10/12/2026" no es una fecha: usa el formato AAAA-MM-DD.',
    );

    const hasta = await llamar(servidor, 'news', { until: '2026-13-01' });
    expect(hasta.isError).toBe(true);
    expect(textoDe(hasta)).toContain('until');

    const limit = await llamar(servidor, 'news', { limit: -1 });
    expect(limit.isError).toBe(true);
    expect(textoDe(limit)).toBe(
      'El argumento «limit» no admite números negativos: usa un número de resultados positivo, o cero para no limitar.',
    );

    const desconocido = await llamar(servidor, 'news', { texto: 'parque' });
    expect(desconocido.isError).toBe(true);
    expect(textoDe(desconocido)).toContain('texto');

    const tipo = await llamar(servidor, 'news', { limit: '2' });
    expect(tipo.isError).toBe(true);

    const flotante = await llamar(servidor, 'news', { limit: 1.5 });
    expect(flotante.isError).toBe(true);

    expect(mock.llamadas).toEqual([]);
  });

  it('news avisa de que la web cambió ante una forma inesperada', async () => {
    const sinFilas = await llamar(
      createAlicanteMcp(
        servidorMock({ noticias: '<html><body>otra cosa</body></html>' }).fetchImpl,
      ),
      'news',
      {},
    );
    expect(sinFilas.isError).toBe(true);
    expect(textoDe(sinFilas)).toBe(MENSAJE_CAMBIADO);

    const sinTitulo = noticias.replace(/<h2>[\s\S]*?<\/h2>/, '<h2>sin enlace</h2>');
    const roto = await llamar(
      createAlicanteMcp(servidorMock({ noticias: sinTitulo }).fetchImpl),
      'news',
      {},
    );
    expect(roto.isError).toBe(true);
    expect(textoDe(roto)).toBe(MENSAJE_CAMBIADO);

    const mesRaro = noticias.replace('10 Dic 2026', '10 Foo 2026');
    const fecha = await llamar(
      createAlicanteMcp(servidorMock({ noticias: mesRaro }).fetchImpl),
      'news',
      {},
    );
    expect(fecha.isError).toBe(true);
    expect(textoDe(fecha)).toBe(MENSAJE_CAMBIADO);
  });

  it('news clasifica los errores de estado, red, destino y anti-bot como la normativa', async () => {
    const casos: [number, string][] = [
      [403, 'El portal del Ayuntamiento bloqueó la consulta de noticias.'],
      [
        429,
        'El portal del Ayuntamiento pide esperar: las noticias recibieron demasiadas peticiones.',
      ],
      [503, 'El portal del Ayuntamiento no responde bien ahora mismo.'],
      [404, MENSAJE_CAMBIADO],
    ];
    for (const [estado, mensaje] of casos) {
      const respuesta = await llamar(
        createAlicanteMcp(servidorMock({ estado }).fetchImpl),
        'news',
        {},
      );
      expect(respuesta.isError).toBe(true);
      expect(textoDe(respuesta)).toBe(mensaje);
    }

    const sinRed = vi.fn<typeof fetch>(async () => {
      throw new Error('sin red');
    });
    const red = await llamar(createAlicanteMcp(sinRed), 'news', {});
    expect(red.isError).toBe(true);
    expect(textoDe(red)).toBe('No hay conexión con el portal del Ayuntamiento ahora mismo.');

    const ajeno = vi.fn<typeof fetch>(
      async () =>
        new Response('', { status: 302, headers: { location: 'https://evil.example/x' } }),
    );
    const fuera = await llamar(createAlicanteMcp(ajeno), 'news', {});
    expect(fuera.isError).toBe(true);
    expect(textoDe(fuera)).toBe(
      'Las noticias llevan a un servidor ajeno al portal: la consulta se ha detenido antes de salir.',
    );

    const antibot = vi.fn<typeof fetch>(
      async () =>
        new Response('<html><title>Just a moment...</title></html>', {
          status: 200,
          headers: { server: 'cloudflare' },
        }),
    );
    const bloqueo = await llamar(createAlicanteMcp(antibot), 'news', {});
    expect(bloqueo.isError).toBe(true);
    expect(textoDe(bloqueo)).toBe('El portal del Ayuntamiento bloqueó la consulta de noticias.');
  });

  it('news cachea por página quince minutos, refresca y falla sin caché en modo offline', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-12-10T09:00:00Z'));
      const { fetchImpl, llamadas } = servidorMock();
      const servidor = createAlicanteMcp(fetchImpl);

      const primera = cuerpoNoticias(await llamar(servidor, 'news', {}));
      expect(primera.meta).toMatchObject({ desde_cache: false, edad_segundos: 0 });
      vi.setSystemTime(new Date('2026-12-10T09:05:00Z'));
      const segunda = cuerpoNoticias(await llamar(servidor, 'news', { grep: 'torreta' }));
      expect(segunda.meta).toMatchObject({ desde_cache: true, edad_segundos: 300 });
      expect(segunda.noticias).toHaveLength(1);
      expect(llamadas.filter((url) => url === NOTICIAS_URL)).toHaveLength(1);

      vi.setSystemTime(new Date('2026-12-11T09:05:00Z'));
      const offline = cuerpoNoticias(await llamar(servidor, 'news', { offline: true }));
      expect(offline.meta).toMatchObject({ desde_cache: true, edad_segundos: 86700 });
      expect(offline.noticias).toHaveLength(7);
      expect(llamadas.filter((url) => url === NOTICIAS_URL)).toHaveLength(1);

      const recortada = cuerpoNoticias(
        await llamar(servidor, 'news', { offline: true, limit: 40 }),
      );
      expect(recortada.meta.aviso).toBe(AVISO_TRUNCADO);
      expect(llamadas.filter((url) => url.startsWith(NOTICIAS_URL))).toHaveLength(1);

      const refrescada = cuerpoNoticias(await llamar(servidor, 'news', { refresh: true }));
      expect(refrescada.meta.desde_cache).toBe(false);
      expect(llamadas.filter((url) => url === NOTICIAS_URL)).toHaveLength(2);

      const sinCache = await llamar(createAlicanteMcp(servidorMock().fetchImpl), 'news', {
        offline: true,
      });
      expect(sinCache.isError).toBe(true);
      expect(textoDe(sinCache)).toBe('El modo sin red no tiene noticias en caché.');
    } finally {
      vi.useRealTimers();
    }
  });

  it('events devuelve la agenda con deduplicación, categorías, horas libres y campos ausentes nulos', async () => {
    const { fetchImpl, llamadas } = servidorMock();
    const parsed = cuerpoEventos(await llamar(createAlicanteMcp(fetchImpl), 'events', {}));

    expect(parsed.schema_version).toBe(1);
    expect(parsed.consulta).toEqual({ since: null, until: null, grep: null, limit: 0 });
    expect(parsed.eventos).toHaveLength(6);
    expect(parsed.eventos.map((evento) => evento.id)).toEqual([
      'museo-belenes-0',
      'exposicion-sube',
      'navidad-cultural-2026',
      'julio-gonzalez-tiempo-y-memoria-0',
      'exposicion-seneca-gran-aventura-inmersiva',
      'hablamos-arte-14',
    ]);
    const hablamos = parsed.eventos.find((evento) => evento.id === 'hablamos-arte-14');
    expect(hablamos).toEqual({
      id: 'hablamos-arte-14',
      titulo: '¿Hablamos de arte?',
      categoria: 'Arte',
      empieza_en: '2026-12-10T00:00:00+01:00',
      termina_en: null,
      hora_inicio: '- 18:00 h',
      hora_fin: null,
      descripcion:
        'En esta ocasión y con motivo de la exposición sobre el artista, nos centraremos en Julio González, del que se celebra el 150 aniversario de su nacimiento. Fue pionero y cambió el rumbo de la escultura del siglo XX. González encontró un aliado fundamental en la sensibilidad de Eusebio Sempere que...',
      url: 'https://www.alicante.es/es/agenda/hablamos-arte-14',
    });
    const sube = parsed.eventos.find((evento) => evento.id === 'exposicion-sube');
    expect(sube).toMatchObject({
      titulo: 'Exposición "Sube".',
      empieza_en: '2026-09-26T00:00:00+02:00',
      termina_en: '2027-01-23T00:00:00+01:00',
      hora_inicio: '- 10:00 h',
      hora_fin: 'a 21:30 h',
    });
    expect(parsed.eventos.find((evento) => evento.id === 'navidad-cultural-2026')?.categoria).toBe(
      'Ocio',
    );
    expect(parsed.meta).toMatchObject({ desde_cache: false, total: 6 });
    expect(parsed.meta).not.toHaveProperty('aviso');
    expect(parsed.atribucion).toMatchObject({
      fuente: 'Ayuntamiento de Alicante',
      url: AGENDA_URL,
    });
    expect(llamadas).toEqual([AGENDA_URL]);

    const sinDescripcion = sinCampo(
      agenda,
      'navidad-cultural-2026',
      'field-name-field-agenda-descripcion',
    );
    const sinHoras = sinCampo(
      sinDescripcion,
      'hablamos-arte-14',
      'field-name-field-agenda-hora-inicio',
    );
    const ausentes = cuerpoEventos(
      await llamar(createAlicanteMcp(servidorMock({ agenda: sinHoras }).fetchImpl), 'events', {}),
    );
    expect(
      ausentes.eventos.find((evento) => evento.id === 'navidad-cultural-2026')?.descripcion,
    ).toBeNull();
    expect(
      ausentes.eventos.find((evento) => evento.id === 'hablamos-arte-14')?.hora_inicio,
    ).toBeNull();
  });

  it('events filtra por solapamiento de la ventana, grep sin regex y límite antes de ordenar', async () => {
    const solapados = cuerpoEventos(
      await llamar(createAlicanteMcp(servidorMock().fetchImpl), 'events', {
        since: '2026-12-05',
        until: '2026-12-09',
      }),
    );
    expect(solapados.eventos.map((evento) => evento.id)).toEqual([
      'museo-belenes-0',
      'exposicion-sube',
      'navidad-cultural-2026',
      'julio-gonzalez-tiempo-y-memoria-0',
      'exposicion-seneca-gran-aventura-inmersiva',
    ]);
    expect(solapados.meta.total).toBe(5);
    expect(solapados.consulta).toEqual({
      since: '2026-12-05',
      until: '2026-12-09',
      grep: null,
      limit: 0,
    });

    const largo = cuerpoEventos(
      await llamar(createAlicanteMcp(servidorMock().fetchImpl), 'events', {
        since: '2027-02-01',
        until: '2027-02-10',
      }),
    );
    expect(largo.eventos.map((evento) => evento.id)).toEqual([
      'museo-belenes-0',
      'julio-gonzalez-tiempo-y-memoria-0',
    ]);

    const descripcion = cuerpoEventos(
      await llamar(createAlicanteMcp(servidorMock().fetchImpl), 'events', { grep: 'DIORAMAS' }),
    );
    expect(descripcion.eventos.map((evento) => evento.id)).toEqual(['museo-belenes-0']);

    const titulo = cuerpoEventos(
      await llamar(createAlicanteMcp(servidorMock().fetchImpl), 'events', { grep: 'HABLAMOS' }),
    );
    expect(titulo.eventos.map((evento) => evento.id)).toEqual(['hablamos-arte-14']);

    const sinRegex = cuerpoEventos(
      await llamar(createAlicanteMcp(servidorMock().fetchImpl), 'events', { grep: '.*' }),
    );
    expect(sinRegex.eventos).toEqual([]);
    expect(sinRegex.meta.total).toBe(0);

    const limitado = cuerpoEventos(
      await llamar(createAlicanteMcp(servidorMock().fetchImpl), 'events', { limit: 2 }),
    );
    expect(limitado.eventos.map((evento) => evento.id)).toEqual([
      'julio-gonzalez-tiempo-y-memoria-0',
      'hablamos-arte-14',
    ]);
    expect(limitado.meta.total).toBe(6);
  });

  it('events deja los eventos sin fecha al final y los excluye cuando se pide ventana', async () => {
    const sinFechas = sinFecha(
      sinFecha(agenda, 'julio-gonzalez-tiempo-y-memoria-0'),
      'exposicion-seneca-gran-aventura-inmersiva',
    );
    const servidor = () => createAlicanteMcp(servidorMock({ agenda: sinFechas }).fetchImpl);

    const todos = cuerpoEventos(await llamar(servidor(), 'events', {}));
    expect(todos.eventos.map((evento) => evento.id)).toEqual([
      'museo-belenes-0',
      'exposicion-sube',
      'navidad-cultural-2026',
      'hablamos-arte-14',
      'julio-gonzalez-tiempo-y-memoria-0',
      'exposicion-seneca-gran-aventura-inmersiva',
    ]);
    expect(todos.eventos[4]?.empieza_en).toBeNull();
    expect(todos.eventos[4]?.termina_en).toBeNull();

    const ventana = cuerpoEventos(
      await llamar(servidor(), 'events', { since: '2026-12-05', until: '2026-12-09' }),
    );
    expect(ventana.eventos.map((evento) => evento.id)).toEqual([
      'museo-belenes-0',
      'exposicion-sube',
      'navidad-cultural-2026',
    ]);
  });

  it('events rechaza fechas y límites inválidos y argumentos no declarados', async () => {
    const mock = servidorMock();
    const servidor = createAlicanteMcp(mock.fetchImpl);

    const fecha = await llamar(servidor, 'events', { since: '2026-02-30' });
    expect(fecha.isError).toBe(true);
    expect(textoDe(fecha)).toBe(
      'El argumento «since» "2026-02-30" no es una fecha: usa el formato AAAA-MM-DD.',
    );

    const limit = await llamar(servidor, 'events', { limit: -5 });
    expect(limit.isError).toBe(true);
    expect(textoDe(limit)).toContain('«limit»');

    const desconocido = await llamar(servidor, 'events', { tipo: 'arte' });
    expect(desconocido.isError).toBe(true);
    expect(textoDe(desconocido)).toContain('tipo');

    const tipo = await llamar(servidor, 'events', { since: 20261210 });
    expect(tipo.isError).toBe(true);
    expect(mock.llamadas).toEqual([]);
  });

  it('events avisa de que la web cambió ante bloques o fechas que no reconoce', async () => {
    const sinBloques = await llamar(
      createAlicanteMcp(servidorMock({ agenda: '<p>otra cosa</p>' }).fetchImpl),
      'events',
      {},
    );
    expect(sinBloques.isError).toBe(true);
    expect(textoDe(sinBloques)).toBe(MENSAJE_CAMBIADO);

    const sinTitulo = agenda.replace(/<h3>[\s\S]*?<\/h3>/, '<h3>sin enlace</h3>');
    const roto = await llamar(
      createAlicanteMcp(servidorMock({ agenda: sinTitulo }).fetchImpl),
      'events',
      {},
    );
    expect(roto.isError).toBe(true);
    expect(textoDe(roto)).toBe(MENSAJE_CAMBIADO);

    const fechaRara = agenda.replace('content="2026-12-10T00:00:00+01:00"', 'content="10/12/2026"');
    const fecha = await llamar(
      createAlicanteMcp(servidorMock({ agenda: fechaRara }).fetchImpl),
      'events',
      {},
    );
    expect(fecha.isError).toBe(true);
    expect(textoDe(fecha)).toBe(MENSAJE_CAMBIADO);
  });

  it('events clasifica los errores de estado, red y destino como la normativa', async () => {
    const casos: [number, string][] = [
      [403, 'El portal del Ayuntamiento bloqueó la consulta de la agenda.'],
      [429, 'El portal del Ayuntamiento pide esperar: la agenda recibió demasiadas peticiones.'],
      [503, 'El portal del Ayuntamiento no responde bien ahora mismo.'],
      [404, MENSAJE_CAMBIADO],
    ];
    for (const [estado, mensaje] of casos) {
      const respuesta = await llamar(
        createAlicanteMcp(servidorMock({ estado }).fetchImpl),
        'events',
        {},
      );
      expect(respuesta.isError).toBe(true);
      expect(textoDe(respuesta)).toBe(mensaje);
    }

    const sinRed = vi.fn<typeof fetch>(async () => {
      throw new Error('sin red');
    });
    const red = await llamar(createAlicanteMcp(sinRed), 'events', {});
    expect(red.isError).toBe(true);
    expect(textoDe(red)).toBe('No hay conexión con el portal del Ayuntamiento ahora mismo.');

    const ajeno = vi.fn<typeof fetch>(
      async () =>
        new Response('', { status: 302, headers: { location: 'https://evil.example/x' } }),
    );
    const fuera = await llamar(createAlicanteMcp(ajeno), 'events', {});
    expect(fuera.isError).toBe(true);
    expect(textoDe(fuera)).toBe(
      'La agenda lleva a un servidor ajeno al portal: la consulta se ha detenido antes de salir.',
    );
  });

  it('events cachea la agenda seis horas, refresca y sirve la caché caducada en modo offline', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-12-10T09:00:00Z'));
      const { fetchImpl, llamadas } = servidorMock();
      const servidor = createAlicanteMcp(fetchImpl);

      const primera = cuerpoEventos(await llamar(servidor, 'events', {}));
      expect(primera.meta).toMatchObject({ desde_cache: false, edad_segundos: 0 });
      vi.setSystemTime(new Date('2026-12-10T14:59:00Z'));
      const segunda = cuerpoEventos(await llamar(servidor, 'events', { grep: 'dioramas' }));
      expect(segunda.meta).toMatchObject({ desde_cache: true, edad_segundos: 21540 });
      expect(segunda.eventos).toHaveLength(1);
      expect(llamadas.filter((url) => url === AGENDA_URL)).toHaveLength(1);

      vi.setSystemTime(new Date('2026-12-10T15:01:00Z'));
      const caducada = cuerpoEventos(await llamar(servidor, 'events', {}));
      expect(caducada.meta.desde_cache).toBe(false);
      expect(llamadas.filter((url) => url === AGENDA_URL)).toHaveLength(2);

      vi.setSystemTime(new Date('2026-12-20T09:00:00Z'));
      const offline = cuerpoEventos(await llamar(servidor, 'events', { offline: true }));
      expect(offline.meta).toMatchObject({ desde_cache: true, edad_segundos: 842340 });
      expect(offline.eventos).toHaveLength(6);
      expect(llamadas.filter((url) => url === AGENDA_URL)).toHaveLength(2);

      const refrescada = cuerpoEventos(await llamar(servidor, 'events', { refresh: true }));
      expect(refrescada.meta.desde_cache).toBe(false);
      expect(llamadas.filter((url) => url === AGENDA_URL)).toHaveLength(3);

      const sinCache = await llamar(createAlicanteMcp(servidorMock().fetchImpl), 'events', {
        offline: true,
      });
      expect(sinCache.isError).toBe(true);
      expect(textoDe(sinCache)).toBe('El modo sin red no tiene datos de la agenda en caché.');
    } finally {
      vi.useRealTimers();
    }
  });

  it('events solapa por días completos en los bordes de la ventana', async () => {
    const ids = async (args: Record<string, unknown>) =>
      cuerpoEventos(
        await llamar(createAlicanteMcp(servidorMock().fetchImpl), 'events', args),
      ).eventos.map((evento) => evento.id);
    expect(await ids({ since: '2027-01-23', until: '2027-01-23' })).toEqual([
      'museo-belenes-0',
      'exposicion-sube',
      'julio-gonzalez-tiempo-y-memoria-0',
    ]);
    expect(await ids({ since: '2027-01-24', until: '2027-01-24' })).toEqual([
      'museo-belenes-0',
      'julio-gonzalez-tiempo-y-memoria-0',
    ]);
    expect(await ids({ until: '2026-09-26' })).toEqual(['museo-belenes-0', 'exposicion-sube']);
    expect(await ids({ until: '2026-09-25' })).toEqual(['museo-belenes-0']);
  });

  it('events con solo fecha de fin se coloca por ella en la ventana y queda al final sin ventana', async () => {
    const html =
      '<div id="block-views-agenda-block-agenda-hoy">' +
      '<div class="views-row views-row-1 views-row-odd"><div class="views-row-inner"><div  about="/es/agenda/solo-fin" id="node-agenda-1"><h3><a href="/es/agenda/solo-fin">Solo fin</a></h3><span class="date-display-end" content="2026-12-04T00:00:00+01:00">4</span></div></div></div>' +
      '<div class="views-row views-row-2 views-row-even"><div class="views-row-inner"><div  about="/es/agenda/solo-inicio" id="node-agenda-2"><h3><a href="/es/agenda/solo-inicio">Solo inicio</a></h3><span class="date-display-single" content="2026-12-04T00:00:00+01:00">4</span></div></div></div>' +
      '</div>';
    const servidor = () => createAlicanteMcp(servidorMock({ agenda: html }).fetchImpl);
    const todos = cuerpoEventos(await llamar(servidor(), 'events', {}));
    expect(todos.eventos.map((evento) => evento.id)).toEqual(['solo-inicio', 'solo-fin']);
    expect(todos.eventos[1]).toMatchObject({
      empieza_en: null,
      termina_en: '2026-12-04T00:00:00+01:00',
    });
    const enVentana = cuerpoEventos(
      await llamar(servidor(), 'events', { since: '2026-12-04', until: '2026-12-04' }),
    );
    expect(enVentana.eventos.map((evento) => evento.id)).toEqual(['solo-inicio', 'solo-fin']);
    const fuera = cuerpoEventos(
      await llamar(servidor(), 'events', { since: '2026-12-05', until: '2026-12-05' }),
    );
    expect(fuera.eventos).toEqual([]);
  });

  it('news pide la página que el límite necesita y cachea cada página por separado', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-12-10T09:00:00Z'));
      const treintaYDos = servidorMock();
      await llamar(createAlicanteMcp(treintaYDos.fetchImpl), 'news', { limit: 32 });
      expect(treintaYDos.llamadas).toEqual([NOTICIAS_URL]);
      const treintaYTres = servidorMock();
      await llamar(createAlicanteMcp(treintaYTres.fetchImpl), 'news', { limit: 33 });
      expect(treintaYTres.llamadas).toEqual([NOTICIAS_URL, `${NOTICIAS_URL}?page=1`]);
      const cacheado = servidorMock();
      const servidor = createAlicanteMcp(cacheado.fetchImpl);
      await llamar(servidor, 'news', { limit: 40 });
      await llamar(servidor, 'news', { limit: 40 });
      expect(cacheado.llamadas).toEqual([NOTICIAS_URL, `${NOTICIAS_URL}?page=1`]);
      vi.setSystemTime(new Date('2026-12-10T09:16:00Z'));
      await llamar(servidor, 'news', { limit: 40 });
      expect(cacheado.llamadas).toEqual([
        NOTICIAS_URL,
        `${NOTICIAS_URL}?page=1`,
        NOTICIAS_URL,
        `${NOTICIAS_URL}?page=1`,
      ]);
    } finally {
      vi.useRealTimers();
    }
  });
});
