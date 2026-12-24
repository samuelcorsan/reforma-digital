import { sql, Kysely, PostgresDialect, type Transaction } from 'kysely';
import { Pool } from 'pg';
import { files, pageSchema, portal, type Page, mediaSchema } from '@reforma-digital/municipios';
import { project } from '@reforma-digital/municipios/project';

let pool: Pool | undefined;
export function db() {
  const connectionString = process.env.MUNICIPIOS_DATABASE_URL;
  if (!connectionString) throw Error('Falta MUNICIPIOS_DATABASE_URL');
  if (new URL(connectionString).username !== 'municipios_app')
    throw Error('Usa el rol municipal sin privilegios');
  return (pool ??= new Pool({ connectionString, max: 5, connectionTimeoutMillis: 5000 }));
}
let database: Kysely<unknown> | undefined;
export type Client = Transaction<unknown>;
export async function transaction<T>(
  municipio: string,
  work: (client: Client) => Promise<T>,
  isolation: 'read committed' | 'repeatable read' = 'read committed',
) {
  database ??= new Kysely<unknown>({ dialect: new PostgresDialect({ pool: db() }) });
  return database
    .transaction()
    .setIsolationLevel(isolation)
    .execute(async (client) => {
      await sql`SELECT set_config('app.municipio',${municipio},true)`.execute(client);
      return work(client);
    });
}

export type Revision = {
  slug: string;
  version: number;
  action: 'borrador' | 'publicar' | 'retirar';
  body: Page;
  created: Date;
  author: string;
};
export async function published(client: Client) {
  const { rows } = await sql<
    Pick<Revision, 'slug' | 'version' | 'action' | 'body'>
  >`SELECT DISTINCT ON (slug) slug,version,action,body FROM revisiones
 WHERE action <> 'borrador' ORDER BY slug, version DESC`.execute(client);
  return {
    pages: rows.filter((r) => r.action === 'publicar').map((r) => pageSchema.parse(r.body)),
    versions: Object.fromEntries(rows.map((r) => [r.slug, r.version])),
  };
}
export async function media(client: Client) {
  const result = await sql<{
    metadata: unknown;
  }>`SELECT metadata FROM archivos ORDER BY created DESC`.execute(client);
  return result.rows.map((row) => mediaSchema.parse(row.metadata));
}
export async function fileData(client: Client, filename: string) {
  const { rows } = await sql<{
    data: Buffer;
  }>`SELECT data FROM archivos WHERE filename=${filename}`.execute(client);
  return rows[0]?.data;
}
export async function enqueue(client: Client) {
  await sql`UPDATE portales SET solicitada=solicitada+1, pendiente=coalesce(pendiente,now()) WHERE municipio=current_setting('app.municipio')`.execute(
    client,
  );
}

export class EditorialError extends Error {}
export async function saveRevision(
  client: Client,
  municipio: string,
  origin: string,
  page: Page,
  version: number,
  action: Revision['action'],
  author: string,
) {
  // Los enlaces se validan sobre una versión coherente de este portal.
  await sql`SELECT 1 FROM portales WHERE municipio=${municipio} FOR UPDATE`.execute(client);
  const current = await sql<{
    version: number;
  }>`SELECT version FROM revisiones WHERE slug=${page.slug} ORDER BY version DESC LIMIT 1`.execute(
    client,
  );
  if ((current.rows[0]?.version ?? 0) !== version)
    throw new EditorialError('La dirección ya existe o hay otra versión. Vuelve a abrir la ficha.');
  for (const file of files(page)) {
    const result =
      await sql`SELECT 1 FROM archivos WHERE filename=${file.filename} AND metadata=${file}`.execute(
        client,
      );
    if (!result.rows.length) throw new EditorialError('Selecciona un archivo de la biblioteca.');
  }
  await sql`INSERT INTO revisiones(slug,version,action,body,author) VALUES (${page.slug},${version + 1},${action},${page},${author})`.execute(
    client,
  );
  if (action !== 'borrador') {
    const { pages } = await published(client);
    const site = project(municipio, origin);
    try {
      portal(site, pages);
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      throw new EditorialError(error.message);
    }
    await enqueue(client);
  }
}
