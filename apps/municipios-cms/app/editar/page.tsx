import { notFound } from 'next/navigation';
import { project } from '@reforma-digital/municipios/project';
import { staff } from '../../session';
import { db, media, published, type Revision } from '../../db';
import Editor from './editor';

export default async function Edit({
  searchParams,
}: {
  searchParams: Promise<{ slug?: string; version?: string }>;
}) {
  await staff();
  const { slug, version } = await searchParams;
  const { rows } = await db().query<Revision>(
    'SELECT * FROM revisiones WHERE slug=$1 ORDER BY version DESC',
    [slug],
  );
  const latest = rows[0];
  const revision = version ? rows.find((r) => String(r.version) === version) : latest;
  if ((slug || version) && !revision) notFound();
  const site = project();
  return (
    <>
      <a href="/">← Contenidos</a>
      <h1>{revision?.body.title ?? 'Nueva página'}</h1>
      {latest && (
        <details>
          <summary>Historial de versiones</summary>
          {rows.map((row) => (
            <a
              data-item=""
              key={row.version}
              href={'/editar?slug=' + row.slug + '&version=' + row.version}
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
        pages={(await published()).pages}
        library={await media()}
        origin={site.origin}
      />
    </>
  );
}
