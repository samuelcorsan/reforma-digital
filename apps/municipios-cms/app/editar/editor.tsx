'use client';
import { useState, useSyncExternalStore, useTransition } from 'react';
import { Button } from '@reforma-digital/design/ui/button';
import { Input } from '@reforma-digital/design/ui/input';
import { Textarea } from '@reforma-digital/design/ui/textarea';
import {
  icons,
  kinds,
  pageSchema,
  contactLines,
  mediaCredit,
  type Page,
  type Media,
} from '@reforma-digital/municipios';
import { Blocks } from '@reforma-digital/municipios/blocks';
import { save } from '../actions';

type Block = NonNullable<Page['blocks']>[number];
type Links = Extract<Block, { blockType: 'enlaces' }>['items'];
const titles = {
  guia: 'Guía de opciones',
  texto: 'Texto',
  aviso: 'Aviso importante',
  listado: 'Listado automático',
  enlaces: 'Enlaces',
  archivo: 'Imagen o documento',
};
function Kind({ value, change }: { value: Page['kind']; change: (kind: Page['kind']) => void }) {
  return (
    <label>
      Tipo de contenido
      <select value={value} onChange={(e) => change(pageSchema.shape.kind.parse(e.target.value))}>
        {Object.entries(kinds).map(([v, label]) => (
          <option key={v} value={v}>
            {label}
          </option>
        ))}
      </select>
    </label>
  );
}
function Destinations({
  items,
  change,
  menu = false,
}: {
  items: Links;
  change: (next: Links) => void;
  menu?: boolean;
}) {
  return (
    <>
      {items.map((item, i) => {
        const patch = (data: Partial<Links[number]>) =>
          change(items.map((link, n) => (n === i ? { ...item, ...data } : link)));
        return (
          <div key={i} data-line="">
            <label>
              Nombre del enlace
              <Input value={item.label} onChange={(e) => patch({ label: e.target.value })} />
            </label>
            <label>
              Ruta o URL HTTPS
              <Input value={item.href} onChange={(e) => patch({ href: e.target.value })} />
            </label>
            {!menu && (
              <label>
                Icono
                <select
                  value={item.icon ?? ''}
                  onChange={(e) =>
                    patch({ icon: icons.find((value) => value === e.target.value) ?? null })
                  }
                >
                  <option value="">Sin icono</option>
                  {icons.map((icon) => (
                    <option key={icon}>{icon}</option>
                  ))}
                </select>
              </label>
            )}
            <Button variant="ghost" onClick={() => change(items.filter((_, n) => n !== i))}>
              Quitar enlace
            </Button>
          </div>
        );
      })}
      <Button variant="outline" onClick={() => change([...items, { label: '', href: '' }])}>
        Añadir enlace
      </Button>
    </>
  );
}
const emptyOption = () => ({ title: '', body: '', items: [] });
const subscribe = () => () => {};
export default function Editor({
  initial,
  version,
  pages,
  library,
  origin,
}: {
  initial: Page;
  version: number;
  pages: Page[];
  library: Media[];
  origin: string;
}) {
  const [page, setPage] = useState(initial);
  const [preview, setPreview] = useState(false);
  const [error, setError] = useState('');
  const [pending, start] = useTransition();
  // Al hidratar, React reemplazaba el texto escrito antes de conectar los controles.
  const ready = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  if (!ready) return <p role="status">Cargando editor…</p>;
  const patch = (data: Partial<Page>) => setPage({ ...page, ...data });
  const blocks = page.blocks ?? [];
  const settings = page.settings;
  const parsed = pageSchema.safeParse(page);
  const update = (i: number, block: Block) =>
    patch({ blocks: blocks.map((b, n) => (n === i ? block : b)) });
  const move = (i: number, j: number) => {
    const copy = blocks.slice();
    const item = copy.splice(i, 1)[0];
    if (item) {
      copy.splice(j, 0, item);
      patch({ blocks: copy });
    }
  };
  const append = (block: Block) => patch({ blocks: [...blocks, block] });
  const images = library.filter((m) => !m.filename.endsWith('.pdf'));
  const option = (m: Media) => (
    <option value={m.filename} key={m.filename}>
      {m.alt} – {mediaCredit(m)} ({m.filename.slice(0, 8)})
    </option>
  );
  function submit(action: string) {
    setError('');
    if (!parsed.success) {
      setError(
        'Revisa los campos obligatorios, fechas y enlaces. ' +
          parsed.error.issues.map((i) => i.path.join(' / ')).join(', '),
      );
      return;
    }
    start(async () => setError(await save({ page: parsed.data, version, action })));
  }
  return (
    <>
      <div data-tools="">
        <Button variant="outline" onClick={() => setPreview(!preview)}>
          {preview ? 'Seguir editando' : 'Vista previa'}
        </Button>
        <Button variant="outline" disabled={pending} onClick={() => submit('borrador')}>
          Guardar borrador
        </Button>
        <Button disabled={pending} onClick={() => submit('publicar')}>
          Publicar
        </Button>
        {version > 0 && !settings && (
          <Button
            variant="destructive"
            disabled={pending}
            onClick={() => {
              if (confirm('¿Retirar esta página de la web pública?')) submit('retirar');
            }}
          >
            Retirar
          </Button>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      {preview ? (
        parsed.success ? (
          <article data-portal="">
            <div data-wrap="" data-article="">
              <p>Vista previa privada</p>
              {settings && (
                <nav>
                  {settings.menu.map((l) => (
                    <a key={l.href} href={new URL(l.href, origin).href}>
                      {l.label}
                    </a>
                  ))}
                </nav>
              )}
              <h1>{page.title}</h1>
              <p>{page.summary}</p>
              {settings?.image && (
                <img src={'/archivos/' + settings.image.filename} alt={settings.image.alt} />
              )}
              <Blocks page={page} pages={pages} previewOrigin={origin} />
              {settings && <p className="whitespace-pre-line">{contactLines(settings)}</p>}
            </div>
          </article>
        ) : (
          <p role="alert">Completa los datos de la página antes de previsualizar.</p>
        )
      ) : (
        <>
          <label>
            Título
            <Input value={page.title} onChange={(e) => patch({ title: e.target.value })} />
          </label>
          <div data-line="">
            <label>
              Dirección sin barra inicial
              <Input
                readOnly={version > 0}
                placeholder="noticias/ejemplo"
                value={page.slug}
                onChange={(e) => patch({ slug: e.target.value })}
              />
            </label>
            <Kind value={page.kind} change={(kind) => patch({ kind })} />
          </div>
          <label>
            Entradilla y descripción para buscadores
            <Textarea value={page.summary} onChange={(e) => patch({ summary: e.target.value })} />
          </label>
          <div data-line="">
            <label>
              Fuente oficial HTTPS
              <Input
                type="url"
                value={page.source}
                onChange={(e) => patch({ source: e.target.value })}
              />
            </label>
            <label>
              Fecha de publicación o evento
              <Input
                type="date"
                value={page.date}
                onChange={(e) => patch({ date: e.target.value })}
              />
            </label>
            <label>
              Vigente hasta (opcional)
              <Input
                type="date"
                value={page.until ?? ''}
                onChange={(e) => patch({ until: e.target.value })}
              />
            </label>
          </div>
          {settings && (
            <details>
              <summary>Portada, navegación y contacto</summary>
              <label>
                Fotografía
                <select
                  value={settings.image?.filename ?? ''}
                  onChange={(e) =>
                    patch({
                      settings: {
                        ...settings,
                        image: images.find((m) => m.filename === e.target.value),
                      },
                    })
                  }
                >
                  <option value="">Sin fotografía</option>
                  {images.map(option)}
                </select>
              </label>
              <Destinations
                items={settings.menu}
                change={(menu) => patch({ settings: { ...settings, menu } })}
                menu
              />
              {(['address', 'email', 'phone', 'hours'] as const).map((field, index) => (
                <label key={field}>
                  {['Dirección', 'Correo electrónico', 'Teléfono', 'Horario'][index]}
                  <Input
                    value={settings[field] ?? ''}
                    onChange={(e) => patch({ settings: { ...settings, [field]: e.target.value } })}
                  />
                </label>
              ))}
            </details>
          )}
          <h2>Bloques</h2>
          {blocks.map((b, i) => (
            <fieldset key={i}>
              <legend>
                {i + 1}. {titles[b.blockType]}
              </legend>
              {b.blockType !== 'archivo' && (
                <label>
                  Encabezado
                  <Input
                    value={b.heading ?? ''}
                    onChange={(e) => update(i, { ...b, heading: e.target.value })}
                  />
                </label>
              )}
              {'body' in b && (
                <label>
                  Contenido
                  <Textarea
                    value={b.body}
                    onChange={(e) => update(i, { ...b, body: e.target.value })}
                  />
                </label>
              )}
              {b.blockType === 'guia' && (
                <>
                  {b.options.map((option, n) => {
                    const change = (patch: Partial<typeof option>) =>
                      update(i, {
                        ...b,
                        options: b.options.map((item, k) =>
                          k === n ? { ...item, ...patch } : item,
                        ),
                      });
                    return (
                      <fieldset key={n}>
                        <legend>Opción {n + 1}</legend>
                        <label>
                          Título de la opción
                          <Input
                            value={option.title}
                            onChange={(e) => change({ title: e.target.value })}
                          />
                        </label>
                        <label>
                          Dato destacado (opcional)
                          <Input
                            value={option.fact ?? ''}
                            onChange={(e) => change({ fact: e.target.value })}
                          />
                        </label>
                        <label>
                          Descripción
                          <Textarea
                            value={option.body}
                            onChange={(e) => change({ body: e.target.value })}
                          />
                        </label>
                        <Destinations items={option.items} change={(items) => change({ items })} />
                        <Button
                          variant="ghost"
                          disabled={b.options.length === 1}
                          onClick={() =>
                            update(i, { ...b, options: b.options.filter((_, k) => k !== n) })
                          }
                        >
                          Quitar opción
                        </Button>
                      </fieldset>
                    );
                  })}
                  <Button
                    variant="outline"
                    onClick={() => update(i, { ...b, options: [...b.options, emptyOption()] })}
                  >
                    Añadir opción
                  </Button>
                </>
              )}
              {b.blockType === 'listado' && (
                <Kind value={b.category} change={(category) => update(i, { ...b, category })} />
              )}
              {b.blockType === 'enlaces' && (
                <>
                  <label>
                    Presentación
                    <select
                      value={b.featured ? 'fotos' : 'lista'}
                      onChange={(e) => update(i, { ...b, featured: e.target.value === 'fotos' })}
                    >
                      <option value="lista">Lista de enlaces</option>
                      <option value="fotos">Foto y entradilla de las páginas enlazadas</option>
                    </select>
                  </label>
                  <Destinations items={b.items} change={(items) => update(i, { ...b, items })} />
                </>
              )}
              {b.blockType === 'archivo' && (
                <label>
                  Archivo
                  <select
                    value={b.media.filename}
                    onChange={(e) => {
                      const media = library.find((m) => m.filename === e.target.value);
                      if (media) update(i, { ...b, media });
                    }}
                  >
                    {library.map(option)}
                  </select>
                </label>
              )}
              <nav>
                <Button variant="ghost" disabled={!i} onClick={() => move(i, i - 1)}>
                  Subir
                </Button>
                <Button
                  variant="ghost"
                  disabled={i === blocks.length - 1}
                  onClick={() => move(i, i + 1)}
                >
                  Bajar
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => patch({ blocks: blocks.filter((_, n) => n !== i) })}
                >
                  Eliminar bloque
                </Button>
              </nav>
            </fieldset>
          ))}
          <h2>Añadir bloque</h2>
          <nav>
            <Button
              variant="outline"
              onClick={() => append({ blockType: 'guia', heading: '', options: [emptyOption()] })}
            >
              Guía de opciones
            </Button>
            <Button variant="outline" onClick={() => append({ blockType: 'texto', body: '' })}>
              Texto
            </Button>
            <Button
              variant="outline"
              onClick={() => append({ blockType: 'aviso', heading: '', body: '' })}
            >
              Aviso importante
            </Button>
            <Button
              variant="outline"
              onClick={() =>
                append({ blockType: 'enlaces', heading: '', items: [{ label: '', href: '' }] })
              }
            >
              Enlaces
            </Button>
            <Button
              variant="outline"
              onClick={() => append({ blockType: 'listado', heading: '', category: 'noticia' })}
            >
              Listado automático
            </Button>
            {library.length ? (
              <label>
                Imagen o documento
                <select
                  value=""
                  onChange={(event) => {
                    const media = library.find((m) => m.filename === event.target.value);
                    if (media) append({ blockType: 'archivo', media });
                  }}
                >
                  <option value="">Selecciona un archivo para añadirlo</option>
                  {library.map(option)}
                </select>
              </label>
            ) : (
              <a href="/medios">Subir un archivo</a>
            )}
          </nav>
        </>
      )}
    </>
  );
}
