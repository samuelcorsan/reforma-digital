import { execFileSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readlinkSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { resolve } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { sql } from 'kysely';
import { files, slug } from '@reforma-digital/municipios';
import { published, db, transaction, fileData } from '../db';

const watch = process.argv.includes('--watch');
const all = process.argv.includes('--all');
if (watch && all) throw Error('Elige --all o --watch');
const target = watch || all ? null : slug.parse(process.env.MUNICIPIO);
type Portal = { municipio: string; origen: string; dominio: string; solicitada: string };

function deploy({ municipio: id, origen, dominio }: Portal, json: string) {
  if (new URL(origen).hostname !== dominio || !/^[a-z0-9-]+(?:\.[a-z0-9-]+)*$/.test(dominio))
    throw Error('Dominio no válido');
  const root = resolve(process.env.MUNICIPIOS_OUTPUT ?? '.cache/publicaciones', 'sitios', dominio);
  const current = resolve(root, 'current');
  const snapshot = resolve('.cache', id + '.json');
  mkdirSync(root, { recursive: true });
  writeFileSync(snapshot, json);
  execFileSync('pnpm', ['--dir', '../municipios', 'build'], {
    stdio: 'inherit',
    env: {
      NODE_ENV: 'production',
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      MUNICIPIO: id,
      MUNICIPIOS_ORIGIN: origen,
      MUNICIPIOS_SNAPSHOT: snapshot,
    },
  });
  const name = 'web-' + Date.now();
  const old = existsSync(current) ? readlinkSync(current) : null;
  const destination = resolve(root, name);
  const next = resolve(root, 'next');
  try {
    cpSync(resolve('../municipios/.cache/portales', id, 'dist'), destination, { recursive: true });
    rmSync(next, { force: true });
    symlinkSync(name, next);
    renameSync(next, current);
  } catch (error) {
    rmSync(destination, { recursive: true, force: true });
    throw error;
  }
  if (old && /^web-\d+$/.test(old)) {
    try {
      rmSync(resolve(root, old), { recursive: true });
    } catch (error) {
      console.error('No se pudo borrar la versión anterior', error);
    }
  }
  console.log('Publicada', id, name);
}
async function publish(municipio: string) {
  const id = slug.parse(municipio);
  const dir = resolve('.cache/media', id);
  mkdirSync(dir, { recursive: true });
  // El bloqueo es por portal. Las ediciones no esperan a que termine Astro.
  await transaction(id, async (client) => {
    const lock = await sql<{
      ok: boolean;
    }>`SELECT pg_try_advisory_xact_lock(hashtextextended(${id},0)) AS ok`.execute(client);
    if (!lock.rows[0]?.ok) {
      if (watch) return;
      throw Error('Ya se está generando este municipio');
    }
    const { rows } =
      await sql<Portal>`SELECT municipio,origen,dominio,solicitada FROM portales WHERE municipio=${id}`.execute(
        client,
      );
    const site = rows[0];
    if (!site) throw Error('Municipio desconocido');
    const { pages, versions } = await published(client);
    const names = new Set(pages.flatMap(files).map((file) => file.filename));
    for (const name of names) {
      const data = await fileData(client, name);
      if (!data) throw Error('Falta el archivo ' + name);
      writeFileSync(resolve(dir, name), data);
    }
    deploy(site, JSON.stringify(pages));
    await sql`UPDATE portales SET generada=${versions},pendiente=CASE WHEN solicitada=${site.solicitada} THEN NULL ELSE now() END WHERE municipio=${id}`.execute(
      client,
    );
  });
}

try {
  do {
    const { rows } = await db().query<{ municipio: string }>(
      watch
        ? 'SELECT municipio FROM portales WHERE pendiente<=now() ORDER BY pendiente LIMIT 20'
        : 'SELECT municipio FROM portales WHERE $1::text IS NULL OR municipio=$1 ORDER BY municipio',
      watch ? [] : [target],
    );
    if (target && !rows.length) throw Error('Municipio desconocido');
    for (const { municipio } of rows) {
      try {
        await publish(municipio);
      } catch (error) {
        if (!watch) process.exitCode = 1;
        if (!(error instanceof Error)) throw error;
        console.error('Error de publicación', municipio, error.message);
        if (watch)
          await db().query(
            "UPDATE portales SET pendiente=now()+interval '30 seconds' WHERE municipio=$1 AND pendiente IS NOT NULL",
            [municipio],
          );
      }
    }
    if (watch) await setTimeout(3000);
  } while (watch);
} finally {
  await db().end();
}
