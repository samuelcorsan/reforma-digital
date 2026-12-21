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
import { files } from '@reforma-digital/municipios';
import { id } from '@reforma-digital/municipios/project';
import { published, db, checkSite, fileData } from '../db';

const root = resolve(process.env.MUNICIPIOS_OUTPUT ?? '.cache/publicaciones', id);
const current = resolve(root, 'current');
const snapshot = resolve('.cache', id + '.json');
const watch = process.argv.includes('--watch');
mkdirSync(root, { recursive: true });
mkdirSync('.cache', { recursive: true });
await checkSite();
let previous: string | undefined;
function deploy(json: string) {
  writeFileSync(snapshot, json);
  execFileSync('pnpm', ['--dir', '../municipios', 'build'], {
    stdio: 'inherit',
    env: {
      NODE_ENV: 'production',
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      MUNICIPIO: id,
      MUNICIPIOS_ORIGIN: process.env.MUNICIPIOS_ORIGIN,
      MUNICIPIOS_SNAPSHOT: snapshot,
    },
  });
  const name = 'web-' + Date.now();
  const old = existsSync(current) ? readlinkSync(current) : null;
  const destination = resolve(root, name);
  const next = resolve(root, 'next');
  try {
    cpSync('../municipios/dist', destination, { recursive: true });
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
  console.log('Publicada ' + name);
}
try {
  do {
    try {
      const { pages, versions } = await published();
      const revision = JSON.stringify(versions);
      if (previous !== revision) {
        const dir = resolve('.cache/media', id);
        mkdirSync(dir, { recursive: true });
        for (const file of pages.flatMap(files)) {
          const data = await fileData(file.filename);
          if (!data) throw Error('Falta el archivo ' + file.filename);
          writeFileSync(resolve(dir, file.filename), data);
        }
        deploy(JSON.stringify(pages));
        await db().query('UPDATE instalacion SET generada=$1', [versions]);
        previous = revision;
      }
    } catch (error) {
      if (!watch || !(error instanceof Error)) throw error;
      console.error('No se pudo completar la publicación.', error.message);
    }
    if (watch) await setTimeout(15000);
  } while (watch);
} finally {
  await db().end();
}
