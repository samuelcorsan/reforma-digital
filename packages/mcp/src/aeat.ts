// Servidor MCP del calendario del contribuyente de la AEAT: eventos de los modelos tributarios
// (vencimientos y aperturas de plazo) en las agendas iCal públicas que la Agencia publica en
// Google Calendar. Solo se leen DTSTART, SUMMARY y DESCRIPTION de cada evento: no hay datos
// personales ni documentos.
import { z } from 'zod';
import { decode, READ_ONLY_EXTERNAL, run, server, SourceError, type Fetch } from './comun';

const HOST = 'calendar.google.com';
const FUENTE =
  'Fuente original: Agencia Estatal de Administración Tributaria (AEAT), calendario del contribuyente. Los eventos son los publicados: algunos son vencimientos y otros abren o marcan el inicio de un plazo; si hay una prórroga o un cambio, manda el calendario oficial.';

const AGENDA_IDS = [
  'renta',
  'renta-sociedades',
  'sociedades',
  'iva',
  'declaraciones-informativas',
  'especiales-medioambientales',
  'primas-seguros',
  'depositos-credito',
  'nif',
  'cuenta-corriente-tributaria',
  'servicios-digitales',
  'margen-intereses',
  'transacciones-financieras',
  'intrastat',
  'gravamen-energetico',
  'gravamen-credito',
  'audiovisual',
  'grandes-fortunas',
] as const;
type AgendaId = (typeof AGENDA_IDS)[number];

// Las direcciones oficiales están en la página de iCalendar de la AEAT. Todas viven en
// calendar.google.com: la AEAT enlaza unas en www.google.com, que responde 404 de forma intermitente.
const AGENDAS: Record<AgendaId, { nombre: string; calendario: string }> = {
  renta: { nombre: 'Renta', calendario: 'invitado2aeat%40gmail.com' },
  'renta-sociedades': {
    nombre: 'Renta y Sociedades',
    calendario: 'aio2b0s64q65r7v87j5ma8fvog%40group.calendar.google.com',
  },
  sociedades: {
    nombre: 'Sociedades',
    calendario: 'b7g1j3bod3gdjbka03uo6kr988%40group.calendar.google.com',
  },
  iva: { nombre: 'IVA', calendario: '517mcuhcis0lldnp9b7c0nk2q8%40group.calendar.google.com' },
  'declaraciones-informativas': {
    nombre: 'Declaraciones informativas',
    calendario: 'hqp9h5ft4snag42aea96791g28%40group.calendar.google.com',
  },
  'especiales-medioambientales': {
    nombre: 'Impuestos especiales y medioambientales',
    calendario: 'mvdk363hjsatf9c2524ja2npo8%40group.calendar.google.com',
  },
  'primas-seguros': {
    nombre: 'Impuesto sobre primas de seguros',
    calendario: '1rr0g308smpmmffgmsnc6pnsh8%40group.calendar.google.com',
  },
  'depositos-credito': {
    nombre: 'Impuesto sobre depósitos en entidades de crédito',
    calendario: 'g8q6rbiq56i8al6sm0vabq6nlk%40group.calendar.google.com',
  },
  nif: {
    nombre: 'Número de identificación fiscal',
    calendario: 'p39ok1tj2rrm7vrs65lscihuks%40group.calendar.google.com',
  },
  'cuenta-corriente-tributaria': {
    nombre: 'Cuenta Corriente Tributaria',
    calendario: 'jaktdfpo1d6frode4enl3of2jk%40group.calendar.google.com',
  },
  'servicios-digitales': {
    nombre: 'Impuesto sobre determinados servicios digitales',
    calendario: 'tekufkgl2uie27akil3mslp36g%40group.calendar.google.com',
  },
  'margen-intereses': {
    nombre: 'Margen de intereses y comisiones de entidades financieras',
    calendario:
      'bb3892e9a0761296d5635686be674a78e2f0aa50013c8191a4aab5f2d48f01bc%40group.calendar.google.com',
  },
  'transacciones-financieras': {
    nombre: 'Impuesto sobre las transacciones financieras',
    calendario: 'h49aor2o93bmm0ierkvh9r8jis%40group.calendar.google.com',
  },
  intrastat: {
    nombre: 'Intrastat',
    calendario: 'kt3mgvpnivgb640ak8jr134lks%40group.calendar.google.com',
  },
  'gravamen-energetico': {
    nombre: 'Gravamen temporal energético',
    calendario:
      '11ceac209908daca05b75b331dce0252fd2fa0f9f6f41b01a088c4d6ca535345%40group.calendar.google.com',
  },
  'gravamen-credito': {
    nombre: 'Gravamen temporal de entidades de crédito',
    calendario:
      'd9e505d97b1d7660ce5878e5b7d19db778af026d3f9ef597da2c5e3d68b736f7%40group.calendar.google.com',
  },
  audiovisual: {
    nombre: 'Aportación de prestadores audiovisuales',
    calendario:
      '21b8111350d1ce2fa64f0cb4378a63d685a360d87277048428a5412441d05eb4%40group.calendar.google.com',
  },
  'grandes-fortunas': {
    nombre: 'Impuesto temporal de Solidaridad de las Grandes Fortunas',
    calendario:
      '10d1248e4898b6dc376e3b5283ef9ef8640ebeae5f7c6bc51320a8bcdcd35c27%40group.calendar.google.com',
  },
};

const INSTRUCCIONES = `Eventos del calendario del contribuyente de la AEAT (vencimientos y aperturas de plazo).
- buscar_eventos devuelve, entre dos fechas, los eventos del calendario de los modelos tributarios: fecha, agenda, modelos citados y el texto publicado.
- Sin impuesto se consultan todas las agendas; con impuesto, solo esa. Las fechas son AAAA-MM-DD y el día final está incluido.
- Cada evento es de día completo, no una hora. Algunos son vencimientos (fecha límite publicada) y otros abren o marcan el inicio de un plazo (por ejemplo, el inicio de la campaña de Renta): lee el texto publicado para saber qué representa cada fecha.
- Los modelos salen del texto completo de la AEAT, aunque el texto devuelto se recorte con «… [texto truncado]».
- Si una agenda no responde, se dice y se devuelven las demás; nunca se rellena con un calendario vacío.
- Si el rango termina después de la última fecha publicada, se avisa de que las fechas posteriores pueden no estar publicadas todavía.
- No es asesoramiento fiscal. ${FUENTE}`;

const entrada = z.object({
  desde: z.iso.date().describe('Primer día incluido, AAAA-MM-DD.'),
  hasta: z.iso
    .date()
    .describe(
      'Último día incluido, AAAA-MM-DD. Si es posterior a la última fecha publicada, se avisa.',
    ),
  impuesto: z.enum(AGENDA_IDS).optional().describe('Agenda concreta. Por defecto, todas.'),
});

type Evento = {
  fecha: string;
  agenda: AgendaId;
  resumen: string;
  modelos: string[];
  texto: string;
};

/** Deshace el plegado de líneas del iCal (una continuación empieza con espacio o tabulador). */
const desplegar = (ics: string) => ics.replace(/\r?\n[ \t]/g, '');

/** Los escapes de texto de RFC 5545: `\n`, `\,`, `\;` y `\\`. */
const desescapar = (valor: string) =>
  valor
    .replace(/\\[nN]/g, '\n')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\');

const fechaDe = (valor: string) => {
  const [anio, mes, dia] = /^(\d{4})(\d{2})(\d{2})/.exec(valor)?.slice(1) ?? [];
  if (!anio || !mes || !dia) return null;
  const fecha = `${anio}-${mes}-${dia}`;
  return z.iso.date().safeParse(fecha).success ? fecha : null;
};

const MAX_TEXTO = 2000;
const MARCA_TRUNCADO = '… [texto truncado]';

/** El HTML de la descripción se entrega como texto plano. */
function textoPlano(valor: string) {
  const plano = desescapar(valor)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|li|div)>/gi, '\n')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ');
  return decode(plano)
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Acota el texto y avisa del corte; los modelos se extraen antes, del texto completo. */
function acotar(texto: string) {
  if (texto.length <= MAX_TEXTO) return texto;
  return `${texto.slice(0, MAX_TEXTO - MARCA_TRUNCADO.length).trimEnd()}${MARCA_TRUNCADO}`;
}

// Los modelos tributarios son números de tres cifras (303, 322, 039); los años son de cuatro y
// los porcentajes de dos.
const modelos = (valor: string) => [...new Set(valor.match(/\b\d{3}\b/g) ?? [])].sort();

function eventos(ics: string, agenda: AgendaId): Evento[] {
  if (!ics.includes('BEGIN:VCALENDAR') || !ics.includes('END:VCALENDAR'))
    throw new SourceError(`El calendario de ${AGENDAS[agenda].nombre} no se puede leer.`);
  const salida: Evento[] = [];
  let actual: { fecha?: string; resumen?: string; descripcion?: string } | undefined;
  for (const linea of desplegar(ics).split(/\r?\n/)) {
    if (linea === 'BEGIN:VEVENT') {
      actual = {};
      continue;
    }
    if (linea === 'END:VEVENT') {
      const fecha = actual?.fecha;
      if (fecha) {
        const descripcion = textoPlano(actual?.descripcion ?? '');
        salida.push({
          fecha,
          agenda,
          resumen: actual?.resumen ?? AGENDAS[agenda].nombre,
          modelos: modelos(descripcion),
          texto: acotar(descripcion),
        });
      }
      actual = undefined;
      continue;
    }
    if (!actual) continue;
    const corte = linea.indexOf(':');
    if (corte < 0) continue;
    const clave = linea.slice(0, corte);
    const valor = linea.slice(corte + 1);
    if (clave.startsWith('DTSTART')) actual.fecha = fechaDe(valor) ?? undefined;
    else if (clave === 'SUMMARY') actual.resumen = desescapar(valor);
    else if (clave === 'DESCRIPTION') actual.descripcion = valor;
  }
  return salida;
}

const TTL = 10 * 60 * 1000;
type Cache = Map<string, { at: number; data: Promise<Evento[]> }>;

async function descargar(fetchImpl: Fetch, agenda: AgendaId): Promise<Evento[]> {
  const url = `https://${HOST}/calendar/ical/${AGENDAS[agenda].calendario}/public/basic.ics`;
  let response: Response;
  try {
    response = await fetchImpl(url, {
      headers: { Accept: 'text/calendar' },
      redirect: 'error',
      signal: AbortSignal.timeout(20_000),
      cache: 'no-store',
    });
  } catch {
    throw new SourceError(`El calendario de ${AGENDAS[agenda].nombre} no responde.`);
  }
  if (response.status === 429)
    throw new SourceError('Google Calendar recibe demasiadas peticiones. Prueba más tarde.', 429);
  if (!response.ok)
    throw new SourceError(
      `El calendario de ${AGENDAS[agenda].nombre} respondió ${response.status}.`,
      response.status,
    );
  let cuerpo: string;
  try {
    cuerpo = await response.text();
  } catch {
    throw new SourceError(`El calendario de ${AGENDAS[agenda].nombre} llegó cortado.`);
  }
  return eventos(cuerpo, agenda);
}

function pedir(fetchImpl: Fetch, cache: Cache, agenda: AgendaId) {
  const hit = cache.get(agenda);
  if (hit && Date.now() - hit.at < TTL) return hit.data;
  const data = descargar(fetchImpl, agenda);
  if (cache.size >= 100) cache.clear();
  cache.set(agenda, { at: Date.now(), data });
  data.catch(() => cache.delete(agenda));
  return data;
}

async function buscarEventos(fetchImpl: Fetch, cache: Cache, args: z.infer<typeof entrada>) {
  const { desde, hasta, impuesto } = entrada.parse(args);
  if (desde > hasta)
    throw new SourceError('La fecha inicial debe ser anterior o igual a la final.');
  const agendas = impuesto ? [impuesto] : [...AGENDA_IDS];
  const respuestas = await Promise.allSettled(agendas.map((a) => pedir(fetchImpl, cache, a)));
  const noDisponibles: { agenda: AgendaId; nombre: string; motivo: string }[] = [];
  const encontrados: Evento[] = [];
  let ultimaPublicada: string | undefined;
  respuestas.forEach((respuesta, i) => {
    const agenda = agendas[i];
    if (!agenda) return;
    if (respuesta.status === 'rejected') {
      const motivo =
        respuesta.reason instanceof SourceError
          ? respuesta.reason.message
          : 'No se ha podido consultar el calendario.';
      noDisponibles.push({ agenda, nombre: AGENDAS[agenda].nombre, motivo });
      return;
    }
    for (const evento of respuesta.value) {
      if (!ultimaPublicada || evento.fecha > ultimaPublicada) ultimaPublicada = evento.fecha;
      if (evento.fecha >= desde && evento.fecha <= hasta) encontrados.push(evento);
    }
  });
  encontrados.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.agenda.localeCompare(b.agenda));
  const avisos: string[] = [];
  if (noDisponibles.length > 0)
    avisos.push(
      'Algunas agendas no han respondido: faltan sus eventos. Vuelve a intentarlo más tarde.',
    );
  if (ultimaPublicada && hasta > ultimaPublicada)
    avisos.push(
      `El calendario publicado solo llega hasta ${ultimaPublicada}: las fechas posteriores pueden no estar publicadas todavía.`,
    );
  return {
    desde,
    hasta,
    impuesto: impuesto ?? null,
    total: encontrados.length,
    no_disponibles: noDisponibles,
    aviso: avisos.length > 0 ? avisos.join(' ') : undefined,
    eventos: encontrados,
  };
}

export function createAeatMcp(fetchImpl: Fetch = fetch) {
  const cache: Cache = new Map();
  return server(
    { name: 'reforma-digital-aeat', title: 'Calendario de la AEAT' },
    INSTRUCCIONES,
    (s) => {
      s.registerTool(
        'buscar_eventos',
        {
          title: 'Buscar eventos del calendario fiscal de la AEAT',
          description:
            'Eventos del calendario del contribuyente de la AEAT entre dos fechas, de todas las agendas o de una: fecha, agenda, modelos citados y el texto publicado. Algunos son vencimientos y otros abren o marcan el inicio de un plazo; lo indica el texto publicado. No es asesoramiento fiscal.',
          inputSchema: entrada,
          annotations: READ_ONLY_EXTERNAL,
        },
        (args) => run(FUENTE, () => buscarEventos(fetchImpl, cache, args)),
      );
    },
  );
}
