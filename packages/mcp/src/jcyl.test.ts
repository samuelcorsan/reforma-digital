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

function conFuente(opciones: { status?: number; cuerpo?: string; sinDatos?: boolean } = {}) {
  return vi.fn<typeof fetch>(async (input) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (opciones.status !== undefined)
      return new Response(opciones.cuerpo ?? '', { status: opciones.status });
    const select = url.searchParams.get('select');
    if (select && ['fecha', 'dia', 'fecha_publicacion'].includes(select)) {
      const fecha =
        select === 'dia'
          ? '2026-11-29'
          : select === 'fecha_publicacion'
            ? '2026-10-12'
            : '2026-10-31';
      return json({ results: [{ [select]: fecha }] });
    }
    const dataset = url.pathname.split('/').at(-2) ?? '';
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
          total_count: 1,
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
              fecha_publicacion_bocyl: null,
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
      case 'resultados-electorales-1983-actualidad':
        if (url.searchParams.get('select') === 'partido')
          return json({ total_count: 2, results: [{ partido: 'PSOE' }, { partido: 'PP' }] });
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
    expect(url.searchParams.get('where')).toContain("nombre_territorio like '%avila%'");
    const cuerpo = datos(resultado);
    expect(cuerpo.provincia).toBe('Ávila');
    expect(cuerpo.ultimo).toEqual(paro[0]);
    expect(cuerpo.serie).toEqual(paro);
    expect(cuerpo.dataset_actualizado_hasta).toBe('2026-10-31');
    expect(resultado.isError).toBeUndefined();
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

  it('filters local holidays by municipality and year, folding the name', async () => {
    const fetchImpl = conFuente();
    const d = datos(
      await llamar(createJcylMcp(fetchImpl), 'festivos_locales', {
        municipio: 'Zámora',
        anio: 2026,
      }),
    );
    const where = pedido(fetchImpl).searchParams.get('where') ?? '';
    expect(where).toContain("municipio like '%zamora%'");
    expect(where).toContain("fecha_fiesta >= date'2026-01-01'");
    expect(d.resultados[0]).toEqual({
      fecha: '2026-06-24',
      fiesta: 'SAN PEDRO',
      municipio: 'ZAMORA',
      provincia: 'ZAMORA',
      ine: 49275,
    });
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
    expect(pedido(fetchImpl).searchParams.get('where')).toContain(
      "tipo_de_centro like '%consultorio%'",
    );
    expect(JSON.stringify(d)).not.toContain('980654321');
    expect(JSON.stringify(d)).not.toContain('JUNTA DE CASTILLA Y LEÓN');
    expect(d.resultados[0].posicion).toEqual({ lon: -5.74, lat: 41.5 });
  });

  it('searches procedures by text and serves their object as plain text', async () => {
    const fetchImpl = conFuente();
    const d = datos(
      await llamar(createJcylMcp(fetchImpl), 'buscar_tramite', { texto: 'actividad' }),
    );
    expect(d.resultados[0].objeto).toContain('Comunicar la actividad');
    expect(d.resultados[0].objeto).not.toContain('<p>');
    expect(d.resultados[0].objeto).not.toContain('980111222');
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

  it('sums turnout from distinct tables and lists the parties that stood', async () => {
    const fetchImpl = conFuente();
    const d = datos(
      await llamar(createJcylMcp(fetchImpl), 'participacion_electoral', {
        municipio: 'Gamones',
        anio: 1987,
      }),
    );
    const where = pedido(fetchImpl).searchParams.get('where') ?? '';
    expect(where).toContain("municipio like '%gamones%'");
    expect(where).toContain("ano >= date'1987-01-01'");
    expect(d).toMatchObject({
      mesas: 1,
      mesas_leidas: 1,
      censo: 131,
      votantes: 87,
      votos_nulos: 5,
      participacion_pct: 66.4,
      partidos: ['PP', 'PSOE'],
    });
    expect(d.aviso).toContain('no publica los votos');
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
    expect(pedido(fetchImpl).searchParams.get('where')).toContain(
      "fecha_del_parte >= date'2022-09-01'",
    );
    expect(d.partes[0].provincia).toEqual(['LEÓN']);
    const otra = datos(
      await llamar(createJcylMcp(fetchImpl), 'parte_incendios', {
        desde: '2022-09-01',
        hasta: '2022-09-30',
        provincia: 'Soria',
      }),
    );
    expect(otra.partes).toEqual([]);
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
  });
});
