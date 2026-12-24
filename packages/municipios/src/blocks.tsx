import { Acceso, Aviso, Entrada, Opcion, Video } from '@reforma-digital/design/ui/municipal';
import { entries, fecha, highlight, mediaCredit, pathOf, type Page } from './index';

const isDocument = (url: string) => /\.(pdf|docx?)(?:[?#]|$)/i.test(url);

export function Blocks({
  page,
  pages,
  previewOrigin,
}: {
  page: Page;
  pages: Page[];
  previewOrigin?: string;
}) {
  const href = (path: string) => (previewOrigin ? new URL(path, previewOrigin).href : path);
  const mediaPath = previewOrigin ? '/archivos/' : '/media/';
  return (
    <div data-slot="municipal-blocks">
      {page.blocks?.map((b, i) => {
        switch (b.blockType) {
          case 'texto':
            return (
              <section key={i} id={`seccion-${i}`}>
                {b.heading && <h2>{b.heading}</h2>}
                <p>{b.body}</p>
              </section>
            );
          case 'aviso':
            return (
              <Aviso key={i} title={b.heading}>
                {b.body}
              </Aviso>
            );
          case 'guia':
            return (
              <section key={i} id={`seccion-${i}`} data-guide="">
                <h2>{b.heading}</h2>
                <div>
                  {b.options.map((o, n) => (
                    <Opcion key={n} title={o.title} fact={o.fact} expanded={n === 0}>
                      <p>{o.body}</p>
                      {o.items.map((l) => (
                        <Acceso
                          key={l.href}
                          href={href(l.href)}
                          icon={l.icon}
                          external={!l.href.startsWith('/')}
                        >
                          {l.label}
                        </Acceso>
                      ))}
                    </Opcion>
                  ))}
                </div>
              </section>
            );
          case 'enlaces':
            return (
              <section
                key={i}
                id={`seccion-${i}`}
                data-featured={b.featured || undefined}
                data-year={/^\d{4}$/.test(b.heading) ? b.heading : undefined}
                data-documents={b.items.some((l) => isDocument(l.href)) || undefined}
                data-shortcuts={(!b.featured && page.slug === 'inicio' && i === 0) || undefined}
              >
                <h2>{b.heading}</h2>
                <div data-slot="municipal-links">
                  {b.items.map((l) => {
                    const feature = b.featured && highlight(pages, l.href);
                    if (feature) {
                      const { image, summary } = feature;
                      return (
                        <a key={l.href} data-slot="municipal-feature" href={href(l.href)}>
                          {image && (
                            <img src={mediaPath + image.filename} alt={image.alt} loading="lazy" />
                          )}
                          <h3>{l.label}</h3>
                          <p>{summary}</p>
                        </a>
                      );
                    }
                    const video = /^https:\/\/www\.youtube\.com\/watch\?v=([\w-]{11})$/.exec(
                      l.href,
                    );
                    if (video?.[1]) {
                      return <Video key={l.href} id={video[1]} href={l.href} title={l.label} />;
                    }
                    return (
                      <Acceso
                        document={isDocument(l.href)}
                        key={l.href}
                        href={href(l.href)}
                        icon={l.icon}
                        external={!l.href.startsWith('/')}
                      >
                        {l.label}
                      </Acceso>
                    );
                  })}
                </div>
              </section>
            );
          case 'archivo': {
            const m = b.media;
            const src = mediaPath + encodeURIComponent(m.filename);
            if (!m.filename.toLowerCase().endsWith('.pdf')) {
              return (
                <figure key={i}>
                  <img src={src} alt={m.alt} loading="lazy" />
                </figure>
              );
            }
            return (
              <figure key={i} data-document="">
                <Acceso href={src} icon="documento">
                  {m.alt} (PDF)
                </Acceso>
                <figcaption>
                  <a href={m.source}>{mediaCredit(m)}</a>
                </figcaption>
              </figure>
            );
          }
          case 'listado': {
            const chronological = ['noticia', 'evento', 'bando'].includes(b.category);
            const items = entries(pages, b.category, page);
            return (
              <section key={i} id={`seccion-${i}`} data-listing={b.category}>
                <h2>{b.heading}</h2>
                <div>
                  {items.length > 10 && chronological && (
                    <nav aria-label={b.heading + ' por año'}>
                      {Array.from(new Set(items.map((item) => item.date.slice(0, 4))), (year) => (
                        <a key={year} href={`#lista-${i}-${year}`}>
                          {year}
                        </a>
                      ))}
                    </nav>
                  )}
                  {items.length ? (
                    items.map((item, index) =>
                      !chronological ? (
                        <a key={item.slug} href={href(pathOf(item))} data-slot="municipal-service">
                          <h3>{item.title}</h3>
                          <p>{item.summary}</p>
                        </a>
                      ) : (
                        <Entrada
                          key={item.slug}
                          id={
                            item.date.slice(0, 4) === items[index - 1]?.date.slice(0, 4)
                              ? undefined
                              : `lista-${i}-${item.date.slice(0, 4)}`
                          }
                          href={href(pathOf(item))}
                          title={item.title}
                          summary={item.summary}
                          date={item.date}
                        >
                          {b.category === 'evento' ? (
                            <>
                              <strong>{Number(item.date.slice(-2))}</strong>{' '}
                              {new Intl.DateTimeFormat('es-ES', {
                                month: 'long',
                                year: 'numeric',
                                timeZone: 'UTC',
                              }).format(new Date(item.date))}
                            </>
                          ) : (
                            fecha(item.date)
                          )}
                        </Entrada>
                      ),
                    )
                  ) : (
                    <p>Sin entradas publicadas.</p>
                  )}
                </div>
              </section>
            );
          }
        }
      })}
    </div>
  );
}
