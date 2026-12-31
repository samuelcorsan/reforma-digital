// @vitest-environment node
// BON sin red: recorte de la página real de sumario del n.º 246 de 2026, con sus clases y enlaces,
// y captura real del portal para un número inexistente (2026/300, 30/12/2026).
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { createBonMcp } from './bon';

const sinResultados = readFileSync(
  new URL('../fixtures/bon-sin-resultados.html', import.meta.url),
  'utf8',
);

async function llamar(
  server: ReturnType<typeof createBonMcp>,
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
  const body = JSON.parse(payload) as {
    result: { isError?: boolean; content: { text: string }[] };
  };
  return body.result;
}

const datos = (r: { content: { text: string }[] }) => {
  const contenido = r.content[0];
  if (!contenido) throw new Error('La respuesta no trae contenido.');
  return JSON.parse(contenido.text);
};

const sumario = (numero: number, fechaTxt: string, extra = '') => `
<html><body><p>BOLETÍN Nº ${numero} - ${fechaTxt}</p>
<p class="hd r-hn3 b-sumario">Sumario</p>
<p class="hd r-hn3 b-ambito"> 1. Comunidad Foral de Navarra </p>
<p class="hd r-hn4 b-seccion"> 1.1. Disposiciones Generales </p>
<p class="hd r-hn5 b-subseccion"> 1.1.2. Decretos Forales </p>
<p><a href="https://bon.navarra.es/es/anuncio/-/texto/2026/${numero}/0" title="DECRETO FORAL 71/2026, de estructura orgánica">DECRETO FORAL 71/2026</a></p>
<p><a href="https://bon.navarra.es/es/anuncio/-/texto/2026/${numero}/1" title="Orden foral de becas">Orden foral de becas</a></p>
<p><a href="https://ejemplo.es/anuncio/-/texto/2026/${numero}/2" title="Enlace ajeno">Fuera</a></p>
${extra}
</body></html>`;

function conBon(
  opciones: {
    status?: number;
    porNumero?: Record<number, string>;
    ultimo?: number;
    dias?: number;
  } = {},
) {
  const ultimo = opciones.ultimo ?? 246;
  const dias = opciones.dias ?? 342;
  const porDefecto: Record<number, string> = {
    1: sumario(1, '2 de enero de 2026'),
    100: sumario(100, '15 de mayo de 2026'),
    246: sumario(246, '10 de diciembre de 2026'),
  };
  const paginas = { ...porDefecto, ...opciones.porNumero };
  return vi.fn<typeof fetch>(async (input) => {
    if (typeof input !== 'string') throw new Error('Se esperaba una petición como cadena.');
    if (opciones.status !== undefined) return new Response(null, { status: opciones.status });
    const numero = Number(new URL(input).pathname.split('/').at(-1));
    const html = paginas[numero];
    if (html) return new Response(html);
    // Como en el portal real: los números hasta el último existen con fechas crecientes y, por
    // encima, responde 200 con «No se han encontrado resultados» y sin sumario.
    return new Response(
      numero <= ultimo ? sumario(numero, fechaDeNumero(numero, ultimo, dias)) : sinResultados,
    );
  });
}

const MESES_ES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];
const fechaDeNumero = (numero: number, ultimo = 246, dias = 342) => {
  const d = new Date(
    Date.UTC(2026, 0, 2) + Math.round(((numero - 1) * dias) / (ultimo - 1)) * 86_400_000,
  );
  return `${d.getUTCDate()} de ${MESES_ES[d.getUTCMonth()]} de 2026`;
};

describe('BON (Navarra)', () => {
  it('lee el sumario de un número con ámbito, sección y enlaces', async () => {
    const r = await llamar(createBonMcp(conBon()), 'sumario_bon', { anio: 2026, numero: 246 });
    expect(r.isError).toBeUndefined();
    const d = datos(r);
    expect(d).toMatchObject({ anio: 2026, numero: 246, fecha: '2026-12-10', total: 2 });
    expect(d.anuncios[0]).toEqual({
      indice: 0,
      titulo: 'DECRETO FORAL 71/2026, de estructura orgánica',
      ambito: '1. Comunidad Foral de Navarra',
      seccion: '1.1. Disposiciones Generales',
      subseccion: '1.1.2. Decretos Forales',
      url: 'https://bon.navarra.es/es/anuncio/-/texto/2026/246/0',
    });
    expect(r.content[1]?.text).toContain('Fuente original: Boletín Oficial de Navarra');
  });

  it('dice que un número no consta con la respuesta real del portal', async () => {
    const r = await llamar(createBonMcp(conBon()), 'sumario_bon', { anio: 2026, numero: 300 });
    expect(r).toMatchObject({
      isError: true,
      content: [{ text: 'No consta el boletín n.º 300 de 2026.' }],
    });
  });

  it('dice que un número no consta si la cabecera no es la pedida', async () => {
    const r = await llamar(
      createBonMcp(conBon({ porNumero: { 999: sumario(246, '10 de diciembre de 2026') } })),
      'sumario_bon',
      { anio: 2026, numero: 999 },
    );
    expect(r).toMatchObject({
      isError: true,
      content: [{ text: 'No consta el boletín n.º 999 de 2026.' }],
    });
  });

  it('encuentra el número de una fecha y dice el anterior si no hubo boletín', async () => {
    const d = datos(
      await llamar(createBonMcp(conBon()), 'sumario_bon_por_fecha', { fecha: '2026-12-10' }),
    );
    expect(d).toMatchObject({ numero: 246, fecha: '2026-12-10', total: 2 });
    const sin = datos(
      await llamar(createBonMcp(conBon()), 'sumario_bon_por_fecha', { fecha: '2026-01-01' }),
    );
    expect(sin.total).toBe(0);
    expect(sin.nota).toContain('No consta ningún boletín');
  });

  it('encuentra por fecha el último número aunque el portal no tenga los posteriores', async () => {
    const bon = conBon({
      ultimo: 261,
      dias: 362,
      porNumero: { 261: sumario(261, '30 de diciembre de 2026') },
    });
    const hoy = datos(
      await llamar(createBonMcp(bon), 'sumario_bon_por_fecha', { fecha: '2026-12-30' }),
    );
    expect(hoy).toMatchObject({ numero: 261, fecha: '2026-12-30', total: 2 });
    const enero = datos(
      await llamar(createBonMcp(bon), 'sumario_bon_por_fecha', { fecha: '2026-01-02' }),
    );
    expect(enero).toMatchObject({ numero: 1, fecha: '2026-01-02', total: 2 });
    const despues = datos(
      await llamar(createBonMcp(bon), 'sumario_bon_por_fecha', { fecha: '2026-12-31' }),
    );
    expect(despues).toMatchObject({ numero: null, total: 0 });
    expect(despues.nota).toContain('El anterior es el n.º 261, del 2026-12-30.');
  });

  it('busca por título en un rango de números con total y paginación', async () => {
    const fetchImpl = conBon({
      porNumero: { 245: sumario(245, '9 de diciembre de 2026') },
    });
    const d = datos(
      await llamar(createBonMcp(fetchImpl), 'buscar_bon', {
        texto: 'becas',
        anio: 2026,
        desde_numero: 245,
        hasta_numero: 246,
        limite: 1,
      }),
    );
    expect(d).toMatchObject({ total: 2, siguiente_offset: 1 });
    expect(d.resultados[0].titulo).toContain('becas');
    const largo = await llamar(createBonMcp(fetchImpl), 'buscar_bon', {
      texto: 'becas',
      anio: 2026,
      desde_numero: 1,
      hasta_numero: 100,
    });
    expect(largo.content[0]?.text).toContain('31 números');
  });

  it('busca por título saltando los números que no existen', async () => {
    const bon = conBon({
      ultimo: 261,
      dias: 362,
      porNumero: { 261: sumario(261, '30 de diciembre de 2026') },
    });
    const d = datos(
      await llamar(createBonMcp(bon), 'buscar_bon', {
        texto: 'becas',
        anio: 2026,
        desde_numero: 261,
        hasta_numero: 263,
      }),
    );
    expect(d).toMatchObject({ total: 1 });
    expect(d.resultados[0]).toMatchObject({ boletin: 261, fecha: '2026-12-30' });
  });

  it('explica si la fuente limita o cae y no guarda fallos en caché', async () => {
    const saturada = await llamar(createBonMcp(conBon({ status: 429 })), 'sumario_bon', {
      anio: 2026,
      numero: 246,
    });
    expect(saturada.content[0]?.text).toContain('demasiadas consultas');
    const fallo = conBon({ status: 500 });
    const servidor = createBonMcp(fallo);
    await llamar(servidor, 'sumario_bon', { anio: 2026, numero: 246 });
    await llamar(servidor, 'sumario_bon', { anio: 2026, numero: 246 });
    expect(fallo).toHaveBeenCalledTimes(2);
  });
});
