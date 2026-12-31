// @vitest-environment node
// Sin red: recortes anónimos de las respuestas del portal de datos abiertos de la Junta. No hay
// teléfonos ni nombres de particulares en las fixtures.
import { describe, expect, it, vi } from 'vitest';
import { createJcylMcp } from './jcyl';

async function llamar(
  server: ReturnType<typeof createJcylMcp>,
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
  return JSON.parse(payload).result as {
    isError?: boolean;
    content: { text: string }[];
  };
}

const datos = (r: { content: { text: string }[] }) => JSON.parse(r.content[0]?.text ?? '');

const json = (body: unknown) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });

// La consulta pide `order_by=fecha desc`: el primero es el último dato.
const paro = [
  { fecha: '2026-10-31', total: 8472, mujer: 5106, varon: 3366 },
  { fecha: '2026-09-30', total: 8200, mujer: 4900, varon: 3300 },
];
const oferta = {
  titulo: 'COCINEROS, EN GENERAL',
  provincia: 'Palencia',
  fecha_publicacion: '2026-10-12',
  descripcion:
    '<p>Atención al cliente. Teléfono; 626045206 Y 979780013 (PREGUNTAR POR MARIO J.)</p>',
  identificador: '1285689059800',
  enlace_al_contenido: 'https://datosabiertos.jcyl.es/web/jcyl/Empleo/es/oferta',
};

function conFuente(
  opciones: {
    status?: number;
    cuerpo?: string;
    sinDatos?: boolean;
    aireTotal?: number;
    festivosVacio?: boolean;
    festivosDoninos?: boolean;
    participacionMunicipios?: string[];
    participacionTotal?: number;
  } = {},
) {
  return vi.fn<typeof fetch>(async (input) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (opciones.status !== undefined)
      return new Response(opciones.cuerpo ?? '', { status: opciones.status });
    const dataset = url.pathname.split('/').at(-2) ?? '';
    if (!url.pathname.endsWith('/records')) {
      const id = url.pathname.split('/').at(-1);
      const modified =
        id === 'incidencias-en-la-red-de-carreteras-titularidad-de-la-junta-de-castilla-y-leon'
          ? '2026-12-15T03:02:12+00:00'
          : id === 'informacion-polinica-actual'
            ? '2026-11-21T07:12:18+00:00'
            : '2026-12-30T00:00:00+00:00';
      return json({ metas: { default: { modified } } });
    }
    const select = url.searchParams.get('select');
    if (
      select &&
      ['fecha', 'dia', 'fecha_publicacion', 'fecha_fiesta', 'fecha_del_parte'].includes(
        select,
      )
    ) {
      const fecha =
        select === 'dia'
          ? '2026-11-29'
          : select === 'fecha_publicacion'
            ? '2026-10-12'
            : select === 'fecha_fiesta'
              ? '2026-12-31'
              : select === 'fecha_del_parte'
                ? '2026-10-12'
                : select === 'fecha' && dataset === 'informacion-polinica-actual'
                  ? '2026-11-20'
                  : '2026-10-31';
      return json({ results: [{ [select]: fecha }] });
    }
    if (opciones.sinDatos) return json({ total_count: 0, results: [] });
    switch (dataset) {
      case 'paro-provincias':
        return json({ total_count: 2, results: paro });
      case 'afiliacion-media-a-la-seguridad-social-en-las-provincias-de-castilla-y-leon':
        return json({ total_count: 1, results: [{ fecha: '2026-10-31', total: 174720 }] });
      case 'contratos-realizados-en-las-provincias-de-castilla-y-leon':
        return json({
          total_count: 1,
          results: [{ fecha: '2026-10-31', total: 8994, indefinido: 3466, temporal: 5528 }],
        });
      case 'calidad-del-aire-del-dia-en-curso':
        return json({
          total_count: opciones.aireTotal ?? 1,
          results: [
            {
              dia: '2026-11-29',
              hora: '00:00',
              nombreprovincia: 'Burgos',
              nombreestacion: 'Aranda de Duero 2',
              contaminantes: 'O3 (ug/m3)',
              valor: 53,
            },
          ],
        });
      case 'ofertas-de-empleo':
        return json({ total_count: 1, results: [oferta] });
      case 'fiestas-locales-calendario-de-fiestas-de-caracter-local':
        if (opciones.festivosVacio) return json({ total_count: 0, results: [] });
        if (opciones.festivosDoninos)
          return json({
            total_count: 2,
            results: [
              {
                provincia: 'SALAMANCA',
                municipio: 'DOÑINOS DE SALAMANCA',
                fecha_fiesta: '2026-04-25',
                nombre_fiesta: 'SAN MARCOS',
                ine: 37124,
              },
              {
                provincia: 'SALAMANCA',
                municipio: 'DOÑINOS DE SALAMANCA',
                fecha_fiesta: '2026-08-08',
                nombre_fiesta: 'SANTO DOMINGO',
                ine: 37124,
              },
            ],
          });
        return json({
          total_count: 1,
          results: [
            {
              provincia: 'ZAMORA',
              municipio: 'ZAMORA',
              fecha_fiesta: '2026-06-24',
              nombre_fiesta: 'SAN PEDRO',
              ine: 49275,
            },
          ],
        });
      case 'registro-de-establecimientos-farmaceuticos-de-castilla-y-leon':
        return json({
          total_count: 1,
          results: [
            {
              num_reg: '49-E1-00001',
              nombre_comercial: 'GARCÍA PÉREZ, MARÍA',
              telefono: 980123456,
              calle: 'CALLE SANTA CLARA',
              numero: '3',
              provincia: 'ZAMORA',
              localidad: 'ZAMORA',
              municipio: 'ZAMORA',
              codigo_postal: '49001',
            },
          ],
        });
      case 'registro-de-centros-sanitarios-de-castilla-y-leon':
        return json({
          total_count: 1,
          results: [
            {
              nombre_del_centro: 'CENTRO DE SALUD SANTA CLARA',
              no_de_registro: '49-C1-0001',
              direccion: 'CALLE SANTA CLARA, 3',
              codigo_postal: '49001',
              localidad: 'ZAMORA',
              provincia: 'ZAMORA',
              telefono: 980654321,
              fax: '0',
              tipo_de_centro: 'CONSULTORIO',
              finalidad_asistencial: 'ATENCIÓN PRIMARIA',
              titularidad: 'JUNTA DE CASTILLA Y LEÓN',
              dependencia_funcional: 'GERENCIA REGIONAL DE SALUD',
              posicion: { lon: -5.74, lat: 41.5 },
            },
          ],
        });
      case 'tramites':
        return json({
          total_count: 1,
          results: [
            {
              titulo: 'Comunicación previa de actividad',
              tipo: null,
              tematica: 'Gestión de residuos',
              tipo_tramite_electronico: 'Comunicaciones',
              etapa_vital: null,
              destinatario_tramite: 'Empresas y autónomos',
              materia_tramite: 'Medio Ambiente',
              fecha_publicacion_bocyl: 20260304,
              objeto: '<p>Comunicar la actividad. Teléfono; 980111222.</p>',
            },
          ],
        });
      case 'oficinas-de-informacion-y-registro-de-la-junta-de-castilla-y-leon':
        return json({
          total_count: 1,
          results: [
            {
              nombre_del_organismo: 'Oficina de Registro de Zamora',
              datos_personales: 'Juan Ejemplo',
              telefono: '980 123 456',
              e_mail: 'persona@jcyl.es',
              calle: 'Plaza de la Constitución, 1',
              codigo_postal: '49001',
              localidad: 'Zamora',
              directorio_superior: 'Oficinas de registro de Zamora',
              identificador: '1203344307865',
              actualizacion_metadatos: '2022-09-14',
              enlace_al_contenido:
                'https://www.jcyl.es/web/jcyl/Portada/es/Plantilla100Detalle/1246',
            },
          ],
        });
      case 'resultados-electorales-1983-actualidad': {
        if (select === 'municipio') {
          const municipios = opciones.participacionMunicipios ?? ['GAMONES'];
          return json({
            total_count: municipios.length,
            results: municipios.map((municipio) => ({ municipio })),
          });
        }
        if (select?.startsWith('partido'))
          return json({
            total_count: 2,
            results: [
              { partido: 'PSOE', 'sum(no_votos)': 100 },
              { partido: 'PP', 'sum(no_votos)': 250 },
            ],
          });
        if (opciones.participacionTotal !== undefined) {
          const total = opciones.participacionTotal;
          const offset = Number(url.searchParams.get('offset') ?? 0);
          const limit = Number(url.searchParams.get('limit') ?? 100);
          const results = Array.from(
            { length: Math.max(0, Math.min(limit, total - offset)) },
            (_, i) => ({
              codigo_de_mesa: `49-088-1-${String(offset + i).padStart(4, '0')}-A`,
              censo: 100,
              total_votantes: 50,
              votos_nulos: 0,
              votos_blanco: 0,
            }),
          );
          return json({ total_count: results.length, results });
        }
        return json({
          total_count: 1,
          results: [
            {
              codigo_de_mesa: '49-088-1-0001-A',
              censo: 131,
              total_votantes: 87,
              votos_nulos: 5,
              votos_blanco: 0,
            },
          ],
        });
      }
      case 'incidencias-en-la-red-de-carreteras-titularidad-de-la-junta-de-castilla-y-leon':
        return json({
          total_count: 1,
          results: [
            {
              provincia: 'Burgos',
              via: 'BU-561',
              pkinicio: 18,
              pkfin: 20.2,
              tramo: 'DE VILLARCAYO A SANTELICES',
              tipo: 'Precaución',
              causa: 'Obras',
              calzada: 'Única',
              rutaalt: null,
              observaciones: '--',
              fechaalta: '2026-03-27T10:17:56+00:00',
              masinfo: 'https://servicios.jcyl.es/invipublicafrontend/index.html?numInci=240240',
              numincidencia: 240240,
              fechamodificacion: null,
            },
          ],
        });
      case 'incendios-forestales':
        if ((url.searchParams.get('where') ?? '').includes("provincia like 'soria'"))
          return json({ total_count: 0, results: [] });
        return json({
          total_count: 1,
          results: [
            {
              fecha_del_parte: '2022-09-14',
              hora_del_parte: '10:00',
              provincia: ['LEÓN'],
              causa_probable: 'RAYOS',
              termino_municipal: 'BOISAN(LUCILLO)',
              nivel: '0',
              fecha_de_inicio: '2022-08-23',
              hora_de_inicio: '18:40',
              medios_de_extincion: null,
              situacion_actual: 'EXTINGUIDO',
              tipo_y_has_de_superficie_afectada: 'MATORRAL:414,30 HA.;',
              fecha_extinguido: '2022-09-13',
              hora_extinguido: '20:00',
              nivel_maximo_alcanzado: '2',
              posicion: { lon: -6.303396, lat: 42.409487 },
            },
          ],
        });
      case 'informacion-polinica-actual':
        return json({
          total_count: 1,
          results: [
            {
              fecha: '2026-11-20',
              ano: '2026',
              semana: 46,
              estaciones: 'ÁVILA',
              tipos_polinicos: 'Urticaceae (ORTIGA)',
              precedentes_ultimos_dias: 'BAJO',
              prevision_proximos_dias: 'BAJO',
            },
          ],
        });
      default:
        throw new Error(`Dataset inesperado: ${dataset}`);
    }
  });
}

const pedido = (fetchImpl: ReturnType<typeof conFuente>) => {
  const llamada = fetchImpl.mock.calls[0]?.[0];
  if (!llamada) throw new Error('Se esperaba una petición.');
  return new URL(llamada instanceof Request ? llamada.url : llamada);
};

describe('servidor MCP de datos abiertos de Castilla y León', () => {
  it('devuelve la serie de paro ordenada con su último dato y la frescura', async () => {
    const fetchImpl = conFuente();
    const resultado = await llamar(createJcylMcp(fetchImpl), 'paro_provincia', {
      provincia: 'Ávila',
    });
    const url = pedido(fetchImpl);
    expect(url.searchParams.get('where')).toContain("codigo_territorio='05'");
    expect(url.searchParams.get('where')).not.toContain('nombre_territorio');
    const cuerpo = datos(resultado);
    expect(cuerpo.provincia).toBe('Ávila');
    expect(cuerpo.codigo_territorio).toBe('05');
    expect(cuerpo.ultimo).toEqual(paro[0]);
    expect(cuerpo.serie).toEqual(paro);
    expect(cuerpo.dataset_actualizado_hasta).toBe('2026-10-31');
    expect(resultado.isError).toBeUndefined();
  });

  it('distingue León de Castilla y León y rechaza territorios desconocidos', async () => {
    const fetchImpl = conFuente();
    const cuerpo = datos(
      await llamar(createJcylMcp(fetchImpl), 'afiliacion_provincia', { provincia: 'León' }),
    );
    const url = pedido(fetchImpl);
    expect(url.searchParams.get('where')).toBe("codigo_territorio='24'");
    expect(cuerpo.provincia).toBe('León');
    const region = datos(
      await llamar(createJcylMcp(conFuente()), 'paro_provincia', {
        provincia: 'Castilla y León',
      }),
    );
    expect(region.provincia).toBe('Castilla y León');
    const fetchMalo = conFuente();
    const malo = await llamar(createJcylMcp(fetchMalo), 'paro_provincia', {
      provincia: 'Madrid',
    });
    expect(malo.isError).toBe(true);
    expect(malo.content[0]?.text).toContain('Territorio no reconocido');
    expect(fetchMalo).not.toHaveBeenCalled();
  });

  it('pagina la serie en páginas de 100 hasta leer todos los registros', async () => {
    const filas = Array.from({ length: 250 }, (_, i) => ({
      fecha: `20${String(20 + Math.floor((249 - i) / 12)).padStart(2, '0')}-${String(12 - ((249 - i) % 12)).padStart(2, '0')}-01`,
      total: 1000 + i,
      mujer: 500,
      varon: 500,
    }));
    const offsets: number[] = [];
    const fetchImpl = vi.fn<typeof fetch>(async (input) => {
      const url = new URL(input instanceof Request ? input.url : input);
      if (url.searchParams.get('select')) return json({ results: [{ fecha: '2026-10-31' }] });
      const offset = Number(url.searchParams.get('offset') ?? 0);
      offsets.push(offset);
      expect(url.searchParams.get('limit')).toBe('100');
      return json({ total_count: 250, results: filas.slice(offset, offset + 100) });
    });
    const cuerpo = datos(
      await llamar(createJcylMcp(fetchImpl), 'paro_provincia', { provincia: 'Zamora' }),
    );
    expect(offsets).toEqual([0, 100, 200]);
    expect(cuerpo.serie).toHaveLength(250);
    expect(cuerpo.aviso).toBeUndefined();
  });

  it('no inventa un cero cuando el periodo no tiene registro', async () => {
    const fetchImpl = conFuente({ sinDatos: true });
    const cuerpo = datos(
      await llamar(createJcylMcp(fetchImpl), 'afiliacion_provincia', {
        provincia: 'Zamora',
        desde: '2019-01-01',
        hasta: '2019-01-31',
      }),
    );
    expect(cuerpo.ultimo).toBeNull();
    expect(cuerpo.serie).toEqual([]);
    expect(cuerpo.nota).toContain('no se devuelve un cero en su lugar');
  });

  it('rechaza un rango de fechas invertido', async () => {
    const fetchImpl = conFuente();
    const resultado = await llamar(createJcylMcp(fetchImpl), 'contratos_provincia', {
      provincia: 'León',
      desde: '2026-10-01',
      hasta: '2026-09-01',
    });
    expect(resultado.isError).toBe(true);
    expect(resultado.content[0]?.text).toContain('anterior o igual');
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('filtra las mediciones del aire por provincia', async () => {
    const fetchImpl = conFuente();
    const cuerpo = datos(
      await llamar(createJcylMcp(fetchImpl), 'aire_hoy', { provincia: 'Burgos' }),
    );
    const url = pedido(fetchImpl);
    expect(url.searchParams.get('where')).toContain("nombreprovincia like '%burgos%'");
    expect(cuerpo.mediciones[0].contaminantes).toBe('O3 (ug/m3)');
    expect(cuerpo.dataset_actualizado_hasta).toBe('2026-11-29');
    expect(cuerpo.total).toBe(1);
    expect(cuerpo.aviso).toBeUndefined();
  });

  it('da el total real del aire y avisa si la lista llega cortada', async () => {
    const cuerpo = datos(
      await llamar(createJcylMcp(conFuente({ aireTotal: 400 })), 'aire_hoy', {
        provincia: 'León',
      }),
    );
    expect(cuerpo.total).toBe(400);
    expect(cuerpo.mostradas).toBe(1);
    expect(cuerpo.aviso).toContain('400');
    expect(cuerpo.aviso).toContain('afina');
  });

  it('limpia las ofertas de HTML y teléfonos y valida el enlace', async () => {
    const fetchImpl = conFuente();
    const cuerpo = datos(
      await llamar(createJcylMcp(fetchImpl), 'buscar_ofertas_empleo', {
        q: 'cocineros',
        provincia: 'Palencia',
      }),
    );
    expect(cuerpo.ofertas[0].descripcion).not.toContain('<p>');
    expect(cuerpo.ofertas[0].descripcion).not.toContain('626045206');
    expect(cuerpo.ofertas[0].enlace).toBe(
      'https://datosabiertos.jcyl.es/web/jcyl/Empleo/es/oferta',
    );
  });

  it('acepta los enlaces de empleo.jcyl.es y descarta hosts ajenos', async () => {
    for (const [enlace, esperado] of [
      [
        'https://empleo.jcyl.es/web/jcyl/Empleo/es/Plantilla100Detalle/1284216458054/OfertasEmpleo/1285710563448/Empleo',
        'https://empleo.jcyl.es/web/jcyl/Empleo/es/Plantilla100Detalle/1284216458054/OfertasEmpleo/1285710563448/Empleo',
      ],
      ['https://empleo.jcyl.es.ejemplo.org/oferta', null],
    ] as const) {
      const fetchImpl = conFuente();
      fetchImpl.mockImplementation(async (input) => {
        const url = new URL(input instanceof Request ? input.url : input);
        if (url.searchParams.get('select'))
          return json({ results: [{ fecha_publicacion: '2026-10-12' }] });
        return json({
          total_count: 1,
          results: [{ ...oferta, enlace_al_contenido: enlace }],
        });
      });
      const cuerpo = datos(
        await llamar(createJcylMcp(fetchImpl), 'buscar_ofertas_empleo', { q: 'cocineros' }),
      );
      expect(cuerpo.ofertas[0].enlace).toBe(esperado);
    }
  });

  it('no deja que comillas ni comodines rompan la consulta', async () => {
    const fetchImpl = conFuente();
    await llamar(createJcylMcp(fetchImpl), 'buscar_ofertas_empleo', {
      q: "cocineros' OR 1=1 --",
    });
    const where = pedido(fetchImpl).searchParams.get('where') ?? '';
    // La comilla de la entrada desaparece: cada término queda como un literal entrecomillado.
    expect(where).not.toContain("cocineros'");
    expect(where).not.toContain("' OR");
    expect(where).toContain("titulo like '%cocineros%'");
    expect((where.match(/'/g) ?? []).length % 2).toBe(0);
  });

  it('exige un filtro para buscar ofertas', async () => {
    const fetchImpl = conFuente();
    const resultado = await llamar(createJcylMcp(fetchImpl), 'buscar_ofertas_empleo', {});
    expect(resultado.isError).toBe(true);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('reutiliza la respuesta en una segunda llamada idéntica', async () => {
    const fetchImpl = conFuente();
    const servidor = createJcylMcp(fetchImpl);
    await llamar(servidor, 'paro_provincia', { provincia: 'Ávila' });
    await llamar(servidor, 'paro_provincia', { provincia: 'Ávila' });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('devuelve un error claro si la fuente no responde o limita las consultas', async () => {
    const caida = await llamar(createJcylMcp(conFuente({ status: 500 })), 'paro_provincia', {
      provincia: 'Ávila',
    });
    expect(caida.content[0]?.text).toContain('La fuente respondió 500.');
    const limite = await llamar(createJcylMcp(conFuente({ status: 429 })), 'aire_hoy', {});
    expect(limite.content[0]?.text).toContain('Demasiadas consultas seguidas');
  });

  it('no presenta una respuesta ilegible como datos', async () => {
    const fetchImpl = conFuente({ status: 200, cuerpo: '{"otra":"cosa"}' });
    const resultado = await llamar(createJcylMcp(fetchImpl), 'paro_provincia', {
      provincia: 'Ávila',
    });
    expect(resultado.isError).toBe(true);
    expect(resultado.content[0]?.text).toContain('no se puede leer');
  });

  it('filters local holidays by exact municipality and year', async () => {
    const fetchImpl = conFuente();
    const d = datos(
      await llamar(createJcylMcp(fetchImpl), 'festivos_locales', {
        municipio: 'Zámora',
        anio: 2026,
      }),
    );
    const where =
      fetchImpl.mock.calls
        .map((c) => new URL(c[0] instanceof Request ? c[0].url : c[0]))
        .find((u) => (u.searchParams.get('where') ?? '').includes('fecha_fiesta'))
        ?.searchParams.get('where') ?? '';
    expect(where).toContain("municipio like 'zamora'");
    expect(where).toContain("fecha_fiesta >= date'2026-01-01'");
    expect(d.calendario_actualizado_hasta).toBe('2026-12-31');
    expect(d.resultados[0]).toEqual({
      fecha: '2026-06-24',
      fiesta: 'SAN PEDRO',
      municipio: 'ZAMORA',
      provincia: 'ZAMORA',
      ine: 49275,
    });
  });

  it('does not return another municipality when the exact one has no rows', async () => {
    const fetchImpl = conFuente({ festivosDoninos: true });
    const d = datos(
      await llamar(createJcylMcp(fetchImpl), 'festivos_locales', {
        municipio: 'Salamanca',
        anio: 2026,
      }),
    );
    const where =
      fetchImpl.mock.calls
        .map((c) => new URL(c[0] instanceof Request ? c[0].url : c[0]))
        .find((u) => (u.searchParams.get('where') ?? '').includes('fecha_fiesta'))
        ?.searchParams.get('where') ?? '';
    expect(where).toContain("municipio like 'salamanca'");
    expect(d.total).toBe(0);
    expect(d.resultados).toEqual([]);
    expect(d.nota).toContain('Salamanca');
    expect(d.nota).toContain('No consta');
    expect(d.nota).toContain('2026-12-31');
  });

  it('explains that the calendar is not published yet for a future year', async () => {
    const d = datos(
      await llamar(createJcylMcp(conFuente({ festivosVacio: true })), 'festivos_locales', {
        anio: 2027,
      }),
    );
    expect(d.total).toBe(0);
    expect(d.calendario_actualizado_hasta).toBe('2026-12-31');
    expect(d.nota).toContain('2027');
    expect(d.nota).toContain('2026-12-31');
  });

  it('never returns the pharmacist name or phone', async () => {
    const d = datos(
      await llamar(createJcylMcp(conFuente()), 'buscar_farmacias', { municipio: 'Zamora' }),
    );
    expect(d.resultados[0]).toEqual({
      num_reg: '49-E1-00001',
      calle: 'CALLE SANTA CLARA',
      numero: '3',
      codigo_postal: '49001',
      localidad: 'ZAMORA',
      municipio: 'ZAMORA',
      provincia: 'ZAMORA',
    });
    expect(JSON.stringify(d)).not.toContain('GARCÍA PÉREZ');
    expect(JSON.stringify(d)).not.toContain('980123456');
  });

  it('never returns the health centre phone, fax or ownership', async () => {
    const fetchImpl = conFuente();
    const d = datos(
      await llamar(createJcylMcp(fetchImpl), 'buscar_centro_sanitario', {
        provincia: 'Zamora',
        tipo: 'consultorio',
      }),
    );
    const where = pedido(fetchImpl).searchParams.get('where') ?? '';
    expect(where).toContain("tipo_de_centro like '%consultorio%'");
    expect(where).toContain("tipo_de_centro like '%consultorios%'");
    expect(JSON.stringify(d)).not.toContain('980654321');
    expect(JSON.stringify(d)).not.toContain('JUNTA DE CASTILLA Y LEÓN');
    expect(d.resultados[0].posicion).toEqual({ lon: -5.74, lat: 41.5 });
  });

  it('filters health centres by localidad and covers the plural of the type', async () => {
    const fetchImpl = conFuente();
    await llamar(createJcylMcp(fetchImpl), 'buscar_centro_sanitario', {
      municipio: 'Zamora',
      tipo: 'hospital',
    });
    const where = pedido(fetchImpl).searchParams.get('where') ?? '';
    expect(where).toContain("localidad like '%zamora%'");
    expect(where).not.toContain('municipio');
    expect(where).toContain("tipo_de_centro like '%hospital%'");
    expect(where).toContain("tipo_de_centro like '%hospitales%'");
  });

  it('searches procedures by text and serves their object as plain text', async () => {
    const fetchImpl = conFuente();
    const d = datos(
      await llamar(createJcylMcp(fetchImpl), 'buscar_tramite', { texto: 'actividad' }),
    );
    expect(d.resultados[0].objeto).toContain('Comunicar la actividad');
    expect(d.resultados[0].objeto).not.toContain('<p>');
    expect(d.resultados[0].objeto).not.toContain('980111222');
    expect(d.resultados[0].fecha_publicacion_bocyl).toBe('2026-03-04');
    const vacio = await llamar(createJcylMcp(fetchImpl), 'buscar_tramite', {});
    expect(vacio.isError).toBe(true);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('lists registry offices without phones or emails and validates their link', async () => {
    const d = datos(
      await llamar(createJcylMcp(conFuente()), 'oficinas_de_registro', { texto: 'registro' }),
    );
    expect(JSON.stringify(d)).not.toContain('980 123 456');
    expect(JSON.stringify(d)).not.toContain('persona@jcyl.es');
    expect(JSON.stringify(d)).not.toContain('Juan Ejemplo');
    expect(d.resultados[0].enlace_al_contenido).toBe(
      'https://www.jcyl.es/web/jcyl/Portada/es/Plantilla100Detalle/1246',
    );
  });

  it('sums turnout from distinct tables and lists the parties with their votes', async () => {
    const fetchImpl = conFuente();
    const d = datos(
      await llamar(createJcylMcp(fetchImpl), 'participacion_electoral', {
        municipio: 'Gamones',
        anio: 1987,
      }),
    );
    const urls = fetchImpl.mock.calls.map(
      (c) => new URL(c[0] instanceof Request ? c[0].url : c[0]),
    );
    const mesasUrl = urls.find((u) =>
      (u.searchParams.get('select') ?? '').includes('codigo_de_mesa'),
    );
    const where = mesasUrl?.searchParams.get('where') ?? '';
    expect(where).toContain("municipio='GAMONES'");
    expect(where).toContain("ano >= date'1987-01-01'");
    expect(d).toMatchObject({
      mesas: 1,
      mesas_leidas: 1,
      censo: 131,
      votantes: 87,
      votos_nulos: 5,
      participacion_pct: 66.4,
      partidos: ['PP', 'PSOE'],
      votos_por_partido: [
        { partido: 'PP', votos: 250 },
        { partido: 'PSOE', votos: 100 },
      ],
    });
    expect(d.aviso).toBeUndefined();
  });

  it('requires the year so elections from different convocatorias are not mixed', async () => {
    const fetchImpl = conFuente();
    const r = await llamar(createJcylMcp(fetchImpl), 'participacion_electoral', {
      municipio: 'Gamones',
    });
    expect(r.isError).toBe(true);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('uses the exact municipality name and returns candidates when there is no match', async () => {
    const fetchImpl = conFuente({
      participacionMunicipios: [
        'ÁVILA',
        'El Barco de Ávila',
        'FLORES DE ÁVILA',
        'Residentes ausentes-Ávila',
        'Ávila',
      ],
    });
    const d = datos(
      await llamar(createJcylMcp(fetchImpl), 'participacion_electoral', {
        municipio: 'Avila',
        anio: 2026,
      }),
    );
    const urls = fetchImpl.mock.calls.map(
      (c) => new URL(c[0] instanceof Request ? c[0].url : c[0]),
    );
    const mesasUrl = urls.find((u) =>
      (u.searchParams.get('select') ?? '').includes('codigo_de_mesa'),
    );
    const where = mesasUrl?.searchParams.get('where') ?? '';
    expect(where).toContain("municipio='ÁVILA'");
    expect(where).toContain("municipio='Ávila'");
    expect(where).not.toContain('El Barco');
    expect(where).not.toContain('Residentes');
    expect(d.municipio).toBe('ÁVILA');

    const sinExacto = datos(
      await llamar(
        createJcylMcp(conFuente({ participacionMunicipios: ['El Barco de Ávila'] })),
        'participacion_electoral',
        { municipio: 'Ávila', anio: 2026 },
      ),
    );
    expect(sinExacto.candidatos).toEqual(['El Barco de Ávila']);
    expect(sinExacto.nota).toContain('candidatos');
  });

  it('paginates all tables and warns when the read limit leaves mesas out', async () => {
    const completo = datos(
      await llamar(
        createJcylMcp(conFuente({ participacionTotal: 250 })),
        'participacion_electoral',
        { municipio: 'Gamones', anio: 1987 },
      ),
    );
    expect(completo.mesas).toBe(250);
    expect(completo.censo).toBe(25000);
    expect(completo.nota).toBeUndefined();

    const parcial = datos(
      await llamar(
        createJcylMcp(conFuente({ participacionTotal: 250 })),
        'participacion_electoral',
        { municipio: 'Gamones', anio: 1987, limite_mesas: 100 },
      ),
    );
    expect(parcial.mesas).toBe(100);
    expect(parcial.nota).toContain('parcial');
    expect(parcial.nota).toContain('100');
  });

  it('returns road incidents with a validated official link', async () => {
    const fetchImpl = conFuente();
    const d = datos(
      await llamar(createJcylMcp(fetchImpl), 'incidencias_carreteras', { provincia: 'Burgos' }),
    );
    expect(pedido(fetchImpl).searchParams.get('where')).toContain("provincia like '%burgos%'");
    expect(d.resultados[0].masinfo).toBe(
      'https://servicios.jcyl.es/invipublicafrontend/index.html?numInci=240240',
    );
    expect(d.fecha_carga).toBe('2026-12-15');
    expect(d.aviso).toContain('2026-12-15');
  });

  it('filters forest fire reports by date range and province', async () => {
    const fetchImpl = conFuente();
    const d = datos(
      await llamar(createJcylMcp(fetchImpl), 'parte_incendios', {
        desde: '2022-09-01',
        hasta: '2022-09-30',
        provincia: 'León',
      }),
    );
    const where = pedido(fetchImpl).searchParams.get('where') ?? '';
    expect(where).toContain("fecha_del_parte >= date'2022-09-01'");
    expect(where).toContain("provincia like 'leon'");
    expect(d.partes[0].provincia).toEqual(['LEÓN']);
    expect(d.ultimo_parte).toBe('2026-10-12');
    const otra = datos(
      await llamar(createJcylMcp(fetchImpl), 'parte_incendios', {
        desde: '2022-09-01',
        hasta: '2022-09-30',
        provincia: 'Soria',
      }),
    );
    expect(otra.partes).toEqual([]);
    const fuera = datos(
      await llamar(createJcylMcp(fetchImpl), 'parte_incendios', {
        desde: '2026-12-01',
        hasta: '2026-12-31',
        provincia: 'Soria',
      }),
    );
    expect(fuera.partes).toEqual([]);
    expect(fuera.aviso).toContain('fuera de la campaña');
    expect(fuera.aviso).toContain('2026-10-12');
    const mal = await llamar(createJcylMcp(fetchImpl), 'parte_incendios', {
      desde: '2022-10-01',
      hasta: '2022-09-01',
    });
    expect(mal.isError).toBe(true);
  });

  it('reads the current pollen information by station', async () => {
    const fetchImpl = conFuente();
    const d = datos(await llamar(createJcylMcp(fetchImpl), 'polen_hoy', { estaciones: 'Ávila' }));
    expect(pedido(fetchImpl).searchParams.get('where')).toContain("estaciones like '%avila%'");
    expect(d.resultados[0]).toMatchObject({
      estaciones: 'ÁVILA',
      tipos_polinicos: 'Urticaceae (ORTIGA)',
    });
    expect(d.fecha_datos).toBe('2026-11-20');
    expect(d.fecha_carga).toBe('2026-11-21');
    expect(d.aviso).toContain('desactualizados');
    expect(d.aviso).toContain('2026-11-20');
  });
});
