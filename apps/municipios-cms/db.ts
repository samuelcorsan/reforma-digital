import { Pool, type PoolClient } from 'pg';
import { files, pageSchema, portal, type Page, mediaSchema } from '@reforma-digital/municipios';
import { id, project } from '@reforma-digital/municipios/project';

let pool: Pool | undefined;
export function db() {
  const connectionString = process.env.MUNICIPIOS_DATABASE_URL;
  if (!connectionString) throw Error('Falta MUNICIPIOS_DATABASE_URL');
  return (pool ??= new Pool({ connectionString, max: 5, connectionTimeoutMillis: 5000 }));
}
export async function transaction<T>(work: (client: PoolClient) => Promise<T>) {
  const client = await db().connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export type Revision = {
  slug: string;
  version: number;
  action: 'borrador' | 'publicar' | 'retirar';
  body: Page;
  created: Date;
  author: string;
};
export async function published(client: Pool | PoolClient = db()) {
  const { rows } = await client.query<
    Pick<Revision, 'slug' | 'version' | 'action' | 'body'>
  >(`SELECT DISTINCT ON (slug) slug,version,action,body FROM revisiones
 WHERE action <> 'borrador' ORDER BY slug, version DESC`);
  return {
    pages: rows.filter((r) => r.action === 'publicar').map((r) => pageSchema.parse(r.body)),
    versions: Object.fromEntries(rows.map((r) => [r.slug, r.version])),
  };
}
export async function media() {
  const result = await db().query<{ metadata: unknown }>(
    'SELECT metadata FROM archivos ORDER BY created DESC',
  );
  return result.rows.map((row) => mediaSchema.parse(row.metadata));
}
export async function fileData(filename: string) {
  const { rows } = await db().query<{ data: Buffer }>(
    'SELECT data FROM archivos WHERE filename=$1',
    [filename],
  );
  return rows[0]?.data;
}
export async function checkSite(client: Pool | PoolClient = db()) {
  const result = await client.query('SELECT 1 FROM instalacion WHERE municipio=$1', [id]);
  if (!result.rowCount) throw Error('La base de datos no pertenece a este municipio');
}

export class EditorialError extends Error {}
export async function saveRevision(
  page: Page,
  version: number,
  action: Revision['action'],
  author: string,
) {
  await transaction(async (client) => {
    // Serializa la validación del grafo de enlaces con el cambio que se va a publicar.
    await client.query('LOCK TABLE revisiones IN SHARE ROW EXCLUSIVE MODE');
    const current = await client.query<{ version: number }>(
      'SELECT version FROM revisiones WHERE slug=$1 ORDER BY version DESC LIMIT 1',
      [page.slug],
    );
    if ((current.rows[0]?.version ?? 0) !== version)
      throw new EditorialError(
        'La dirección ya existe o hay otra versión. Vuelve a abrir la ficha.',
      );
    for (const file of files(page)) {
      const result = await client.query(
        'SELECT 1 FROM archivos WHERE filename=$1 AND metadata=$2',
        [file.filename, file],
      );
      if (!result.rowCount) throw new EditorialError('Selecciona un archivo de la biblioteca.');
    }
    await client.query(
      'INSERT INTO revisiones(slug,version,action,body,author) VALUES ($1,$2,$3,$4,$5)',
      [page.slug, version + 1, action, page, author],
    );
    if (action !== 'borrador') {
      const { pages } = await published(client);
      const site = project();
      try {
        portal(site, pages);
      } catch (error) {
        if (!(error instanceof Error)) throw error;
        throw new EditorialError(error.message);
      }
    }
  });
}
