import { sql } from 'kysely';
import { Portal } from '../portal';
import { notFound } from 'next/navigation';
import { project } from '@reforma-digital/municipios/project';
import { withAccess, type PortalParams } from '../../../../session';
import { media, published, type Revision } from '../../../../db';
import Editor from './editor';

export default async function Edit({
  params,
  searchParams,
}: PortalParams & {
  searchParams: Promise<{ slug?: string; version?: string }>;
}) {
  const { municipio } = await params;
  const base = '/m/' + municipio;
  return withAccess(municipio, async (client, { origen }) => {
    const { slug, version } = await searchParams;
    const { rows } =
      await sql<Revision>`SELECT * FROM revisiones WHERE slug=${slug ?? null} ORDER BY version DESC`.execute(
        client,
      );
    const latest = rows[0];
    const revision = version ? rows.find((r) => String(r.version) === version) : latest;
    if ((slug || version) && !revision) notFound();
    const site = project(municipio, origen);
    return (
      <>
        <Portal municipio={municipio} origen={origen} />
        <a href={base}>← Contenidos</a>
        <h1>{revision?.body.title ?? 'Nueva página'}</h1>
        {latest && (
          <details>
            <summary>Historial de versiones</summary>
            {rows.map((row) => (
              <a
                data-item=""
                key={row.version}
                href={base + '/editar?slug=' + row.slug + '&version=' + row.version}
              >
                Versión {row.version} · {row.action} · {row.author} ·{' '}
                {row.created.toLocaleString('es-ES', { timeZone: 'Europe/Madrid' })}
              </a>
            ))}
          </details>
        )}
        {revision !== latest && (
          <p role="status">
            Revisando una versión anterior. Guárdala como borrador para restaurarla.
          </p>
        )}
        <Editor
          municipio={municipio}
          key={revision?.version}
          initial={
            revision?.body ?? {
              slug: '',
              title: '',
              kind: 'pagina',
              summary: '',
              date: new Date().toISOString().slice(0, 10),
              source: site.official,
            }
          }
          version={latest?.version ?? 0}
          pages={(await published(client)).pages}
          library={await media(client)}
          origin={site.origin}
        />
      </>
    );
  });
}
