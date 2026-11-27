import { Button } from '@reforma-digital/design/ui/button';
import { Input } from '@reforma-digital/design/ui/input';
import { buscarNotificaciones, verNotificacion } from '@reforma-digital/mcp';
import { SourceError } from '@reforma-digital/mcp/comun';
import Link from 'next/link';

export type ConsultaParams = Record<string, string | string[] | undefined>;

const path = '/developers/mcp/cnmv/pruebas';
const dateFormat = new Intl.DateTimeFormat('es-ES', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});
const date = (value: string | null) => (value ? dateFormat.format(new Date(value)) : 'Sin fecha');
const linkStyle = 'text-sm underline underline-offset-4 hover:text-muted-foreground';

function queryLink(params: Record<string, string>, changes: Record<string, string>) {
  const next = new URLSearchParams({ ...params, ...changes });
  for (const [key, value] of [...next]) if (!value) next.delete(key);
  return path + '?' + next.toString() + '#consulta';
}

async function results(params: Record<string, string>) {
  const { emisor, desde, hasta, registro, cursor, pagina } = params;
  if (registro) {
    const {
      notificacion: n,
      operaciones,
      siguiente,
    } = await verNotificacion({ registro, cursor: pagina || undefined });
    return (
      <div className="space-y-3">
        <Link
          prefetch={false}
          className={linkStyle}
          href={queryLink(params, { registro: '', pagina: '' })}
        >
          Volver a los resultados
        </Link>
        <h3 className="font-heading text-xl">{n.issuer_name}</h3>
        <p className="text-sm">
          Registro {n.source_filing_id} · Publicación del {date(n.published_at)}
        </p>
        <p className="text-sm">{n.insider_name || 'Declarante sin identificar'}</p>
        {!n.is_effective && <p>Esta notificación ha sido rectificada.</p>}
        {n.amends_filing_id && <p>Rectifica el registro {n.amends_filing_id.split(':').at(-1)}.</p>}
        <ul className="divide-y divide-border">
          {operaciones.map((op, index) => (
            <li key={index} className="py-3 text-sm">
              <p className="font-medium">
                {date(op.executed_at)} ·{' '}
                {op.direction === 'BUY'
                  ? 'Compra'
                  : op.direction === 'SELL'
                    ? 'Venta'
                    : 'Otra operación'}
              </p>
              <p>{op.instrument_id || 'Instrumento sin identificador'}</p>
              <p>
                {op.quantity === null
                  ? 'Cantidad sin declarar'
                  : op.quantity.replace('.', ',') + ' unidades'}{' '}
                ·{' '}
                {op.unit_price === null
                  ? 'Precio sin declarar'
                  : op.unit_price.replace('.', ',') +
                    ' ' +
                    (op.currency || '(sin divisa)') +
                    ' por unidad'}
              </p>
            </li>
          ))}
        </ul>
        {siguiente && (
          <Link
            prefetch={false}
            className={linkStyle}
            href={queryLink(params, { pagina: siguiente })}
          >
            Más operaciones
          </Link>
        )}
        {n.source_document_url && (
          <a className={linkStyle} target="_blank" rel="noreferrer" href={n.source_document_url}>
            Abrir documento original de la CNMV ↗
          </a>
        )}
      </div>
    );
  }
  const res = await buscarNotificaciones({
    emisor: emisor || undefined,
    desde: desde || undefined,
    hasta: hasta || undefined,
    cursor: cursor || undefined,
  });
  if (res.tipo === 'emisores')
    return res.emisores.length ? (
      <div>
        <h3 className="font-medium">Elige un emisor</h3>
        {res.emisores.map((e) => (
          <p key={e.id}>
            <Link
              prefetch={false}
              className={linkStyle}
              href={queryLink(params, { emisor: e.id, cursor: '' })}
            >
              {e.display_name}
            </Link>
          </p>
        ))}
        {res.hay_mas && <p className="text-sm">Hay más coincidencias. Afina la búsqueda.</p>}
      </div>
    ) : (
      <p>No se ha encontrado ese emisor en la cobertura de la CNMV.</p>
    );
  return (
    <div>
      <h3 className="font-medium">Notificaciones por fecha de publicación</h3>
      {res.notificaciones.length ? (
        <ul className="mt-2 divide-y divide-border">
          {res.notificaciones.map((n) => (
            <li key={n.source_filing_id} className="py-3">
              <Link
                prefetch={false}
                href={queryLink(params, { registro: n.source_filing_id })}
                className={linkStyle}
              >
                {n.issuer_name} · {n.source_filing_id}
              </Link>
              <p className="mt-1 text-sm text-muted-foreground">
                {date(n.published_at)} · {n.transactions_count}{' '}
                {n.transactions_count === 1 ? 'operación' : 'operaciones'}
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm">Sin notificaciones para estos filtros.</p>
      )}
      {res.siguiente && (
        <Link
          prefetch={false}
          className={linkStyle}
          href={queryLink(params, { cursor: res.siguiente })}
        >
          Siguiente página
        </Link>
      )}
    </div>
  );
}

export async function ConsultaCnmv({ params }: { params: ConsultaParams }) {
  const clean = Object.fromEntries(
    Object.entries(params).filter(
      (entry): entry is [string, string] => typeof entry[1] === 'string',
    ),
  );
  let result;
  if (clean.buscar || clean.emisor || clean.registro) {
    try {
      result = await results(clean);
    } catch (error) {
      if (!(error instanceof SourceError)) throw error;
      result = <p role="alert">{error.message}</p>;
    }
  }
  return (
    <section
      id="consulta"
      aria-labelledby="consulta-titulo"
      className="rounded-2xl border border-border bg-background p-6"
    >
      <h2 id="consulta-titulo" className="font-heading text-2xl">
        Consultar notificaciones
      </h2>
      <form method="get" action={path + '#consulta'} className="mt-5 grid gap-4">
        <input type="hidden" name="buscar" value="1" />
        <label className="grid gap-1 text-sm">
          Empresa
          <Input
            name="emisor"
            minLength={3}
            maxLength={200}
            defaultValue={clean.emisor ?? 'Repsol'}
            placeholder="Nombre del emisor"
          />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="grid gap-1 text-sm">
            Publicadas desde
            <Input name="desde" type="date" defaultValue={clean.desde} />
          </label>
          <label className="grid gap-1 text-sm">
            Hasta
            <Input name="hasta" type="date" defaultValue={clean.hasta} />
          </label>
        </div>
        <Button type="submit" className="justify-self-start">
          Buscar notificaciones
        </Button>
      </form>
      {process.env.CNMV_PREVIEW_NOTE && (
        <aside className="mt-4 space-y-1 border-l-2 border-border pl-3 text-sm text-muted-foreground">
          <p>{process.env.CNMV_PREVIEW_NOTE}</p>
          <a
            href="https://openinsider.eu/es/notifications/filing:es:2026145738"
            className={linkStyle}
            target="_blank"
            rel="noreferrer"
          >
            Repsol · ver la comunicación del 18 de noviembre en OpenInsider ↗
          </a>
        </aside>
      )}
      {result && <div className="mt-5 border-t border-border pt-4">{result}</div>}
    </section>
  );
}
