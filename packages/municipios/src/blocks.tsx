import { Acceso, Aviso, Entrada } from '@reforma-digital/design/ui/municipal';
import { entries, fecha, pathOf, type Page } from './index';

export function Blocks({
  page,
  pages,
  preview,
}: {
  page: Page;
  pages: Page[];
  preview?: { origin: string; municipio: string };
}) {
  const href = (path: string) => (preview ? new URL(path, preview.origin).href : path);
  const mediaPath = preview ? '/m/' + preview.municipio + '/archivos/' : '/media/';
  return (
    <div data-slot="municipal-blocks">
      {page.blocks?.map((b, i) => {
        switch (b.blockType) {
          case 'texto':
            return (
              <section key={i}>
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
          case 'enlaces':
            return (
              <section key={i}>
                <h2>{b.heading}</h2>
                <div data-slot="municipal-links">
                  {b.items.map((l) => (
                    <Acceso key={l.href} href={href(l.href)} icon={l.icon}>
                      {l.label}
                    </Acceso>
                  ))}
                </div>
              </section>
            );
          case 'archivo': {
            const m = b.media;
            const src = mediaPath + encodeURIComponent(m.filename);
            return (
              <figure key={i}>
                {m.filename.toLowerCase().endsWith('.pdf') ? (
                  <Acceso href={src} icon="documento">
                    {m.alt} · PDF
                  </Acceso>
                ) : (
                  <img src={src} alt={m.alt} loading="lazy" />
                )}
                <figcaption>
                  <a href={m.source}>{m.credit}</a>
                </figcaption>
              </figure>
            );
          }
          case 'listado': {
            const items = entries(pages, b.category, page);
            return (
              <section key={i}>
                <h2>{b.heading}</h2>
                {items.length ? (
                  items.map((item) => (
                    <Entrada
                      key={item.slug}
                      href={href(pathOf(item))}
                      title={item.title}
                      date={item.date}
                    >
                      {fecha(item.date)}
                    </Entrada>
                  ))
                ) : (
                  <p>Sin entradas publicadas.</p>
                )}
              </section>
            );
          }
        }
      })}
    </div>
  );
}
