// @vitest-environment node
// Boletines oficiales del Ayuntamiento de Alicante sin red: los recortes anonimizados de
// testdata/ (sumario y catálogo del BOE, número y día sin publicación del DOGV) con el
// fetch mockeado, para bulletin_list, la ventana de fechas, los filtros, la caché y los
// errores de la fuente.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAlicanteMcp } from './index';
import {
  ANUNCIO_BOE,
  ANUNCIO_DOGV,
  AVISO_BOE,
  AVISO_DOGV,
  BOE_DEPARTAMENTOS_URL,
  BOE_SUMARIO_URL,
  DOGV_DIA_URL,
  LICENCIA_BOE,
  LICENCIA_DOGV,
  MENSAJE_BOP,
  MENSAJE_CAMBIADO_BOE,
  MENSAJE_CAMBIADO_DOGV,
  MENSAJE_FUTURO,
  MENSAJE_LIMITE_NEGATIVO,
  MENSAJE_SIN_CACHE_BOE,
  MENSAJE_SIN_CACHE_DOGV,
  Respuesta,
  cuerpoBoletines,
  departamentos,
  errorDe,
  llamar,
  manejadorBoe,
  numeroDogv,
  porDefecto,
  servidorMock,
  sumarioBoe,
  textoDe,
} from './boletines-fixtures';

describe('Boletines oficiales del Ayuntamiento de Alicante', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('bulletin_list consulta el BOE de hoy por defecto y devuelve solo el anuncio del Ayuntamiento', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-14T09:00:00Z'));
    const { fetchImpl, llamadas } = servidorMock(porDefecto);
    const respuesta = await llamar(createAlicanteMcp(fetchImpl), 'bulletin_list', {});
    const parsed = cuerpoBoletines(respuesta);

    expect(parsed.schema_version).toBe(1);
    expect(parsed.consulta).toEqual({ bulletin: 'boe', since: null, grep: null, limit: 0 });
    expect(parsed.anuncios).toEqual([ANUNCIO_BOE]);
    expect(Object.keys(parsed.anuncios[0] ?? {}).sort()).toEqual([
      'boletin',
      'emisor',
      'fecha',
      'fuente_url',
      'id',
      'numero',
      'pdf_url',
      'tipo',
      'titulo',
      'url',
    ]);
    expect(parsed.meta).toEqual({
      consultado: parsed.meta.consultado,
      edad_segundos: expect.any(Number),
      desde_cache: false,
      total: 1,
      aviso: AVISO_BOE,
    });
    expect(parsed.atribucion).toEqual({
      fuente: 'Agencia Estatal Boletín Oficial del Estado',
      licencia: LICENCIA_BOE,
      url: BOE_SUMARIO_URL,
      consultado: parsed.meta.consultado,
    });
    expect(llamadas).toEqual([
      { url: BOE_DEPARTAMENTOS_URL, accept: 'application/json' },
      { url: `${BOE_SUMARIO_URL}/20261014`, accept: 'application/json' },
    ]);
    const texto = textoDe(respuesta);
    expect(texto).not.toContain('BOE-A-2026-21373');
    expect(texto).not.toContain('BOE-A-2026-21322');
    expect(texto).not.toContain('[[NOMBRE_OCULTAS]]');
  });

  it('bulletin_list aplica el criterio de emisor del BOE por catálogo y por título anclado', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-14T09:00:00Z'));

    const sinTitulo = sumarioBoe.replace(
      'del Ayuntamiento de Alicante/Alacant, referente a la convocatoria para proveer varias plazas.',
      'de un organismo cualquiera, referente a la convocatoria para proveer varias plazas.',
    );
    const porTitulo = cuerpoBoletines(
      await llamar(
        createAlicanteMcp(servidorMock(manejadorBoe(sinTitulo)).fetchImpl),
        'bulletin_list',
        {},
      ),
    );
    expect(porTitulo.anuncios).toEqual([]);
    expect(porTitulo.meta.total).toBe(0);

    const otroDepartamento = sumarioBoe.replace('"codigo": "9525"', '"codigo": "4510"');
    const porDepartamento = cuerpoBoletines(
      await llamar(
        createAlicanteMcp(servidorMock(manejadorBoe(otroDepartamento)).fetchImpl),
        'bulletin_list',
        {},
      ),
    );
    expect(porDepartamento.anuncios).toEqual([]);

    const sinCatalogo = sumarioBoe.replace('"codigo": "9525"', '"codigo": "9999"');
    const desconocido = cuerpoBoletines(
      await llamar(
        createAlicanteMcp(servidorMock(manejadorBoe(sinCatalogo)).fetchImpl),
        'bulletin_list',
        {},
      ),
    );
    expect(desconocido.anuncios).toEqual([]);
  });

  it('un día del BOE sin anuncios del Ayuntamiento es una lista vacía con su meta, no un error', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-14T09:00:00Z'));
    const sumarioVacio = JSON.stringify({
      status: { code: '200', text: 'ok' },
      data: {
        sumario: {
          metadatos: { publicacion: 'BOE', fecha_publicacion: '20261014' },
          diario: [
            {
              numero: '255',
              seccion: [
                {
                  codigo: '5B',
                  nombre: 'V. Anuncios. - B. Otros anuncios oficiales',
                },
              ],
            },
          ],
        },
      },
    });
    const parsed = cuerpoBoletines(
      await llamar(
        createAlicanteMcp(servidorMock(manejadorBoe(sumarioVacio)).fetchImpl),
        'bulletin_list',
        {},
      ),
    );
    expect(parsed.anuncios).toEqual([]);
    expect(parsed.meta.total).toBe(0);
    expect(parsed.meta.aviso).toBe(AVISO_BOE);
    expect(parsed.atribucion.url).toBe(BOE_SUMARIO_URL);
  });

  it('bulletin_list con bulletin dogv devuelve solo el anuncio del Ayuntamiento en la edición en castellano', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-10T09:00:00Z'));
    const { fetchImpl, llamadas } = servidorMock(porDefecto);
    const respuesta = await llamar(createAlicanteMcp(fetchImpl), 'bulletin_list', {
      bulletin: 'dogv',
    });
    const parsed = cuerpoBoletines(respuesta);

    expect(parsed.consulta).toEqual({ bulletin: 'dogv', since: null, grep: null, limit: 0 });
    expect(parsed.anuncios).toEqual([ANUNCIO_DOGV]);
    expect(parsed.meta).toEqual({
      consultado: parsed.meta.consultado,
      edad_segundos: expect.any(Number),
      desde_cache: false,
      total: 1,
      aviso: AVISO_DOGV,
    });
    expect(parsed.atribucion).toEqual({
      fuente: 'Diari Oficial de la Generalitat Valenciana',
      licencia: LICENCIA_DOGV,
      url: DOGV_DIA_URL,
      consultado: parsed.meta.consultado,
    });
    expect(llamadas).toEqual([
      { url: `${DOGV_DIA_URL}?date=2026-12-10&lang=es`, accept: 'application/json' },
    ]);
    const texto = textoDe(respuesta);
    for (const otro of ['2026/38026', '2026/38284', '2026/36481', '2026/36505', '2026/38601']) {
      expect(texto).not.toContain(otro);
    }
  });

  it('un día sin publicación del DOGV no es un error y se cuenta en el aviso del recorrido', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-12T09:00:00Z'));
    const vacio = cuerpoBoletines(
      await llamar(createAlicanteMcp(servidorMock(porDefecto).fetchImpl), 'bulletin_list', {
        bulletin: 'dogv',
      }),
    );
    expect(vacio.anuncios).toEqual([]);
    expect(vacio.meta.total).toBe(0);
    expect(vacio.meta.aviso).toContain('Se consultó el DOGV del 2026-12-12.');
    expect(vacio.meta.aviso).toContain(
      'El DOGV no publicó número en 1 de esos días (fin de semana o festivo): no hay anuncios que leer de ellos.',
    );

    vi.setSystemTime(new Date('2026-12-13T09:00:00Z'));
    const { fetchImpl, llamadas } = servidorMock(porDefecto);
    const recorrido = cuerpoBoletines(
      await llamar(createAlicanteMcp(fetchImpl), 'bulletin_list', {
        bulletin: 'dogv',
        since: '2026-12-11',
      }),
    );
    expect(recorrido.consulta.since).toBe('2026-12-11');
    expect(recorrido.anuncios).toEqual([ANUNCIO_DOGV, ANUNCIO_DOGV]);
    expect(recorrido.meta.total).toBe(2);
    expect(recorrido.meta.aviso).toContain(
      'Se consultaron los números del DOGV del 2026-12-11 al 2026-12-13.',
    );
    expect(recorrido.meta.aviso).toContain('no publicó número en 1 de esos días');
    expect(llamadas.map((p) => p.url)).toEqual([
      `${DOGV_DIA_URL}?date=2026-12-11&lang=es`,
      `${DOGV_DIA_URL}?date=2026-12-12&lang=es`,
      `${DOGV_DIA_URL}?date=2026-12-13&lang=es`,
    ]);
  });

  it('bulletin_list recorre desde since hasta hoy y acota el rango a los 7 días más recientes', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-10T09:00:00Z'));
    const acotado = servidorMock(porDefecto);
    const parsed = cuerpoBoletines(
      await llamar(createAlicanteMcp(acotado.fetchImpl), 'bulletin_list', {
        since: '2026-12-01',
      }),
    );
    expect(parsed.consulta.since).toBe('2026-12-01');
    expect(parsed.anuncios).toHaveLength(7);
    expect(parsed.meta.total).toBe(7);
    expect(parsed.meta.aviso).toContain(
      'Se consultaron los sumarios del BOE del 2026-12-04 al 2026-12-10.',
    );
    expect(parsed.meta.aviso).toContain(
      'El rango since se acota a 7 días: la API del BOE sirve el sumario de un día por petición.',
    );
    expect(parsed.meta.aviso).toContain(
      'Fuente de los datos: Agencia Estatal Boletín Oficial del Estado.',
    );
    expect(acotado.llamadas.map((p) => p.url)).toEqual([
      BOE_DEPARTAMENTOS_URL,
      `${BOE_SUMARIO_URL}/20261204`,
      `${BOE_SUMARIO_URL}/20261205`,
      `${BOE_SUMARIO_URL}/20261206`,
      `${BOE_SUMARIO_URL}/20261207`,
      `${BOE_SUMARIO_URL}/20261208`,
      `${BOE_SUMARIO_URL}/20261209`,
      `${BOE_SUMARIO_URL}/20261210`,
    ]);

    const corto = servidorMock(porDefecto);
    const sinTope = cuerpoBoletines(
      await llamar(createAlicanteMcp(corto.fetchImpl), 'bulletin_list', {
        since: '2026-12-09',
      }),
    );
    expect(sinTope.anuncios).toHaveLength(2);
    expect(sinTope.meta.aviso).toContain(
      'Se consultaron los sumarios del BOE del 2026-12-09 al 2026-12-10.',
    );
    expect(sinTope.meta.aviso).not.toContain('se acota');
    expect(corto.llamadas.map((p) => p.url)).toEqual([
      BOE_DEPARTAMENTOS_URL,
      `${BOE_SUMARIO_URL}/20261209`,
      `${BOE_SUMARIO_URL}/20261210`,
    ]);
  });

  it('los campos que la fuente no publica salen ausentes, nunca inventados', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-14T09:00:00Z'));
    const sumarioSinNumero = JSON.stringify({
      status: { code: '200', text: 'ok' },
      data: {
        sumario: {
          metadatos: { publicacion: 'BOE', fecha_publicacion: '20261014' },
          diario: [
            {
              seccion: [
                {
                  codigo: '2B',
                  nombre: 'II-B',
                  departamento: [
                    {
                      codigo: '9525',
                      nombre: 'ADMINISTRACIÓN LOCAL',
                      epigrafe: [
                        {
                          nombre: 'Personal funcionario y laboral',
                          item: [
                            {
                              identificador: 'BOE-A-2099-00001',
                              titulo:
                                'Resolución de prueba, del Ayuntamiento de Alicante, referente a una convocatoria.',
                              url_html: 'https://www.boe.es/diario_boe/txt.php?id=BOE-A-2099-00001',
                            },
                          ],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      },
    });
    const boe = cuerpoBoletines(
      await llamar(
        createAlicanteMcp(servidorMock(manejadorBoe(sumarioSinNumero)).fetchImpl),
        'bulletin_list',
        {},
      ),
    );
    expect(boe.anuncios).toEqual([
      {
        id: 'BOE-A-2099-00001',
        boletin: 'BOE',
        numero: null,
        fecha: '2026-10-14',
        emisor: 'Ayuntamiento de Alicante/Alacant',
        titulo: 'Resolución de prueba, del Ayuntamiento de Alicante, referente a una convocatoria.',
        tipo: 'II-B · Personal funcionario y laboral',
        url: 'https://www.boe.es/diario_boe/txt.php?id=BOE-A-2099-00001',
        pdf_url: null,
        fuente_url: `${BOE_SUMARIO_URL}/20261014`,
      },
    ]);

    vi.setSystemTime(new Date('2026-12-10T09:00:00Z'));
    const dogvSinSubseccion = JSON.stringify({
      cabecera: { numeroDogv: 7 },
      fechaSumario: '10-12-2026',
      disposiciones: [
        {
          titulo: 'ANUNCIO de prueba',
          organismo: ' Ayuntamiento de Alicante ',
          codigoInsercion: '2026/1',
        },
      ],
    });
    const dogv = cuerpoBoletines(
      await llamar(
        createAlicanteMcp(servidorMock(() => ({ cuerpo: dogvSinSubseccion })).fetchImpl),
        'bulletin_list',
        { bulletin: 'dogv' },
      ),
    );
    expect(dogv.anuncios).toEqual([
      {
        id: '2026/1',
        boletin: 'DOGV',
        numero: '7',
        fecha: '2026-12-10',
        emisor: 'Ayuntamiento de Alicante',
        titulo: 'ANUNCIO de prueba',
        tipo: null,
        url: 'https://dogv.gva.es/es/resultat-dogv?signatura=2026/1',
        pdf_url: null,
        fuente_url: `${DOGV_DIA_URL}?date=2026-12-10&lang=es`,
      },
    ]);
  });

  it('bulletin_list filtra con grep de texto plano sobre el título y limita el resultado', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-14T09:00:00Z'));

    const coincide = cuerpoBoletines(
      await llamar(createAlicanteMcp(servidorMock(porDefecto).fetchImpl), 'bulletin_list', {
        grep: 'CONVOCATORIA',
      }),
    );
    expect(coincide.consulta.grep).toBe('CONVOCATORIA');
    expect(coincide.anuncios).toHaveLength(1);
    expect(coincide.meta.total).toBe(1);

    const sinRegex = cuerpoBoletines(
      await llamar(createAlicanteMcp(servidorMock(porDefecto).fetchImpl), 'bulletin_list', {
        grep: 'l.*s',
      }),
    );
    expect(sinRegex.anuncios).toEqual([]);
    expect(sinRegex.meta.total).toBe(0);

    vi.setSystemTime(new Date('2026-12-10T09:00:00Z'));
    const dogv = cuerpoBoletines(
      await llamar(createAlicanteMcp(servidorMock(porDefecto).fetchImpl), 'bulletin_list', {
        bulletin: 'dogv',
        grep: 'cocinero',
      }),
    );
    expect(dogv.anuncios).toEqual([ANUNCIO_DOGV]);
    const dogvSinAciertos = cuerpoBoletines(
      await llamar(createAlicanteMcp(servidorMock(porDefecto).fetchImpl), 'bulletin_list', {
        bulletin: 'dogv',
        grep: 'ESTO-NO-ESTA',
      }),
    );
    expect(dogvSinAciertos.anuncios).toEqual([]);

    const limitado = cuerpoBoletines(
      await llamar(createAlicanteMcp(servidorMock(porDefecto).fetchImpl), 'bulletin_list', {
        since: '2026-12-09',
        limit: 1,
      }),
    );
    expect(limitado.consulta.limit).toBe(1);
    expect(limitado.anuncios).toHaveLength(1);
    expect(limitado.meta.total).toBe(2);
  });

  it('bulletin_list reutiliza la caché en memoria y refresh y offline la respetan', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-14T09:00:00Z'));
    const mock = servidorMock(porDefecto);
    const servidor = createAlicanteMcp(mock.fetchImpl);

    const primera = cuerpoBoletines(await llamar(servidor, 'bulletin_list', {}));
    expect(primera.meta.desde_cache).toBe(false);
    expect(mock.llamadas).toHaveLength(2);

    vi.setSystemTime(new Date('2026-10-14T09:01:00Z'));
    const segunda = cuerpoBoletines(await llamar(servidor, 'bulletin_list', {}));
    expect(segunda.meta.desde_cache).toBe(true);
    expect(segunda.meta.edad_segundos).toBe(60);
    expect(segunda.anuncios).toEqual(primera.anuncios);
    expect(mock.llamadas).toHaveLength(2);

    const refrescada = cuerpoBoletines(await llamar(servidor, 'bulletin_list', { refresh: true }));
    expect(refrescada.meta.desde_cache).toBe(false);
    expect(mock.llamadas).toHaveLength(4);

    const offline = cuerpoBoletines(await llamar(servidor, 'bulletin_list', { offline: true }));
    expect(offline.meta.desde_cache).toBe(true);
    expect(offline.anuncios).toEqual(primera.anuncios);
    expect(mock.llamadas).toHaveLength(4);

    const vacioBoe = servidorMock(porDefecto);
    errorDe(
      await llamar(createAlicanteMcp(vacioBoe.fetchImpl), 'bulletin_list', { offline: true }),
      MENSAJE_SIN_CACHE_BOE,
    );
    expect(vacioBoe.llamadas).toEqual([]);

    const vacioDogv = servidorMock(porDefecto);
    errorDe(
      await llamar(createAlicanteMcp(vacioDogv.fetchImpl), 'bulletin_list', {
        bulletin: 'dogv',
        offline: true,
      }),
      MENSAJE_SIN_CACHE_DOGV,
    );
    expect(vacioDogv.llamadas).toEqual([]);
  });

  it('la caché caduca a las 6 horas por día y a las 24 horas el catálogo del BOE, y a las 6 horas el DOGV', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-14T09:00:00Z'));
    const boe = servidorMock(porDefecto);
    const servidorBoe = createAlicanteMcp(boe.fetchImpl);

    cuerpoBoletines(await llamar(servidorBoe, 'bulletin_list', {}));
    expect(boe.llamadas).toHaveLength(2);

    vi.setSystemTime(new Date('2026-10-14T14:59:59Z'));
    const casiCaducada = cuerpoBoletines(await llamar(servidorBoe, 'bulletin_list', {}));
    expect(casiCaducada.meta.desde_cache).toBe(true);
    expect(boe.llamadas).toHaveLength(2);

    vi.setSystemTime(new Date('2026-10-14T15:00:00Z'));
    const diaCaducado = cuerpoBoletines(await llamar(servidorBoe, 'bulletin_list', {}));
    expect(diaCaducado.meta.desde_cache).toBe(false);
    expect(boe.llamadas.map((p) => p.url)).toEqual([
      BOE_DEPARTAMENTOS_URL,
      `${BOE_SUMARIO_URL}/20261014`,
      `${BOE_SUMARIO_URL}/20261014`,
    ]);

    vi.setSystemTime(new Date('2026-10-15T15:00:02Z'));
    cuerpoBoletines(await llamar(servidorBoe, 'bulletin_list', {}));
    expect(boe.llamadas).toHaveLength(5);

    vi.setSystemTime(new Date('2026-12-10T09:00:00Z'));
    const dogv = servidorMock(porDefecto);
    const servidorDogv = createAlicanteMcp(dogv.fetchImpl);
    cuerpoBoletines(await llamar(servidorDogv, 'bulletin_list', { bulletin: 'dogv' }));
    expect(dogv.llamadas).toHaveLength(1);
    vi.setSystemTime(new Date('2026-12-10T14:59:59Z'));
    const dogvCache = cuerpoBoletines(
      await llamar(servidorDogv, 'bulletin_list', { bulletin: 'dogv' }),
    );
    expect(dogvCache.meta.desde_cache).toBe(true);
    expect(dogv.llamadas).toHaveLength(1);
    vi.setSystemTime(new Date('2026-12-10T15:00:01Z'));
    const dogvCaducado = cuerpoBoletines(
      await llamar(servidorDogv, 'bulletin_list', { bulletin: 'dogv' }),
    );
    expect(dogvCaducado.meta.desde_cache).toBe(false);
    expect(dogv.llamadas).toHaveLength(2);
  });

  it('bulletin_list falla la respuesta entera si un día del recorrido falla, sin lista parcial', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-10T09:00:00Z'));
    const boe = servidorMock((url) => {
      if (url === BOE_DEPARTAMENTOS_URL) return { cuerpo: departamentos };
      if (url === `${BOE_SUMARIO_URL}/20261209`) return { cuerpo: sumarioBoe };
      return { estado: 500 };
    });
    errorDe(
      await llamar(createAlicanteMcp(boe.fetchImpl), 'bulletin_list', { since: '2026-12-09' }),
      'El BOE no responde bien ahora mismo.',
    );

    const dogv = servidorMock((url) =>
      url.includes('date=2026-12-09') ? { cuerpo: numeroDogv } : { estado: 500 },
    );
    errorDe(
      await llamar(createAlicanteMcp(dogv.fetchImpl), 'bulletin_list', {
        bulletin: 'dogv',
        since: '2026-12-09',
      }),
      'El DOGV no responde bien ahora mismo.',
    );
  });

  it('bulletin_list clasifica los errores de estado, red, destino y anti-bot como la normativa', async () => {
    const casosBoe: [Respuesta, string][] = [
      [{ estado: 403 }, 'El BOE bloqueó la consulta del sumario.'],
      [
        { estado: 429 },
        'El BOE pide esperar: la API de datos abiertos recibió demasiadas peticiones.',
      ],
      [{ estado: 500 }, 'El BOE no responde bien ahora mismo.'],
      [{ estado: 404 }, MENSAJE_CAMBIADO_BOE],
      [{ red: true }, 'No hay conexión con el BOE ahora mismo.'],
      [
        { redireccion: 'https://evil.example/sumario' },
        'El BOE lleva a un servidor ajeno al suyo: la consulta se ha detenido antes de salir.',
      ],
      [{ antiBot: true }, 'El BOE bloqueó la consulta del sumario.'],
    ];
    for (const [respuesta, mensaje] of casosBoe) {
      errorDe(
        await llamar(
          createAlicanteMcp(servidorMock(() => respuesta).fetchImpl),
          'bulletin_list',
          {},
        ),
        mensaje,
      );
    }

    const casosDogv: [Respuesta, string][] = [
      [{ estado: 403 }, 'El DOGV bloqueó la consulta del número diario.'],
      [{ estado: 429 }, 'El DOGV pide esperar: la API recibió demasiadas peticiones.'],
      [{ estado: 500 }, 'El DOGV no responde bien ahora mismo.'],
      [{ estado: 404 }, MENSAJE_CAMBIADO_DOGV],
      [{ red: true }, 'No hay conexión con el DOGV ahora mismo.'],
      [
        { redireccion: 'https://evil.example/dogv' },
        'El DOGV lleva a un servidor ajeno al suyo: la consulta se ha detenido antes de salir.',
      ],
      [{ antiBot: true }, 'El DOGV bloqueó la consulta del número diario.'],
    ];
    for (const [respuesta, mensaje] of casosDogv) {
      errorDe(
        await llamar(createAlicanteMcp(servidorMock(() => respuesta).fetchImpl), 'bulletin_list', {
          bulletin: 'dogv',
        }),
        mensaje,
      );
    }
  });

  it('bulletin_list responde que la web ha cambiado ante formas inesperadas o documentos truncados, sin lista parcial', async () => {
    const casosBoe: [string, string][] = [
      ['no es JSON', '<html><body>otra cosa</body></html>'],
      ['JSON truncado', sumarioBoe.slice(0, Math.floor(sumarioBoe.length / 2))],
      ['status no ok', '{"status":{"code":"500","text":"error"},"data":{"sumario":{}}}'],
      [
        'otra publicación',
        '{"status":{"code":"200","text":"ok"},"data":{"sumario":{"metadatos":{"publicacion":"BORME","fecha_publicacion":"20261014"},"diario":[]}}}',
      ],
      [
        'fecha ilegible',
        '{"status":{"code":"200","text":"ok"},"data":{"sumario":{"metadatos":{"publicacion":"BOE","fecha_publicacion":"no-fecha"},"diario":[]}}}',
      ],
      [
        'sin diario',
        '{"status":{"code":"200","text":"ok"},"data":{"sumario":{"metadatos":{"publicacion":"BOE","fecha_publicacion":"20261014"},"diario":[]}}}',
      ],
      [
        'diario no estructurado',
        '{"status":{"code":"200","text":"ok"},"data":{"sumario":{"metadatos":{"publicacion":"BOE","fecha_publicacion":"20261014"},"diario":"x"}}}',
      ],
      [
        'item sin identificador',
        '{"status":{"code":"200","text":"ok"},"data":{"sumario":{"metadatos":{"publicacion":"BOE","fecha_publicacion":"20261014"},"diario":[{"numero":"255","seccion":[{"codigo":"2B","nombre":"II-B","departamento":[{"codigo":"9525","nombre":"ADMINISTRACIÓN LOCAL","epigrafe":[{"nombre":"Personal funcionario y laboral","item":[{"titulo":"Resolución","url_html":"https://www.boe.es/diario_boe/txt.php?id=X"}]}]}]}]}]}}}',
      ],
      [
        'item sin título',
        '{"status":{"code":"200","text":"ok"},"data":{"sumario":{"metadatos":{"publicacion":"BOE","fecha_publicacion":"20261014"},"diario":[{"numero":"255","seccion":[{"codigo":"2B","nombre":"II-B","departamento":[{"codigo":"9525","nombre":"ADMINISTRACIÓN LOCAL","epigrafe":[{"nombre":"Personal funcionario y laboral","item":[{"identificador":"BOE-A-2026-21368","url_html":"https://www.boe.es/diario_boe/txt.php?id=BOE-A-2026-21368"}]}]}]}]}]}}}',
      ],
      [
        'item sin url_html',
        '{"status":{"code":"200","text":"ok"},"data":{"sumario":{"metadatos":{"publicacion":"BOE","fecha_publicacion":"20261014"},"diario":[{"numero":"255","seccion":[{"codigo":"2B","nombre":"II-B","departamento":[{"codigo":"9525","nombre":"ADMINISTRACIÓN LOCAL","epigrafe":[{"nombre":"Personal funcionario y laboral","item":[{"identificador":"BOE-A-2026-21368","titulo":"Resolución"}]}]}]}]}]}}}',
      ],
    ];
    for (const [nombre, cuerpo] of casosBoe) {
      errorDe(
        await llamar(
          createAlicanteMcp(servidorMock(manejadorBoe(cuerpo)).fetchImpl),
          'bulletin_list',
          {},
        ),
        MENSAJE_CAMBIADO_BOE,
        nombre,
      );
    }

    const catalogosRotos: [string, Respuesta][] = [
      ['no es JSON', { cuerpo: '<html>error</html>' }],
      ['status no ok', { cuerpo: '{"status":{"code":"404","text":"no"},"data":{}}' }],
      ['data no es tabla', { cuerpo: '{"status":{"code":"200","text":"ok"},"data":["9525"]}' }],
      ['tabla vacía', { cuerpo: '{"status":{"code":"200","text":"ok"},"data":{}}' }],
    ];
    for (const [nombre, respuesta] of catalogosRotos) {
      const mock = servidorMock((url) =>
        url === BOE_DEPARTAMENTOS_URL ? respuesta : { cuerpo: sumarioBoe },
      );
      errorDe(
        await llamar(createAlicanteMcp(mock.fetchImpl), 'bulletin_list', {}),
        MENSAJE_CAMBIADO_BOE,
        nombre,
      );
    }

    const casosDogv: [string, string][] = [
      ['no es JSON', '<html>no json</html>'],
      ['JSON truncado', numeroDogv.slice(0, Math.floor(numeroDogv.length / 2))],
      ['documento vacío incompleto', '{"cabecera":null,"disposiciones":[],"fechaSumario":null}'],
      ['sin fechaSumario', '{"cabecera":null,"disposiciones":null}'],
      [
        'cabecera con número cero',
        '{"cabecera":{"numeroDogv":0},"disposiciones":[],"fechaSumario":"10-12-2026"}',
      ],
      [
        'fecha ilegible',
        '{"cabecera":{"numeroDogv":7},"fechaSumario":"10/12/2026","disposiciones":[]}',
      ],
      [
        'disposiciones no estructuradas',
        '{"cabecera":{"numeroDogv":7},"fechaSumario":"10-12-2026","disposiciones":"x"}',
      ],
      [
        'disposición sin título',
        '{"cabecera":{"numeroDogv":7},"fechaSumario":"10-12-2026","disposiciones":[{"codigoInsercion":"2026/1"}]}',
      ],
      [
        'disposición sin codigoInsercion',
        '{"cabecera":{"numeroDogv":7},"fechaSumario":"10-12-2026","disposiciones":[{"titulo":"ANUNCIO"}]}',
      ],
    ];
    for (const [nombre, cuerpo] of casosDogv) {
      errorDe(
        await llamar(
          createAlicanteMcp(servidorMock(() => ({ cuerpo })).fetchImpl),
          'bulletin_list',
          { bulletin: 'dogv' },
        ),
        MENSAJE_CAMBIADO_DOGV,
        nombre,
      );
    }
  });

  it('bulletin_list rechaza argumentos inválidos y el BOP sin tocar la red', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-10T09:00:00Z'));
    const mock = servidorMock(porDefecto);
    const servidor = createAlicanteMcp(mock.fetchImpl);

    errorDe(
      await llamar(servidor, 'bulletin_list', { since: '10-12-2026' }),
      'El argumento «since» "10-12-2026" no es una fecha: usa el formato AAAA-MM-DD.',
    );
    errorDe(
      await llamar(servidor, 'bulletin_list', { since: '2026-02-30' }),
      'El argumento «since» "2026-02-30" no es una fecha: usa el formato AAAA-MM-DD.',
    );
    errorDe(await llamar(servidor, 'bulletin_list', { limit: -1 }), MENSAJE_LIMITE_NEGATIVO);
    errorDe(await llamar(servidor, 'bulletin_list', { since: '2026-12-11' }), MENSAJE_FUTURO);
    errorDe(await llamar(servidor, 'bulletin_list', { bulletin: 'bop' }), MENSAJE_BOP);

    const desconocido = await llamar(servidor, 'bulletin_list', { texto: 'parque' });
    expect(desconocido.isError).toBe(true);
    expect(textoDe(desconocido)).toContain('texto');

    const tipo = await llamar(servidor, 'bulletin_list', { limit: '2' });
    expect(tipo.isError).toBe(true);

    const flotante = await llamar(servidor, 'bulletin_list', { limit: 1.5 });
    expect(flotante.isError).toBe(true);

    const boletinInvalido = await llamar(servidor, 'bulletin_list', { bulletin: 'boletin' });
    expect(boletinInvalido.isError).toBe(true);

    expect(mock.llamadas).toEqual([]);
  });
});
