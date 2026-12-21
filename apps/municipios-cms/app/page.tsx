import { ButtonLink } from '@reforma-digital/design/ui/button-link';
import { kinds } from '@reforma-digital/municipios';
import { db, type Revision } from '../db';
import { staff } from '../session';
import { Exit } from './exit';
export default async function Dashboard({
  searchParams,
}: {
  searchParams: Promise<{ estado?: string }>;
}) {
  const user = await staff();
  const { estado } = await searchParams;
  const { rows } = await db().query<
    Pick<Revision, 'slug' | 'action' | 'body'> & { generated: boolean }
  >(`SELECT DISTINCT ON (slug) slug,action,body,
 ((i.generada->>slug)=version::text) IS TRUE AS generated
 FROM revisiones r CROSS JOIN instalacion i ORDER BY slug,version DESC`);
  return (
    <>
      <nav>
        <a href="/medios">Imágenes y documentos</a>
        {user.role === 'admin' && <a href="/usuarios">Usuarios</a>}
        <Exit />
      </nav>
      <div data-line="">
        <h1>Contenidos</h1>
        <ButtonLink href="/editar" size="xl">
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
      {rows
        .sort((a, b) => Number(b.slug === 'inicio') - Number(a.slug === 'inicio'))
        .map((r) => (
          <a key={r.slug} data-item="" href={'/editar?slug=' + r.slug}>
            <strong>{r.body.title}</strong>
            <span>{r.slug === 'inicio' ? 'Portada y ajustes' : kinds[r.body.kind]}</span>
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
    </>
  );
}
