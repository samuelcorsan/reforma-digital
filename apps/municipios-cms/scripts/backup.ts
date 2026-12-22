import { createReadStream, createWriteStream, existsSync } from 'node:fs';
import { chmod, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { isAbsolute, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Decrypter, Encrypter } from 'age-encryption';
import { sql } from 'kysely';
import type { PoolClient } from 'pg';
import { z } from 'zod';
import { identity, portal } from '@reforma-digital/municipios';
import { directory, id } from '@reforma-digital/municipios/project';
import { transaction, type Client } from '../db';

const header = z.object({
  version: z.literal(1),
  municipio: z.literal(id),
  config: identity,
  theme: z.string(),
  crest: z.string().nullable(),
});
const tables = ['user', 'account', 'archivos', 'revisiones'] as const;
const record = z.tuple([z.enum(tables), z.looseObject({ municipio: z.literal(id) })]);

function options() {
  const { MUNICIPIOS_BACKUP_FILE: file, MUNICIPIOS_BACKUP_PASSWORD: password } = process.env;
  if (!process.env.MUNICIPIO || !file || !isAbsolute(file) || !password || password.length < 32)
    throw Error(
      'Indica el municipio, la ruta absoluta de la copia y una clave de al menos 32 caracteres',
    );
  return { file, password };
}

async function branding() {
  const config = identity.parse(
    JSON.parse(await readFile(resolve(directory, 'config.json'), 'utf8')),
  );
  const theme = await readFile(resolve(directory, 'theme.css'), 'utf8');
  const crest = config.crest
    ? await readFile(resolve(directory, 'assets/escudo.svg'), 'utf8')
    : null;
  return { version: 1, municipio: id, config, theme, crest };
}

function stream(source: AsyncIterable<Uint8Array>) {
  const iterator = source[Symbol.asyncIterator]();
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      const item = await iterator.next();
      if (item.done) controller.close();
      else controller.enqueue(item.value);
    },
    async cancel() {
      await iterator.return?.();
    },
  });
}

async function* chunks(source: ReadableStream<Uint8Array>) {
  const reader = source.getReader();
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) return;
      yield chunk.value;
    }
  } finally {
    reader.releaseLock();
  }
}

// Espera la inserción antes de leer más archivos. Cada fila puede contener un PDF en hexadecimal.
async function* lines(source: ReadableStream<Uint8Array>) {
  let pending = '';
  const decoder = new TextDecoder('utf-8', { fatal: true });
  for await (const bytes of chunks(source)) {
    const chunk = decoder.decode(bytes, { stream: true });
    let start = 0;
    for (let end = chunk.indexOf('\n'); end !== -1; end = chunk.indexOf('\n', start)) {
      yield pending + chunk.slice(start, end);
      pending = '';
      start = end + 1;
    }
    pending += chunk.slice(start);
  }
  if (decoder.decode() || pending) throw Error('Registro incompleto en la copia municipal');
}

async function* records(client: Client) {
  if (!(await sql`SELECT 1 FROM portales WHERE municipio=${id}`.execute(client)).rows.length)
    throw Error('Municipio desconocido');
  yield Buffer.from(JSON.stringify(await branding()) + '\n');
  for (const table of tables) {
    // Solo las credenciales locales son portables. No se transfieren tokens de proveedores.
    const rows =
      table === 'account'
        ? sql`SELECT id,"accountId","providerId","userId",password,"createdAt","updatedAt",municipio FROM account WHERE "providerId"='credential'`
        : sql`SELECT * FROM ${sql.table(table)}`;
    await sql`DECLARE copia NO SCROLL CURSOR FOR SELECT row_to_json(r)::text AS data FROM (${rows}) r`.execute(
      client,
    );
    for (;;) {
      const result = await sql<{ data: string }>`FETCH NEXT FROM copia`.execute(client);
      const row = result.rows[0];
      if (!row) break;
      yield Buffer.from(`["${table}",${row.data}]\n`);
    }
    await sql`CLOSE copia`.execute(client);
  }
}

export async function exportSite() {
  const { file, password } = options();
  const encoder = new Encrypter();
  encoder.setPassphrase(password);
  await transaction(
    id,
    async (client) => {
      const encrypted = await encoder.encrypt(stream(records(client)));
      await pipeline(chunks(encrypted), createWriteStream(file, { flags: 'wx', mode: 0o600 }));
    },
    'repeatable read',
  );
}

async function installBranding(data: z.infer<typeof header>) {
  if (existsSync(directory)) {
    if (JSON.stringify(await branding()) !== JSON.stringify(data))
      throw Error('La identidad del municipio en destino es diferente');
    return;
  }
  const staging = await mkdtemp(directory + '-');
  try {
    // La imagen lee los archivos públicos con un UID distinto incluso con umask 077.
    const assets = resolve(staging, 'assets');
    await mkdir(assets);
    const write = async (name: string, content: string) => {
      const file = resolve(staging, name);
      await writeFile(file, content);
      await chmod(file, 0o644);
    };
    await write('config.json', JSON.stringify(data.config, null, 2) + '\n');
    await write('theme.css', data.theme);
    if (data.crest !== null) await write('assets/escudo.svg', data.crest);
    await chmod(assets, 0o755);
    await chmod(staging, 0o755);
    await rename(staging, directory);
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

export async function restoreSite(client: PoolClient) {
  const { file, password } = options();
  const decoder = new Decrypter();
  decoder.addPassphrase(password);
  const input = createReadStream(file);
  let data: z.infer<typeof header> | undefined;
  await client.query('SET LOCAL ROLE municipios_app');
  try {
    const decrypted = await decoder.decrypt(stream(input));
    for await (const line of lines(decrypted)) {
      if (!data) {
        data = header.parse(JSON.parse(line));
        continue;
      }
      const [table, row] = record.parse(JSON.parse(line));
      await client.query(
        `INSERT INTO "${table}" SELECT * FROM jsonb_populate_record(NULL::"${table}",$1)`,
        [row],
      );
    }
  } finally {
    input.destroy();
  }
  if (!data) throw Error('Falta la identidad del municipio');
  const admin = await client.query(
    `SELECT 1 FROM "user" u JOIN account a ON a."userId"=u.id WHERE u.role='admin' AND u.banned IS NOT TRUE AND a."providerId"='credential' AND a.password IS NOT NULL LIMIT 1`,
  );
  if (!admin.rowCount) throw Error('La copia necesita un administrador activo');
  const pages = await client.query<{ body: unknown }>(
    `SELECT body FROM (SELECT DISTINCT ON(slug) action,body FROM revisiones WHERE action<>'borrador' ORDER BY slug,version DESC) r WHERE action='publicar'`,
  );
  portal(
    data.config,
    pages.rows.map((row) => row.body),
  );
  await client.query('UPDATE portales SET solicitada=1,pendiente=now() WHERE municipio=$1', [id]);
  await installBranding(data);
}
