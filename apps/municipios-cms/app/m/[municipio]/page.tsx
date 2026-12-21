import { sql } from 'kysely';
import { Portal } from './portal';
import { ButtonLink } from '@reforma-digital/design/ui/button-link';
import { kinds } from '@reforma-digital/municipios';
import { notFound } from 'next/navigation';
import type { Revision } from '../../../db';
import { withAccess, type PortalParams } from '../../../session';
export default async function Dashboard({
  params,
  searchParams,
}: PortalParams & {
  searchParams: Promise<{ estado?: string; pagina?: string }>;
}) {
  const { municipio } = await params;
  const base = '/m/' + municipio;
  return withAccess(municipio, async (client, { origen, rol }) => {
    const { estado, pagina } = await searchParams;
    const page = Number(pagina ?? 1);
    if (!Number.isSafeInteger(page) || page < 1 || page > 1000000) notFound();
    const limit = 25;
    const { rows } = await sql<
      Pick<Revision, 'slug' | 'action'> &
        Pick<Revision['body'], 'title' | 'kind'> & { generated: boolean }
    >`SELECT slug,action,body->>'title' AS title, body->>'kind' AS kind,
    ((p.generada->>slug)=version::text) IS TRUE AS generated
    FROM (SELECT DISTINCT ON (slug) municipio,slug,action,body,version FROM revisiones ORDER BY slug,version DESC) r
    JOIN portales p USING(municipio)
    ORDER BY (slug='inicio') DESC,slug LIMIT ${limit + 1} OFFSET ${(page - 1) * limit}`.execute(
      client,
    );
    return (
      <>
        <Portal municipio={municipio} origen={origen} />
        <nav>
          <a href={base + '/medios'}>Imágenes y documentos</a>
          {rol === 'admin' && <a href={base + '/usuarios'}>Usuarios</a>}
        </nav>
        <div data-line="">
          <h1>Contenidos</h1>
          <ButtonLink href={base + '/editar'} size="xl">
            Nueva página
          </ButtonLink>
        </div>
        {estado && (
          <p role="status">
            {estado === 'borrador'
              ? 'Borrador guardado. La web pública sigue igual.'
              : estado === 'retirar'
                ? 'Retirada guardada. Se actualizará la web.'
                : 'Publicación solicitada. El portal se actualizará al terminar la generación.'}
          </p>
        )}
        {rows.slice(0, limit).map((r) => (
          <a key={r.slug} data-item="" href={base + '/editar?slug=' + r.slug}>
            <strong>{r.title}</strong>
            <span>{r.slug === 'inicio' ? 'Portada y ajustes' : kinds[r.kind]}</span>
            <span>
              {r.action === 'borrador'
                ? 'Borrador'
                : r.action === 'publicar'
                  ? r.generated
                    ? 'Publicado'
                    : 'Publicación pendiente'
                  : r.generated
                    ? 'Retirado'
                    : 'Retirada pendiente'}
            </span>
          </a>
        ))}
        <nav aria-label="Páginas de contenidos">
          {page > 1 && <a href={base + '?pagina=' + (page - 1)}>Anterior</a>}
          {rows.length > limit && <a href={base + '?pagina=' + (page + 1)}>Siguiente</a>}
        </nav>
      </>
    );
  });
}
