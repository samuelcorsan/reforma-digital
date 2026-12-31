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
  opciones: { status?: number; cuerpo?: string; sinDatos?: boolean; aireTotal?: number } = {},
) {
  return vi.fn<typeof fetch>(async (input) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (opciones.status !== undefined)
      return new Response(opciones.cuerpo ?? '', { status: opciones.status });
    const select = url.searchParams.get('select');
    if (select) {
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
});
