'use client';

import {
  useCallback,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type ReactNode,
} from 'react';
import { Badge } from '@reforma-digital/design/ui/badge';
import { Button } from '@reforma-digital/design/ui/button';
import { Card, CardContent, CardHeader } from '@reforma-digital/design/ui/card';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@reforma-digital/design/ui/collapsible';
import { Input } from '@reforma-digital/design/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@reforma-digital/design/ui/table';
import { cn } from '@reforma-digital/design/lib/utils';
import type { Endpoint } from '../../lib/developers/api';
import { tryFields, tryRequest, type TryField } from '../../lib/developers/try';
import { Icon } from '../brand/icon';
import { DateField } from './date-field';
import { Texto } from './texto';

export type ApiGroup = { title: string; links: readonly (readonly [string, string])[] };

const linkClass =
  'flex min-h-11 items-center rounded-lg px-3 text-sm no-underline hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground';

// La sección visible no es estado de React: la decide el scroll. Se cachea porque
// getSnapshot tiene que devolver el mismo valor mientras no haya otro evento.
let sectionSnapshot: string | null = null;

function sectionInView(ids: readonly string[]): string {
  const first = ids[0] ?? '';
  if (typeof document === 'undefined') return first;
  const last = ids[ids.length - 1];
  const nearEnd =
    window.scrollY > 0 &&
    window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 48;
  if (nearEnd && last) return last;
  // La última sección cuyo título ya pasó por debajo de la cabecera.
  const passed = ids.filter((id) => {
    const el = document.getElementById(id);
    return el !== null && el.getBoundingClientRect().top <= 140;
  });
  return passed[passed.length - 1] ?? first;
}

function useCurrent(ids: readonly string[]) {
  const idsRef = useRef(ids);
  idsRef.current = ids;
  const subscribe = useCallback((onStoreChange: () => void) => {
    const update = () => {
      const next = sectionInView(idsRef.current);
      if (next === sectionSnapshot) return;
      sectionSnapshot = next;
      onStoreChange();
    };
    // Tras el primer pintado: el ancla ya movió el scroll y las secciones están en el DOM.
    const frame = requestAnimationFrame(update);
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('hashchange', update);
    window.addEventListener('resize', update);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', update);
      window.removeEventListener('hashchange', update);
      window.removeEventListener('resize', update);
    };
  }, []);
  const getSnapshot = useCallback(() => {
    sectionSnapshot ??= sectionInView(idsRef.current);
    return sectionSnapshot;
  }, []);
  return useSyncExternalStore(subscribe, getSnapshot, () => ids[0] ?? '');
}

function Groups({
  groups,
  current,
  onPick,
}: {
  groups: readonly ApiGroup[];
  current: string;
  onPick?: () => void;
}) {
  return (
    <div className="[&_a[aria-current=location]]:bg-muted [&_a[aria-current=location]]:font-medium">
      {groups.map((group) => (
        <div key={group.title} className="mb-6 last:mb-0">
          <p className="mb-2 px-3 font-mono text-xs uppercase tracking-wider text-muted-foreground">
            {group.title}
          </p>
          <ul className="grid gap-0.5">
            {group.links.map(([id, label]) => (
              <li key={id}>
                <a
                  href={`#${id}`}
                  onClick={onPick}
                  aria-current={id === current ? 'location' : undefined}
                  className={linkClass}
                >
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

/** Barra de la documentación: fija al bajar, y en un desplegable por debajo de 1100 px. */
export function ApiFrame({
  groups,
  children,
}: {
  groups: readonly ApiGroup[];
  children: ReactNode;
}) {
  const current = useCurrent(groups.flatMap((group) => group.links.map(([id]) => id)));
  const [open, setOpen] = useState(false);
  const label =
    groups.flatMap((group) => group.links).find(([id]) => id === current)?.[1] ?? 'Introducción';
  return (
    <div className="mx-auto max-w-(--container-content) px-(--page-gutter) min-[1100px]:grid min-[1100px]:max-w-(--api-ancho) min-[1100px]:grid-cols-[232px_minmax(0,1fr)] min-[1100px]:gap-x-12 [--api-ancho:calc(var(--container-content)+280px)]">
      <div className="hidden pt-16 min-[1100px]:block">
        <nav
          aria-label="Documentación de la API"
          className="sticky top-24 max-h-[calc(100dvh-8rem)] overflow-y-auto"
        >
          <Groups groups={groups} current={current} />
        </nav>
      </div>
      <main id="main" tabIndex={-1} className="@container min-w-0 pt-16 pb-20">
        <Collapsible
          open={open}
          onOpenChange={setOpen}
          className="mb-8 w-fit max-w-full rounded-xl ring-1 ring-border min-[1100px]:hidden"
        >
          <CollapsibleTrigger className="group flex min-h-12 w-full items-center justify-between gap-3 px-4 text-left text-15 font-medium">
            <span className="min-w-0 truncate">
              <span className="text-muted-foreground">En esta página · </span>
              {label}
            </span>
            <span aria-hidden="true" className="flex group-data-open:rotate-180">
              <Icon name="abajo" size={16} />
            </span>
          </CollapsibleTrigger>
          <CollapsibleContent className="border-t border-border p-2">
            <nav aria-label="Documentación de la API">
              <Groups groups={groups} current={current} onPick={() => setOpen(false)} />
            </nav>
          </CollapsibleContent>
        </Collapsible>
        {children}
      </main>
    </div>
  );
}

// ponytail: el panel enseña el principio; un dataset entero no cabe aquí.
const PREVIEW = 12_000;

type Result = { status: number; statusText: string; body: string; truncated: boolean };

async function responseBody(response: Response): Promise<Pick<Result, 'body' | 'truncated'>> {
  const type = response.headers.get('content-type') ?? '';
  if (!type.includes('json') && !type.startsWith('text/')) {
    const size = response.headers.get('content-length');
    if (response.body) await response.body.cancel();
    return {
      body: `La respuesta no es JSON (${type || 'sin tipo'}${size ? `, ${size} bytes` : ''}).`,
      truncated: false,
    };
  }
  const reader = response.body?.getReader();
  if (!reader) return { body: 'Sin cuerpo.', truncated: false };
  const decoder = new TextDecoder();
  let raw = '';
  let truncated = false;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    raw += decoder.decode(value, { stream: true });
    if (raw.length > PREVIEW) {
      truncated = true;
      break;
    }
  }
  raw += decoder.decode();
  if (truncated) {
    raw = raw.slice(0, PREVIEW);
    await reader.cancel();
  }
  if (!raw) return { body: 'Sin cuerpo.', truncated: false };
  if (!truncated && type.includes('json')) {
    try {
      raw = JSON.stringify(JSON.parse(raw), null, 2);
    } catch {
      // Decía ser JSON y no lo era: se muestra el cuerpo tal cual.
    }
  }
  return { body: raw, truncated };
}

const mono = 'font-mono text-em-90';
const subheading = 'mt-8 mb-3 text-sm font-semibold';

function ParamRow({
  endpoint,
  field,
  form,
  value,
  onChange,
}: {
  endpoint: string;
  field: TryField;
  form: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const id = `probar-${endpoint}-${field.kind}-${field.name}`;
  return (
    <TableRow>
      <TableCell>
        <label htmlFor={id}>
          <code className={mono}>{field.name}</code>{' '}
          <span className="text-xs text-muted-foreground">{field.type}</span>
        </label>
      </TableCell>
      <TableCell className="whitespace-normal">
        {field.text ? <Texto text={field.text} /> : '—'}
      </TableCell>
      <TableCell>{field.value ? <code className={mono}>{field.value}</code> : '—'}</TableCell>
      <TableCell className="min-w-36">
        {field.type === 'fecha' ? (
          <DateField id={id} value={value} onChange={onChange} />
        ) : (
          <Input
            id={id}
            form={form}
            type="text"
            inputMode={field.type === 'entero' ? 'numeric' : undefined}
            value={value}
            maxLength={field.maxLength}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            onChange={(event) => onChange(event.target.value)}
          />
        )}
      </TableCell>
    </TableRow>
  );
}

/** Documentación + panel para lanzar un GET del endpoint contra esta misma web. */
export function TryIt({
  endpoint,
  intro,
  response,
  children,
}: {
  endpoint: Endpoint;
  intro: ReactNode;
  response?: ReactNode;
  children: ReactNode;
}) {
  const fields = tryFields(endpoint);
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(fields.map((field) => [field.name, field.value])),
  );
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<Result>();
  const abort = useRef<AbortController | null>(null);

  const call = tryRequest(endpoint, values);
  const shown = 'url' in call ? call.url : `/api/congreso${endpoint.path}`;
  const form = `probar-${endpoint.id}`;

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    abort.current?.abort();
    if ('error' in call) {
      setResult({ status: 0, statusText: '', body: call.error, truncated: false });
      return;
    }
    const control = new AbortController();
    abort.current = control;
    setPending(true);
    void (async () => {
      try {
        const response = await fetch(call.url, {
          headers: { accept: 'application/json' },
          cache: 'no-store',
          signal: control.signal,
        });
        const body = await responseBody(response);
        if (control.signal.aborted) return;
        setResult({ status: response.status, statusText: response.statusText, ...body });
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        if (!(error instanceof TypeError)) throw error;
        if (control.signal.aborted) return;
        setResult({
          status: 0,
          statusText: '',
          body: 'No se ha podido completar la petición.',
          truncated: false,
        });
      } finally {
        if (abort.current === control) setPending(false);
      }
    })();
  }

  return (
    <div className="grid items-start gap-8 @4xl:grid-cols-[minmax(0,1fr)_minmax(20rem,22rem)]">
      <div className="min-w-0">
        {intro}
        {fields.length > 0 && (
          <>
            <h3 className={subheading}>Parámetros</h3>
            <Table variant="muted" className="my-4">
              <TableHeader>
                <TableRow>
                  <TableHead>Parámetro</TableHead>
                  <TableHead className="w-full">Descripción</TableHead>
                  <TableHead>Por defecto</TableHead>
                  <TableHead className="w-36">Valor</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {fields.map((field) => (
                  <ParamRow
                    key={`${field.kind}-${field.name}`}
                    endpoint={endpoint.id}
                    field={field}
                    form={form}
                    value={values[field.name] ?? ''}
                    onChange={(value) =>
                      setValues((current) => ({ ...current, [field.name]: value }))
                    }
                  />
                ))}
              </TableBody>
            </Table>
          </>
        )}
        {response}
      </div>
      <aside
        aria-label={`Probar ${endpoint.title}`}
        className="min-w-0 @4xl:sticky @4xl:top-24 @4xl:max-h-[calc(100dvh-8rem)] @4xl:self-start @4xl:overflow-y-auto"
      >
        <Card size="sm" render={<form id={form} data-size="sm" onSubmit={onSubmit} />}>
          <CardHeader>
            <div className="flex min-w-0 items-center gap-2">
              <Badge className="shrink-0">GET</Badge>
              <code className="min-w-0 flex-1 overflow-x-auto font-mono text-sm whitespace-nowrap [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {shown}
              </code>
              <Button
                type="submit"
                size="icon"
                disabled={pending}
                aria-label={pending ? 'Enviando…' : 'Enviar'}
              >
                <Icon name="enviar" size={16} />
              </Button>
            </div>
          </CardHeader>
          {(pending || result) && (
            <div aria-live="polite">
              <CardContent>
                {pending && <p>Enviando…</p>}
                {!pending &&
                  result &&
                  (result.status === 0 ? (
                    <p role="alert">{result.body}</p>
                  ) : (
                    <>
                      <p
                        className={cn(
                          'mb-2 font-mono text-sm',
                          result.status >= 400 && 'text-destructive',
                        )}
                      >
                        HTTP {result.status} {result.statusText}
                      </p>
                      <pre className="max-h-80 overflow-auto rounded-xl bg-muted p-3 font-mono text-13 leading-relaxed whitespace-pre-wrap break-words">
                        {result.body}
                      </pre>
                      {result.truncated && (
                        <p className="mt-2 text-sm text-muted-foreground">
                          Mostrando el principio de la respuesta.
                        </p>
                      )}
                    </>
                  ))}
              </CardContent>
            </div>
          )}
        </Card>
        {children}
      </aside>
    </div>
  );
}
