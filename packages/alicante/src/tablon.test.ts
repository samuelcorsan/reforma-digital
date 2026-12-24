// @vitest-environment node
// Tablón de anuncios y edictos del Ayuntamiento de Alicante sin red: la captura recortada y
// anonimizada de testdata/ (ISO-8859-1, CRLF) con el fetch mockeado, para notices_list, sus
// filtros, la ventana de fechas, el grep de texto plano, la caché en memoria y los errores de
// la fuente.
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { createAlicanteMcp, type RespuestaAvisos } from './index';

const edictos = readFileSync(new URL('../testdata/edictos.rss', import.meta.url));

const FEED_URL = 'https://sedeelectronica.alicante.es/rss/rss20/edictos.rss';
const AVISO_TERCEROS =
  'Los edictos pueden contener nombres y documentos de terceros: se muestran al vuelo y no se guardan.';
const MENSAJE_CAMBIADO =
  'La web del Ayuntamiento ha cambiado: el tablón de edictos ya no responde como antes.';
const MENSAJE_EXCLUYENTES =
  'Los argumentos «municipal» y «others» son excluyentes: elige uno de los dos.';
const MENSAJE_LIMITE_NEGATIVO =
  'El argumento «limit» no admite números negativos: usa un número de resultados positivo, o cero para no limitar.';
const MENSAJE_SIN_CACHE = 'El modo sin red no tiene datos del tablón de edictos en caché.';

const ID_BASE =
  'https://sedeelectronica.alicante.es/documento_edicto.php?guid=00000000-0000-4000-8000-00000000000';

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
  feed?: Uint8Array;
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
    if (input === FEED_URL) {
      return new Response(new Uint8Array(respuestas.feed ?? edictos), { status: 200 });
    }
    return new Response('no encontrado', { status: 404 });
  });
  return { fetchImpl, llamadas };
}

function cuerpoAvisos(resultado: Resultado): RespuestaAvisos {
  expect(resultado.isError).toBeFalsy();
  expect(textoDe(resultado, 1)).toContain(
    'Fuente: Ayuntamiento de Alicante, tablón de anuncios y edictos',
  );
  return JSON.parse(textoDe(resultado)) as RespuestaAvisos;
}

function documento(cuerpo: string): Uint8Array {
  return new TextEncoder().encode(
    `<?xml version="1.0" encoding="UTF-8"?>\n<channel>\n${cuerpo}\n</channel>`,
  );
}

// Bytes Latin-1 de un documento corto, para los casos de codificación inválida.
function bytesLatin1(texto: string): Uint8Array {
  return Uint8Array.from(Array.from(texto, (caracter) => caracter.charCodeAt(0) & 0xff));
}

describe('Tablón de anuncios y edictos de Alicante', () => {
  it('notices_list devuelve el tablón con sus campos, meta y atribución, sin la descripción', async () => {
    const { fetchImpl, llamadas } = servidorMock();
    const respuesta = await llamar(createAlicanteMcp(fetchImpl), 'notices_list', {});
    const parsed = cuerpoAvisos(respuesta);

    expect(parsed.schema_version).toBe(1);
    expect(parsed.consulta).toEqual({
      municipal: false,
      others: false,
      since: null,
      until: null,
      grep: null,
      limit: 0,
    });
    expect(parsed.avisos).toHaveLength(6);
    expect(parsed.avisos[0]).toEqual({
      id: `${ID_BASE}1&externo=0`,
      titulo:
        'Anuncio de rectificación de error en el anuncio relativo a la convocatoria para la provisión, mediante libre designación, de un puesto reservado a funcionarios de Administración Local con habilitación de carácter nacional',
      categoria: 'municipal',
      publicado_en: '2026-12-10T00:00:00+01:00',
      url: `${ID_BASE}1&externo=0`,
      expediente: null,
      titulo_original:
        'Anuncio de rectificación de error en el anuncio relativo a la convocatoria para la provisión, mediante libre designación, de un puesto reservado a funcionarios de Administración Local con habilitación de carácter nacional',
    });
    expect(Object.keys(parsed.avisos[0] ?? {}).sort()).toEqual([
      'categoria',
      'expediente',
      'id',
      'publicado_en',
      'titulo',
      'titulo_original',
      'url',
    ]);
    expect(parsed.avisos[2]).toMatchObject({
      categoria: 'municipal',
      publicado_en: '2026-12-07T00:00:00+01:00',
      url: `${ID_BASE}3&externo=0`,
      expediente: 'DEMO-2026000001',
    });
    expect(parsed.avisos[3]).toMatchObject({
      id: `${ID_BASE}4&externo=1`,
      titulo:
        'Edicto de formalización de inventario de la herencia testada de [[INICIALES_OCULTAS]]',
      categoria: 'otros_organismos',
      publicado_en: '2026-12-07T00:00:00+01:00',
      expediente: null,
    });
    expect(parsed.avisos[4]).toMatchObject({
      categoria: 'municipal',
      publicado_en: '2026-12-06T00:00:00+01:00',
      expediente: 'DEMO/2026/03/014/0008/00',
    });
    expect(parsed.avisos[5]).toMatchObject({
      titulo: 'Anuncio de prueba sin fecha de publicación',
      publicado_en: null,
      expediente: null,
    });
    expect(parsed.meta).toMatchObject({
      desde_cache: false,
      total: 6,
      aviso: AVISO_TERCEROS,
      publicado_en: '2026-12-10T00:00:00+01:00',
    });
    expect(parsed.atribucion).toMatchObject({
      fuente: 'Ayuntamiento de Alicante',
      url: FEED_URL,
      consultado: parsed.meta.consultado,
    });
    expect(parsed.atribucion.licencia).toContain('Reproducción libre');
    expect(llamadas).toEqual([FEED_URL]);

    const texto = textoDe(respuesta);
    expect(texto).not.toContain('En período de exposición pública');
    expect(texto).not.toContain('NOTARIA DE');
    expect(texto).not.toContain('description');
    expect(texto).not.toContain('Ã');
  });

  it('notices_list filtra por municipal y others y rechaza los dos a la vez sin pedir la fuente', async () => {
    const municipal = cuerpoAvisos(
      await llamar(createAlicanteMcp(servidorMock().fetchImpl), 'notices_list', {
        municipal: true,
      }),
    );
    expect(municipal.consulta.municipal).toBe(true);
    expect(municipal.avisos).toHaveLength(5);
    expect(municipal.avisos.every((aviso) => aviso.categoria === 'municipal')).toBe(true);
    expect(municipal.meta.total).toBe(5);

    const others = cuerpoAvisos(
      await llamar(createAlicanteMcp(servidorMock().fetchImpl), 'notices_list', { others: true }),
    );
    expect(others.consulta.others).toBe(true);
    expect(others.avisos).toHaveLength(1);
    expect(others.avisos[0]?.categoria).toBe('otros_organismos');
    expect(others.meta.total).toBe(1);

    const mock = servidorMock();
    const ambos = await llamar(createAlicanteMcp(mock.fetchImpl), 'notices_list', {
      municipal: true,
      others: true,
    });
    expect(ambos.isError).toBe(true);
    expect(textoDe(ambos)).toBe(MENSAJE_EXCLUYENTES);
    expect(mock.llamadas).toEqual([]);
  });

  it('notices_list aplica la ventana de fechas por días completos y excluye los edictos sin fecha', async () => {
    const servidor = () => createAlicanteMcp(servidorMock().fetchImpl);

    const desde = cuerpoAvisos(await llamar(servidor(), 'notices_list', { since: '2026-12-07' }));
    expect(desde.consulta.since).toBe('2026-12-07');
    expect(desde.avisos).toHaveLength(4);
    expect(desde.avisos.map((aviso) => aviso.publicado_en?.slice(0, 10))).toEqual([
      '2026-12-10',
      '2026-12-09',
      '2026-12-07',
      '2026-12-07',
    ]);
    expect(desde.meta.total).toBe(4);

    const hasta = cuerpoAvisos(await llamar(servidor(), 'notices_list', { until: '2026-12-07' }));
    expect(hasta.consulta.until).toBe('2026-12-07');
    expect(hasta.avisos).toHaveLength(3);
    expect(hasta.avisos.map((aviso) => aviso.publicado_en?.slice(0, 10))).toEqual([
      '2026-12-07',
      '2026-12-07',
      '2026-12-06',
    ]);

    const mismoDia = cuerpoAvisos(
      await llamar(servidor(), 'notices_list', { since: '2026-12-10', until: '2026-12-10' }),
    );
    expect(mismoDia.avisos).toHaveLength(1);
    expect(mismoDia.avisos[0]?.publicado_en).toBe('2026-12-10T00:00:00+01:00');

    const sinVentana = cuerpoAvisos(
      await llamar(servidor(), 'notices_list', { since: '', until: '' }),
    );
    expect(sinVentana.consulta).toMatchObject({ since: null, until: null });
    expect(sinVentana.avisos).toHaveLength(6);
  });

  it('notices_list busca con grep texto plano, sin expresiones regulares, sobre el título', async () => {
    const servidor = () => createAlicanteMcp(servidorMock().fetchImpl);

    const coincide = cuerpoAvisos(
      await llamar(servidor(), 'notices_list', { grep: 'LIQUIDACIONES' }),
    );
    expect(coincide.consulta.grep).toBe('LIQUIDACIONES');
    expect(coincide.avisos).toHaveLength(1);
    expect(coincide.avisos[0]?.titulo).toContain('liquidaciones tributarias');
    expect(coincide.meta.total).toBe(1);

    const regexLike = cuerpoAvisos(await llamar(servidor(), 'notices_list', { grep: 'l.*s' }));
    expect(regexLike.avisos).toEqual([]);
    expect(regexLike.meta.total).toBe(0);

    const sinAciertos = cuerpoAvisos(
      await llamar(servidor(), 'notices_list', { grep: 'cero-coincidencias' }),
    );
    expect(sinAciertos.avisos).toEqual([]);
    expect(sinAciertos.meta.total).toBe(0);
  });

  it('notices_list limita el resultado y meta.total cuenta las coincidencias antes del límite', async () => {
    const servidor = () => createAlicanteMcp(servidorMock().fetchImpl);

    const limitado = cuerpoAvisos(await llamar(servidor(), 'notices_list', { limit: 2 }));
    expect(limitado.consulta.limit).toBe(2);
    expect(limitado.avisos).toHaveLength(2);
    expect(limitado.meta.total).toBe(6);

    const sinLimite = cuerpoAvisos(await llamar(servidor(), 'notices_list', { limit: 0 }));
    expect(sinLimite.avisos).toHaveLength(6);
    expect(sinLimite.meta.total).toBe(6);

    const mock = servidorMock();
    const negativo = await llamar(createAlicanteMcp(mock.fetchImpl), 'notices_list', {
      limit: -1,
    });
    expect(negativo.isError).toBe(true);
    expect(textoDe(negativo)).toBe(MENSAJE_LIMITE_NEGATIVO);
    expect(mock.llamadas).toEqual([]);
  });

  it('notices_list valida las fechas de since y until antes de consultar la fuente', async () => {
    const mock = servidorMock();
    const servidor = createAlicanteMcp(mock.fetchImpl);

    const since = await llamar(servidor, 'notices_list', { since: '10-12-2026' });
    expect(since.isError).toBe(true);
    expect(textoDe(since)).toBe(
      'El argumento «since» "10-12-2026" no es una fecha: usa el formato AAAA-MM-DD.',
    );

    const until = await llamar(servidor, 'notices_list', { until: '2026-02-30' });
    expect(until.isError).toBe(true);
    expect(textoDe(until)).toBe(
      'El argumento «until» "2026-02-30" no es una fecha: usa el formato AAAA-MM-DD.',
    );
    expect(mock.llamadas).toEqual([]);
  });

  it('notices_list reutiliza la caché en memoria y refresh y offline la respetan', async () => {
    const mock = servidorMock();
    const servidor = createAlicanteMcp(mock.fetchImpl);

    const primera = cuerpoAvisos(await llamar(servidor, 'notices_list', {}));
    expect(primera.meta.desde_cache).toBe(false);
    expect(mock.llamadas).toEqual([FEED_URL]);

    const segunda = cuerpoAvisos(await llamar(servidor, 'notices_list', {}));
    expect(segunda.meta.desde_cache).toBe(true);
    expect(segunda.avisos).toEqual(primera.avisos);
    expect(mock.llamadas).toEqual([FEED_URL]);

    const refrescada = cuerpoAvisos(await llamar(servidor, 'notices_list', { refresh: true }));
    expect(refrescada.meta.desde_cache).toBe(false);
    expect(mock.llamadas).toEqual([FEED_URL, FEED_URL]);

    const offline = cuerpoAvisos(await llamar(servidor, 'notices_list', { offline: true }));
    expect(offline.meta.desde_cache).toBe(true);
    expect(offline.avisos).toEqual(primera.avisos);
    expect(mock.llamadas).toEqual([FEED_URL, FEED_URL]);
  });

  it('notices_list falla en modo sin red cuando la caché del proceso está vacía', async () => {
    const mock = servidorMock();
    const resultado = await llamar(createAlicanteMcp(mock.fetchImpl), 'notices_list', {
      offline: true,
    });
    expect(resultado.isError).toBe(true);
    expect(textoDe(resultado)).toBe(MENSAJE_SIN_CACHE);
    expect(mock.llamadas).toEqual([]);
  });

  it('notices_list clasifica los errores de estado, red, destino y anti-bot como la normativa', async () => {
    const casos: [Respuestas, string][] = [
      [{ estado: 403 }, 'La Sede Electrónica bloqueó la consulta del tablón de edictos.'],
      [
        { estado: 429 },
        'La Sede Electrónica pide esperar: el tablón de edictos recibió demasiadas peticiones.',
      ],
      [{ estado: 500 }, 'La Sede Electrónica no responde bien ahora mismo.'],
      [{ estado: 404 }, MENSAJE_CAMBIADO],
      [{ red: true }, 'No hay conexión con la Sede Electrónica ahora mismo.'],
      [
        { redireccion: 'https://evil.example/feed' },
        'El tablón de edictos lleva a un servidor ajeno a la Sede Electrónica: la consulta se ha detenido antes de salir.',
      ],
      [{ antiBot: true }, 'La Sede Electrónica bloqueó la consulta del tablón de edictos.'],
    ];
    for (const [respuestas, mensaje] of casos) {
      const resultado = await llamar(
        createAlicanteMcp(servidorMock(respuestas).fetchImpl),
        'notices_list',
        {},
      );
      expect(resultado.isError).toBe(true);
      expect(textoDe(resultado)).toBe(mensaje);
      expect(resultado.content).toHaveLength(1);
    }
  });

  it('notices_list responde que la web ha cambiado cuando el feed no trae la forma esperada', async () => {
    const casos: [string, Uint8Array][] = [
      ['no es un feed', new TextEncoder().encode('<html><body>otra cosa</body></html>')],
      [
        'categoría desconocida',
        documento(
          '<item><title>t</title><link>https://x</link><guid>https://x</guid><category>nueva categoria</category></item>',
        ),
      ],
      [
        'pubDate ilegible',
        documento(
          '<item><title>t</title><pubDate>ayer por la tarde</pubDate><link>https://x</link><guid>https://x</guid><category>Edictos Municipales</category></item>',
        ),
      ],
      [
        'item sin título',
        documento(
          '<item><link>https://x</link><guid>https://x</guid><category>Edictos Municipales</category></item>',
        ),
      ],
      [
        'item sin enlace ni guid',
        documento('<item><title>t</title><category>Edictos Municipales</category></item>'),
      ],
      [
        'XML sin cerrar',
        new TextEncoder().encode(
          '<?xml version="1.0" encoding="UTF-8"?><channel><title>x</title><item',
        ),
      ],
      [
        'codificación no soportada',
        new TextEncoder().encode(
          '<?xml version="1.0" encoding="SHIFT_JIS"?><channel><item><title>t</title></item></channel>',
        ),
      ],
      [
        'bytes UTF-8 bajo declaración Latin-1',
        new TextEncoder().encode(
          '<?xml version="1.0" encoding="ISO-8859-1"?><channel><item><title>Aprobación del proyecto</title><link>https://x</link><guid>https://x</guid><category>Edictos Municipales</category></item></channel>',
        ),
      ],
      [
        'bytes que no son UTF-8 bajo declaración UTF-8',
        bytesLatin1(
          '<?xml version="1.0" encoding="UTF-8"?><channel><title>Electrónica</title></channel>',
        ),
      ],
    ];
    for (const [nombre, feed] of casos) {
      const resultado = await llamar(
        createAlicanteMcp(servidorMock({ feed }).fetchImpl),
        'notices_list',
        {},
      );
      expect(resultado.isError, nombre).toBe(true);
      expect(textoDe(resultado), nombre).toBe(MENSAJE_CAMBIADO);
    }
  });

  it('notices_list conserva el título original y colapsa el espacio interior del título', async () => {
    const feed = documento(
      '<item><title>Anuncio de prueba\n\t\t\tcon salto de línea MEJD2026000007</title>' +
        '<link>https://sedeelectronica.alicante.es/documento_edicto.php?guid=abc&amp;externo=0</link>' +
        '<pubDate>Tue, 01 Dec 2026 00:00:00 +0100</pubDate>' +
        '<category domain="sedeelectronica.alicante.es">Edictos Municipales</category>' +
        '<guid isPermaLink="true">https://sedeelectronica.alicante.es/documento_edicto.php?guid=abc&amp;externo=0</guid>' +
        '</item>',
    );
    const parsed = cuerpoAvisos(
      await llamar(createAlicanteMcp(servidorMock({ feed }).fetchImpl), 'notices_list', {}),
    );
    expect(parsed.avisos).toHaveLength(1);
    expect(parsed.avisos[0]).toMatchObject({
      id: 'https://sedeelectronica.alicante.es/documento_edicto.php?guid=abc&externo=0',
      titulo: 'Anuncio de prueba con salto de línea MEJD2026000007',
      titulo_original: 'Anuncio de prueba\n\t\t\tcon salto de línea MEJD2026000007',
      expediente: 'MEJD2026000007',
      publicado_en: '2026-12-01T00:00:00+01:00',
    });
  });
});
