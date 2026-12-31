// @vitest-environment node
// AEAT sin red: recortes de las agendas iCal públicas, plegados y escapes incluidos, y sin datos
// personales. Solo se comprueba el contrato del servidor, no el calendario oficial.
import { describe, expect, it, vi } from 'vitest';
import { createAeatMcp } from './aeat';

async function llamar(
  server: ReturnType<typeof createAeatMcp>,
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

const ics = (eventos: string[]) =>
  [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Google Inc//Google Calendar//EN',
    ...eventos,
    'END:VCALENDAR',
  ].join('\r\n');

const evento = (fecha: string, descripcion: string, resumen = 'IVA') =>
  [
    'BEGIN:VEVENT',
    `DTSTART;VALUE=DATE:${fecha}`,
    `SUMMARY:${resumen}`,
    // Una línea plegada de verdad: la continuación empieza con un espacio.
    `DESCRIPTION:${descripcion}`,
    'END:VEVENT',
  ].join('\r\n');

const IVA = '517mcuhcis0lldnp9b7c0nk2q8%40group.calendar.google.com';
const RENTA = 'invitado2aeat%40gmail.com';

const icsIva = ics([
  evento(
    '20260130',
    '•Cuarto trimestre 2025. Autoliquidación: 303\\n•Cuarto trimestre 2025. Grupo de entidades\\, modelo individual: 322',
  ),
  evento('20250430', '•Marzo 2025. Autoliquidación: 303'),
  evento(
    '20260220',
    '•<b>Resumen anual</b> 2025. Modelo 390\\n&nbsp;\\nPresenta antes del día 30.',
  ),
]);
const icsRenta = ics([evento('20260630', '•Campaña de Renta 2025. Modelo 100', 'Renta')]);

function conFuente(
  opciones: { falla?: string[]; ilegible?: boolean; ics?: Record<string, string> } = {},
) {
  return vi.fn<typeof fetch>(async (input) => {
    if (typeof input !== 'string') throw new Error('Se esperaba una petición como cadena.');
    const url = new URL(input);
    if (opciones.falla?.some((id) => input.includes(id)))
      return new Response(null, { status: 503 });
    if (opciones.ilegible) return new Response('no es un calendario', { status: 200 });
    const calendario = url.pathname.split('/')[3] ?? '';
    const cuerpo =
      opciones.ics?.[calendario] ??
      (calendario === IVA ? icsIva : calendario === RENTA ? icsRenta : ics([]));
    return new Response(cuerpo, { status: 200 });
  });
}

describe('calendario del contribuyente de la AEAT', () => {
  it('devuelve los eventos del rango, ordenados, con modelos y texto saneado', async () => {
    const r = await llamar(createAeatMcp(conFuente()), 'buscar_eventos', {
      desde: '2026-01-01',
      hasta: '2026-02-28',
      impuesto: 'iva',
    });
    expect(r.isError).toBeUndefined();
    const d = datos(r);
    expect(d).toMatchObject({
      desde: '2026-01-01',
      hasta: '2026-02-28',
      impuesto: 'iva',
      total: 2,
    });
    expect(d.no_disponibles).toEqual([]);
    expect(d.eventos.map((v: { fecha: string }) => v.fecha)).toEqual(['2026-01-30', '2026-02-20']);
    const primero = d.eventos[0];
    expect(primero.agenda).toBe('iva');
    expect(primero.resumen).toBe('IVA');
    expect(primero.modelos).toEqual(['303', '322']);
    // El escape de coma del iCal se convierte en una coma normal.
    expect(primero.texto).toContain('Grupo de entidades, modelo individual: 322');
    const segundo = d.eventos[1];
    expect(segundo.texto).not.toContain('<b>');
    expect(segundo.texto).toContain('Resumen anual 2025. Modelo 390');
    expect(segundo.texto).not.toContain('&nbsp;');
    expect(segundo.modelos).toEqual(['390']);
    expect(r.content[1]?.text).toContain('Fuente original: Agencia Estatal de Administración');
  });

  it('extrae los modelos del texto completo y marca el corte de los textos largos', async () => {
    const largo = [
      '•<b>OPERACIONES CON ACTIVOS FINANCIEROS</b>',
      `<p>${'Declaración informativa anual de operaciones financieras. '.repeat(50)}</p>`,
      '<p><b>DECLARACIÓN INFORMATIVA SOBRE PAGOS TRANSFRONTERIZOS</b></p>',
      '<ul><li>Cuarto trimestre 2025: 379</li></ul>',
    ].join('');
    const d = datos(
      await llamar(
        createAeatMcp(conFuente({ ics: { [IVA]: ics([evento('20260202', largo)]) } })),
        'buscar_eventos',
        {
          desde: '2026-02-01',
          hasta: '2026-02-28',
          impuesto: 'iva',
        },
      ),
    );
    const primero = d.eventos[0];
    expect(primero.modelos).toContain('379');
    expect(primero.texto.length).toBeLessThanOrEqual(2000);
    expect(primero.texto).toContain('… [texto truncado]');
    expect(primero.texto).not.toContain('379');
  });

  it('consulta todas las agendas si no se indica impuesto', async () => {
    const fetchImpl = conFuente();
    const d = datos(
      await llamar(createAeatMcp(fetchImpl), 'buscar_eventos', {
        desde: '2026-01-01',
        hasta: '2026-12-31',
      }),
    );
    expect(fetchImpl).toHaveBeenCalledTimes(18);
    expect(d.impuesto).toBeNull();
    expect(d.eventos.map((v: { agenda: string }) => v.agenda)).toEqual(['iva', 'iva', 'renta']);
  });

  it('rechaza un rango invertido sin consultar la fuente', async () => {
    const fetchImpl = conFuente();
    const r = await llamar(createAeatMcp(fetchImpl), 'buscar_eventos', {
      desde: '2026-03-01',
      hasta: '2026-02-01',
    });
    expect(r).toMatchObject({
      isError: true,
      content: [{ text: 'La fecha inicial debe ser anterior o igual a la final.' }],
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('si una agenda falla, lo dice y devuelve las demás', async () => {
    const d = datos(
      await llamar(createAeatMcp(conFuente({ falla: [RENTA] })), 'buscar_eventos', {
        desde: '2026-01-01',
        hasta: '2026-12-31',
      }),
    );
    expect(d.total).toBe(2);
    expect(d.eventos.every((v: { agenda: string }) => v.agenda === 'iva')).toBe(true);
    expect(d.no_disponibles).toEqual([
      { agenda: 'renta', nombre: 'Renta', motivo: 'El calendario de Renta respondió 503.' },
    ]);
    expect(d.aviso).toContain('Algunas agendas no han respondido: faltan sus eventos');
  });

  it('avisa si el rango pasa de la última fecha publicada', async () => {
    const d = datos(
      await llamar(createAeatMcp(conFuente()), 'buscar_eventos', {
        desde: '2028-01-01',
        hasta: '2028-01-31',
        impuesto: 'renta',
      }),
    );
    expect(d.total).toBe(0);
    expect(d.eventos).toEqual([]);
    expect(d.aviso).toContain('2026-06-30');
    expect(d.aviso).toContain('pueden no estar publicadas todavía');
  });

  it('no avisa si el rango no pasa de la última fecha publicada', async () => {
    const d = datos(
      await llamar(createAeatMcp(conFuente()), 'buscar_eventos', {
        desde: '2026-06-01',
        hasta: '2026-06-30',
        impuesto: 'renta',
      }),
    );
    expect(d.total).toBe(1);
    expect(d.aviso).toBeUndefined();
  });

  it('no presenta un calendario ilegible como una agenda vacía', async () => {
    const d = datos(
      await llamar(createAeatMcp(conFuente({ ilegible: true })), 'buscar_eventos', {
        desde: '2026-01-01',
        hasta: '2026-12-31',
        impuesto: 'renta',
      }),
    );
    expect(d.total).toBe(0);
    expect(d.no_disponibles[0].motivo).toContain('no se puede leer');
  });

  it('despliega las líneas partidas del iCal', async () => {
    const partido = ics([
      [
        'BEGIN:VEVENT',
        'DTSTART;VALUE=DATE:20260115',
        'SUMMARY:IVA',
        'DESCRIPTION:•Operaciones intracomunitarias, modelo 349\\n•Otra líne',
        ' a que continúa: modelo 303',
        'END:VEVENT',
      ].join('\r\n'),
    ]);
    const d = datos(
      await llamar(createAeatMcp(conFuente({ ics: { [IVA]: partido } })), 'buscar_eventos', {
        desde: '2026-01-01',
        hasta: '2026-01-31',
        impuesto: 'iva',
      }),
    );
    expect(d.eventos[0].texto).toContain('Otra línea que continúa: modelo 303');
    expect(d.eventos[0].modelos).toEqual(['303', '349']);
  });

  it('reutiliza la caché y no guarda un fallo', async () => {
    const fetchImpl = conFuente();
    const servidor = createAeatMcp(fetchImpl);
    await llamar(servidor, 'buscar_eventos', {
      desde: '2026-01-01',
      hasta: '2026-12-31',
      impuesto: 'iva',
    });
    await llamar(servidor, 'buscar_eventos', {
      desde: '2026-01-01',
      hasta: '2026-12-31',
      impuesto: 'iva',
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);

    const fallo = conFuente({ falla: [IVA] });
    const otro = createAeatMcp(fallo);
    const args = { desde: '2026-01-01', hasta: '2026-12-31', impuesto: 'iva' as const };
    await llamar(otro, 'buscar_eventos', args);
    await llamar(otro, 'buscar_eventos', args);
    expect(fallo).toHaveBeenCalledTimes(2);
  });
});
