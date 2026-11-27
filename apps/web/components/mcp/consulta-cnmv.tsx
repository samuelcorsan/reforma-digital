import { Button } from '@reforma-digital/design/ui/button';
import { ButtonLink } from '@reforma-digital/design/ui/button-link';
import { Input } from '@reforma-digital/design/ui/input';
import { buscarNotificaciones, verNotificacion } from '@reforma-digital/mcp';
import { SourceError } from '@reforma-digital/mcp/comun';
import Link from 'next/link';
import { Icon } from '../brand/icon';
import { ServerLogo } from './logo';

export type ConsultaParams = Record<string, string | string[] | undefined>;

const path = '/developers/mcp/cnmv/pruebas';
const dateFormat = new Intl.DateTimeFormat('es-ES', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});
const date = (value: string | null) => (value ? dateFormat.format(new Date(value)) : 'Sin fecha');
const label = 'text-xs font-medium text-muted-foreground';
const linkStyle =
  'inline-flex min-h-11 items-center gap-2 text-sm underline underline-offset-4 hover:text-muted-foreground';
const titleBar = 'bg-foreground px-5 py-5 text-background sm:px-7 sm:py-6';
const sectionTitle = 'mt-1 font-heading text-fluid-24-30 leading-tight';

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
      <>
        <div className={titleBar}>
          <p className="font-mono text-xs text-background/80">Registro {n.source_filing_id}</p>
          <h2 className={sectionTitle}>{n.issuer_name}</h2>
          <p className="mt-2 flex items-center gap-2 text-sm">
            <Icon name="calendario" size={16} />
            Publicación · {date(n.published_at)}
          </p>
        </div>
        <div className="space-y-5 p-5 sm:p-7">
          <Link
            prefetch={false}
            className={linkStyle}
            href={queryLink(params, { registro: '', pagina: '', buscar: '1' })}
          >
            <Icon name="izquierda" size={12} /> Volver a los resultados
          </Link>
          <div>
            <p className={label}>Declarante</p>
            <p className="mt-1 font-medium">{n.insider_name || 'Sin identificar'}</p>
          </div>
          {!n.is_effective && <p>Esta notificación ha sido rectificada.</p>}
          {n.amendment_resolution_state === 'UNLINKED_SOURCE_REFERENCE' && (
            <p>Rectificación sin registro de origen identificado.</p>
          )}
          {n.amends_filing_id && (
            <p>Rectifica el registro {n.amends_filing_id.split(':').at(-1)}.</p>
          )}
          <h3 className="border-t border-border pt-5 font-heading text-xl">
            Operaciones declaradas{' '}
            <span className="font-mono text-sm text-muted-foreground">
              ({n.transactions_count})
            </span>
          </h3>
          {operaciones.length === 0 && <p className="text-sm">Sin operaciones en esta página.</p>}
          <ul className="grid gap-3">
            {operaciones.map((op, index) => {
              const tipo =
                op.source_native_transaction_nature || op.direction_label || 'Tipo sin declarar';
              const compra = tipo.toLowerCase() === 'compra';
              const venta = tipo.toLowerCase() === 'venta';
              return (
                <li key={index} className="rounded-xl border border-border px-4 py-4 sm:px-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={
                        'inline-flex items-center gap-2 font-medium ' +
                        (compra ? 'text-voto-si' : venta ? 'text-brand' : '')
                      }
                    >
                      <span
                        aria-hidden
                        className={
                          'grid size-7 place-items-center rounded-full text-xs ' +
                          (compra ? 'bg-voto-si/10' : venta ? 'bg-brand/10' : 'bg-muted')
                        }
                      >
                        {compra ? '▲' : venta ? '▼' : '◆'}
                      </span>
                      {tipo}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      Ejecución · {date(op.executed_at)}
                    </span>
                  </div>
                  <dl className="my-4 grid grid-cols-2 gap-4 border-y border-border py-4">
                    <div>
                      <dt className={label}>Unidades</dt>
                      <dd className="mt-1 break-all text-xl font-medium tabular-nums">
                        {op.quantity === null ? 'Sin declarar' : op.quantity.replace('.', ',')}
                      </dd>
                    </div>
                    <div>
                      <dt className={label}>Precio por unidad</dt>
                      <dd className="mt-1 break-words text-xl font-medium tabular-nums">
                        {op.unit_price === null
                          ? 'Sin declarar'
                          : op.unit_price.replace('.', ',') + ' ' + (op.currency || '(sin divisa)')}
                      </dd>
                    </div>
                  </dl>
                  <p className="text-xs text-muted-foreground">
                    Instrumento{' '}
                    <span className="ml-1 break-all font-mono text-foreground">
                      {op.instrument_id || 'Sin identificar'}
                    </span>
                  </p>
                </li>
              );
            })}
          </ul>
          {siguiente && (
            <Link
              prefetch={false}
              className={linkStyle}
              href={queryLink(params, { pagina: siguiente })}
            >
              Más operaciones <Icon name="derecha" size={12} />
            </Link>
          )}
          {n.source_document_url && (
            <ButtonLink
              variant="outline"
              size="xl"
              href={n.source_document_url}
              target="_blank"
              rel="noreferrer"
            >
              <Icon name="documento" size={16} />
              Documento original de la CNMV ↗
              <span className="sr-only"> (se abre en una pestaña nueva)</span>
            </ButtonLink>
          )}
        </div>
      </>
    );
  }
  const res = await buscarNotificaciones({
    emisor: emisor || undefined,
    desde: desde || undefined,
    hasta: hasta || undefined,
    cursor: cursor || undefined,
  });
  if (res.tipo === 'emisores') {
    return (
      <div className="p-5 sm:p-7">
        <h2 className="font-heading text-2xl">
          {res.emisores.length ? 'Elige un emisor' : 'Emisor sin resultados'}
        </h2>
        {res.emisores.length ? (
          <ul className="mt-3 divide-y divide-border">
            {res.emisores.map((e) => (
              <li key={e.id}>
                <Link
                  prefetch={false}
                  className={linkStyle}
                  href={queryLink(params, { emisor: e.id, cursor: '' })}
                >
                  {e.display_name}
                  <Icon name="derecha" size={12} />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm">No se ha encontrado ese emisor en la cobertura de la CNMV.</p>
        )}
        {res.hay_mas && <p className="text-sm">Hay más coincidencias. Afina la búsqueda.</p>}
      </div>
    );
  }
  const dias = new Map<string, typeof res.notificaciones>();
  for (const n of res.notificaciones) {
    const dia = date(n.published_at);
    const grupo = dias.get(dia);
    if (grupo) grupo.push(n);
    else dias.set(dia, [n]);
  }
  const empresa = emisor && res.notificaciones[0]?.issuer_name;
  return (
    <>
      <div className={titleBar}>
        <p className="text-xs font-medium text-background/80">Notificaciones vigentes</p>
        <h2 className={sectionTitle}>{empresa || 'Por fecha de publicación'}</h2>
        <p className="mt-2 text-sm text-background/80">
          {res.notificaciones.length}{' '}
          {res.notificaciones.length === 1 ? 'registro en esta página' : 'registros en esta página'}
        </p>
      </div>
      <div className="px-5 pb-3 sm:px-7">
        {res.notificaciones.length === 0 && (
          <p className="py-5 text-sm">Sin notificaciones para estos filtros.</p>
        )}
        {Array.from(dias).map(([dia, registros]) => (
          <section key={dia} className="pt-5">
            <h3 className="flex items-center gap-2 text-sm font-medium">
              <Icon name="calendario" size={16} />
              {dia}
              <span className="ml-auto flex items-center gap-1" aria-hidden="true">
                {registros.map((r) => (
                  <span key={r.source_filing_id} className="h-3 w-1.5 rounded-xs bg-brand-yellow" />
                ))}
              </span>
              <span className={label}>
                {registros.length} {registros.length === 1 ? 'registro' : 'registros'}
              </span>
            </h3>
            <ul className="mt-2 divide-y divide-border border-l-2 border-border pl-3 sm:pl-5">
              {registros.map((n) => (
                <li key={n.source_filing_id}>
                  <Link
                    prefetch={false}
                    href={queryLink(params, { registro: n.source_filing_id })}
                    className="group flex min-h-16 items-center justify-between gap-3 rounded-sm px-2 py-3 hover:bg-muted focus-visible:outline-2"
                  >
                    <span className="min-w-0">
                      <strong className="block font-medium group-hover:underline">
                        {empresa ? n.insider_name || 'Declarante sin identificar' : n.issuer_name}
                      </strong>
                      <span className="block text-xs text-muted-foreground">
                        Registro{' '}
                        <span className="font-mono tabular-nums">{n.source_filing_id}</span>
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
                      {n.transactions_count}{' '}
                      {n.transactions_count === 1 ? 'operación' : 'operaciones'}
                      <Icon name="derecha" size={12} />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
        {res.siguiente && (
          <Link
            prefetch={false}
            className={linkStyle}
            href={queryLink(params, { cursor: res.siguiente })}
          >
            Siguiente página <Icon name="derecha" size={12} />
          </Link>
        )}
      </div>
    </>
  );
}

export async function ConsultaCnmv({ params }: { params: ConsultaParams }) {
  const clean = Object.fromEntries(
    Object.entries(params).filter(
      (entry): entry is [string, string] => typeof entry[1] === 'string',
    ),
  );
  const initial = !Object.keys(clean).length ? { emisor: 'Repsol' } : clean;
  let result;
  try {
    result = await results(initial);
  } catch (error) {
    if (!(error instanceof SourceError)) throw error;
    result = (
      <p className="p-5 text-sm" role="alert">
        {error.message}
      </p>
    );
  }
  return (
    <>
      <Link className={linkStyle} href="/developers/mcp/cnmv">
        <Icon name="izquierda" size={12} />
        Ficha del conector CNMV
      </Link>
      <header className="mt-4 border-b border-border pb-6 sm:mt-7 sm:pb-8">
        <div className="flex items-center gap-4">
          <ServerLogo logo={{ src: '/organismos/cnmv.png' }} size="lg" />
          <div>
            <p className="text-sm font-medium text-muted-foreground">
              Comisión Nacional del Mercado de Valores
            </p>
            <h1 className="mt-1 font-heading text-fluid-32-52 leading-none">
              Operaciones de directivos
            </h1>
          </div>
        </div>
        <p className="mt-4 text-sm text-muted-foreground">
          Notificaciones de directivos y personas vinculadas, normalizadas por OpenInsider.
        </p>
      </header>
      <div className="mt-6 grid items-start gap-6 md:grid-cols-[15rem_minmax(0,1fr)] lg:grid-cols-[17rem_minmax(0,1fr)] lg:gap-9">
        <aside
          className={
            'min-w-0 rounded-2xl bg-muted/65 p-5 ' + (clean.registro ? 'max-md:order-last' : '')
          }
          aria-label="Filtros de búsqueda"
        >
          <h2 className="flex items-center gap-2 font-heading text-xl">
            <Icon name="buscar" />
            Buscar notificaciones
          </h2>
          <form method="get" action={path + '#consulta'} className="mt-5 grid gap-4">
            <input type="hidden" name="buscar" value="1" />
            <label className="grid min-w-0 gap-1.5 text-sm font-medium">
              Empresa
              <Input
                name="emisor"
                minLength={3}
                maxLength={255}
                defaultValue={initial.emisor ?? ''}
                placeholder="Todos los emisores"
              />
            </label>
            <div className="grid grid-cols-2 gap-2 md:grid-cols-1 md:gap-4">
              <label className="grid min-w-0 gap-1.5 text-sm font-medium">
                Publicadas desde
                <Input name="desde" type="date" defaultValue={clean.desde} />
              </label>
              <label className="grid min-w-0 gap-1.5 text-sm font-medium">
                Hasta
                <Input name="hasta" type="date" defaultValue={clean.hasta} />
              </label>
            </div>
            <Button type="submit" size="xl">
              Buscar notificaciones
            </Button>
          </form>
        </aside>
        <div
          id="consulta"
          className="min-w-0 scroll-mt-4 overflow-hidden rounded-2xl border border-border bg-background"
        >
          {result}
        </div>
      </div>
    </>
  );
}
