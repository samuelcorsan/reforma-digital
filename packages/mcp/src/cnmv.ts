import { z } from 'zod';
import { READ_ONLY_EXTERNAL, run, server, SourceError } from './comun';

const source = 'Fuente original: CNMV. Datos normalizados por OpenInsider.';
const filters = { jurisdiction: 'ES', source_authority: 'CNMV' };
const register = z.string().regex(/^\d{1,20}$/, 'Introduce el número de registro de la CNMV.');
const cursor = z.string().min(1).max(4096).optional();
const issuerId = z
  .string()
  .max(255)
  .regex(/^issuer:[^\s]+$/);
const search = z.object({
  emisor: z
    .string()
    .trim()
    .pipe(z.union([issuerId, z.string().min(3).max(200)]))
    .optional()
    .describe('Nombre de empresa o identificador de emisor.'),
  vigencia: z
    .enum(['vigentes', 'sustituidas', 'todas'])
    .optional()
    .describe(
      'Por defecto, vigentes. Usa todas para incluir también las notificaciones sustituidas.',
    ),
  desde: z.iso.date().optional().describe('Primer día de publicación, UTC.'),
  hasta: z.iso.date().optional().describe('Último día de publicación, UTC.'),
  cursor: cursor.describe('Página siguiente de notificaciones con los mismos filtros.'),
});
const detail = z.object({
  registro: z
    .string()
    .regex(/^(?:filing:es:)?\d{1,20}$/)
    .describe('Número de registro de la CNMV o referencia de rectificación (filing:es:…).'),
  cursor: cursor.describe('Página de operaciones.'),
});
const issuer = z.object({ id: issuerId, display_name: z.string() });
const pdf = z.string().refine((value) => {
  const url = URL.parse(value);
  return (
    url !== null &&
    url.protocol === 'https:' &&
    ['www.cnmv.es', 'cnmv.es'].includes(url.hostname) &&
    !url.username &&
    !url.password
  );
});
// La CNMV publica el día. OpenInsider lo almacena a las 18:00 de Madrid.
const madrid = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Madrid' });
const disclosureDay = z.iso
  .datetime({ offset: true, local: true })
  .transform((value) => {
    // En el histórico hay fechas UTC sin sufijo.
    const iso = /(?:Z|[+-]\d{2}:\d{2})$/.test(value) ? value : value + 'Z';
    return madrid.format(new Date(iso));
  })
  .nullable();
const filing = z.object({
  jurisdiction: z.literal('ES'),
  source_authority: z.literal('CNMV'),
  source_filing_id: register,
  issuer_id: issuerId,
  issuer_name: z.string(),
  insider_name: z.string().nullable(),
  published_at: disclosureDay,
  transactions_count: z.number().int().nonnegative(),
  is_effective: z.boolean(),
  amends_filing_id: z.string().nullable(),
  amended_by_filing_ids: z.array(z.string()),
  amendment_resolution_state: z.string(),
  source_document_url: pdf.nullable(),
});
const operation = z.object({
  filing_id: z.string(),
  jurisdiction: z.literal('ES'),
  source_authority: z.literal('CNMV'),
  executed_at: disclosureDay,
  direction: z.string().nullable(),
  direction_label: z.string().nullable(),
  transaction_nature: z.string(),
  source_native_transaction_nature: z.string().nullable(),
  instrument_id: z.string().nullable(),
  instrument_type: z.string().nullable(),
  settlement_type: z.string(),
  quantity: z.string().nullable(),
  unit_price: z.string().nullable(),
  currency: z.string().nullable(),
});
function page<T extends z.ZodType>(item: T) {
  return z.object({
    data: z.array(item),
    next_cursor: z.string().nullable(),
    has_more: z.boolean(),
  });
}

async function read<T extends z.ZodType>(path: string, query: URLSearchParams, schema: T) {
  const base = process.env.OPENINSIDER_API_URL || 'https://api.openinsider.eu/api/partners/cnmv/v1';
  const url = new URL(`${base.replace(/\/$/, '')}/${path}`);
  url.search = query.toString();
  let response;
  try {
    response = await fetch(url, {
      headers: { Accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(12000),
      cache: 'no-store',
    });
  } catch {
    throw new SourceError('OpenInsider no responde. Vuelve a intentarlo en unos minutos.');
  }
  if (response.status === 404 && path.startsWith('filings/'))
    throw new SourceError('No se ha encontrado la notificación.');
  if (response.status === 429)
    throw new SourceError('OpenInsider recibe demasiadas peticiones. Prueba más tarde.');
  if (!response.ok)
    throw new SourceError(
      'OpenInsider no ha podido atender la consulta (' + response.status + ').',
    );
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new SourceError('OpenInsider ha enviado una respuesta incompleta o ilegible.');
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success)
    throw new SourceError('La respuesta de OpenInsider no coincide con el formato esperado.');
  return parsed.data;
}

export async function buscarNotificaciones(args: z.infer<typeof search>) {
  const valid = search.safeParse(args);
  if (!valid.success)
    throw new SourceError('Comprueba el nombre, las fechas y la página de la búsqueda.');
  args = valid.data;
  if (args.desde && args.hasta && args.desde > args.hasta)
    throw new SourceError('La fecha inicial debe ser anterior o igual a la final.');
  const scope = { vigentes: 'effective', sustituidas: 'superseded', todas: 'all' } as const;
  const query = new URLSearchParams({
    ...filters,
    amendment_scope: scope[args.vigencia ?? 'vigentes'],
    limit: '6',
  });
  if (args.emisor) {
    let id = args.emisor;
    if (!issuerId.safeParse(id).success) {
      const matches = await read(
        'issuers',
        new URLSearchParams({ ...filters, search: id, limit: '8' }),
        page(issuer),
      );
      const [first, second] = matches.data;
      if (!first || second || matches.has_more)
        return { tipo: 'emisores' as const, emisores: matches.data, hay_mas: matches.has_more };
      id = first.id;
    }
    query.set('issuer_id', id);
  }
  if (args.desde) query.set('published_from', args.desde + 'T00:00:00Z');
  if (args.hasta) query.set('published_to', args.hasta + 'T23:59:59.999999Z');
  if (args.cursor) query.set('cursor', args.cursor);
  const result = await read('filings', query, page(filing));
  return {
    tipo: 'notificaciones' as const,
    notificaciones: result.data,
    siguiente: result.next_cursor,
  };
}
export async function verNotificacion(args: z.infer<typeof detail>) {
  if (!detail.safeParse(args).success)
    throw new SourceError('Comprueba el número de registro y la página de operaciones.');
  const registro = args.registro.replace(/^filing:es:/, '');
  const id = 'filing:es:' + registro;
  const item = await read('filings/' + encodeURIComponent(id), new URLSearchParams(), filing);
  if (item.source_filing_id !== registro)
    throw new SourceError('El registro recibido no coincide con el solicitado.');
  const query = new URLSearchParams({
    ...filters,
    issuer_id: item.issuer_id,
    filing_id: id,
    limit: '25',
  });
  if (args.cursor) query.set('cursor', args.cursor);
  const result = await read('transactions', query, page(operation));
  if (result.data.some((row) => row.filing_id !== id))
    throw new SourceError('Las operaciones recibidas no corresponden al registro.');
  if (!args.cursor && result.next_cursor === null && result.data.length !== item.transactions_count)
    throw new SourceError(
      'El número de operaciones recibidas no coincide con el total declarado en la notificación.',
    );
  return { notificacion: item, operaciones: result.data, siguiente: result.next_cursor };
}

export function createCnmvMcp() {
  return server(
    { name: 'reforma-digital-cnmv', title: 'CNMV' },
    'El servidor de la CNMV cubre por ahora las notificaciones de operaciones de directivos y personas estrechamente vinculadas a ellos (insiders). Las fechas de búsqueda son de publicación. Comprueba las rectificaciones y el documento original. ' +
      source,
    (s) => {
      s.registerTool(
        'buscar_notificaciones_insiders',
        {
          title: 'Buscar notificaciones de operaciones de insiders',
          description:
            'Busca notificaciones de operaciones de directivos y personas estrechamente vinculadas a ellos por empresa, fecha de publicación y vigencia. Si hay varios emisores, elige su identificador. Si hay más coincidencias, afina el nombre.',
          inputSchema: search,
          annotations: READ_ONLY_EXTERNAL,
        },
        (args) => run(source, () => buscarNotificaciones(args)),
      );
      s.registerTool(
        'ver_notificacion_insiders',
        {
          title: 'Ver una notificación de operaciones de insiders',
          description:
            'Consulta por registro una notificación de operaciones de directivos y personas estrechamente vinculadas a ellos. Devuelve las operaciones declaradas, sus fechas de ejecución, las rectificaciones y el documento oficial de la CNMV cuando está disponible.',
          inputSchema: detail,
          annotations: READ_ONLY_EXTERNAL,
        },
        (args) => run(source, () => verNotificacion(args)),
      );
    },
  );
}
