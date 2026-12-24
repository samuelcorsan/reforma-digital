import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { test, expect } from '@playwright/test';
import { Pool } from 'pg';

test('la copia conserva el contenido y las cuentas de un solo municipio sin trasladar sesiones', async () => {
  const { MUNICIPIOS_ADMIN_DATABASE_URL: admin, MUNICIPIOS_DATABASE_URL: app } = process.env;
  if (!admin || !app || [admin, app].some((uri) => new URL(uri).hostname !== '127.0.0.1'))
    throw Error('Usa las dos conexiones locales de prueba');
  const source = new Pool({ connectionString: admin });
  const name = 'prueba_' + randomUUID().replaceAll('-', '');
  const url = (uri: string) => new URL('/' + name, uri).href;
  const target = new Pool({ connectionString: url(admin) });
  const temp = await mkdtemp(join(tmpdir(), 'municipio-'));
  const file = join(temp, 'copia.age');
  const env = {
    ...process.env,
    MUNICIPIO: 'higuera-de-albalat',
    MUNICIPIOS_ORIGIN: 'http://higuera.localhost:4321',
    MUNICIPIOS_BACKUP_FILE: file,
    MUNICIPIOS_BACKUP_PASSWORD: randomUUID(),
  };
  const restore = (password: string) =>
    execFileSync('pnpm', ['run', 'restore'], {
      stdio: 'pipe',
      env: {
        ...env,
        MUNICIPIOS_BACKUP_PASSWORD: password,
        MUNICIPIOS_ADMIN_DATABASE_URL: url(admin),
        MUNICIPIOS_DATABASE_URL: url(app),
      },
    });
  try {
    await source.query('CREATE DATABASE ' + name);
    try {
      execFileSync('pnpm', ['run', 'export:site'], { stdio: 'pipe', env });
      expect((await stat(file)).mode & 0o077).toBe(0);
      expect(() => restore(randomUUID())).toThrow();
      restore(env.MUNICIPIOS_BACKUP_PASSWORD);
      expect(() => restore(env.MUNICIPIOS_BACKUP_PASSWORD)).toThrow();
      expect((await target.query('SELECT municipio FROM portales')).rows).toEqual([
        { municipio: env.MUNICIPIO },
      ]);
      expect((await target.query('SELECT 1 FROM session')).rowCount).toBe(0);
      // Compara también los permisos, bloqueos y credenciales sin imprimirlos en el informe.
      for (const [table, order] of Object.entries({
        user: 'id',
        account: 'id',
        archivos: 'filename',
        revisiones: 'slug, version',
      })) {
        const query = `SELECT * FROM "${table}" WHERE municipio=$1 ORDER BY ${order}`;
        const before = await source.query(query, [env.MUNICIPIO]);
        const after = await target.query(query, [env.MUNICIPIO]);
        expect(before.rows.length).toBeGreaterThan(0);
        expect(isDeepStrictEqual(before.rows, after.rows), table).toBe(true);
      }
    } finally {
      await target.end();
      await source.query('DROP DATABASE ' + name);
    }
  } finally {
    await source.end();
    await rm(temp, { recursive: true, force: true });
  }
});
