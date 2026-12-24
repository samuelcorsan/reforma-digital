import { readFile } from 'node:fs/promises';
import { Pool } from 'pg';
import { getMigrations } from 'better-auth/db/migration';
import { z } from 'zod';
import { identity } from '@reforma-digital/municipios';
import { id, project } from '@reforma-digital/municipios/project';
import { db, transaction } from '../db';
import { sql } from 'kysely';
import { auth, authOptions, cmsOrigin } from '../auth';

const connectionString = process.env.MUNICIPIOS_ADMIN_DATABASE_URL;
if (!connectionString) throw Error('Indica la conexión de administración para preparar la base');
if (!process.env.MUNICIPIO) throw Error('Indica el municipio');
if (!process.env.MUNICIPIOS_ORIGIN) throw Error('Indica el origen público del municipio');
const restoring = process.argv.includes('--restore');
const origin = restoring
  ? identity.shape.origin.parse(process.env.MUNICIPIOS_ORIGIN)
  : project().origin;
const editor = cmsOrigin(origin);
const portal = { municipio: id, origen: origin };
const hostname = z
  .string()
  .regex(/^[a-z0-9-]+(?:\.[a-z0-9-]+)*$/)
  .parse(new URL(origin).hostname);
const runtime = db();
const admin = new Pool({ connectionString });
try {
  const migrations = await getMigrations(
    { ...authOptions(), database: admin },
    { throwOnUnsafe: true },
  );
  await migrations.runMigrations();
  const owner = await admin.connect();
  try {
    await owner.query('BEGIN');
    const role = await owner.query(
      "SELECT rolsuper,rolbypassrls FROM pg_roles WHERE rolname='municipios_app'",
    );
    if (!role.rowCount) {
      const password = z
        .string()
        .regex(/^[a-f0-9]{32,}$/)
        .parse(process.env.CMS_DB_PASSWORD);
      const result = await owner.query<{ statement: string }>(
        "SELECT format('CREATE ROLE municipios_app LOGIN PASSWORD %L', $1::text) as statement",
        [password],
      );
      const command = result.rows[0];
      if (!command) throw Error('No se pudo preparar el rol');
      await owner.query(command.statement);
    } else if (role.rows.some((r) => r.rolsuper || r.rolbypassrls))
      throw Error('El rol de aplicación debe respetar las políticas de filas');
    await owner.query(
      "SELECT set_config('app.municipio',$1,true),set_config('app.origen',$2,true),set_config('app.dominio',$3,true)",
      [id, origin, hostname],
    );
    await owner.query(await readFile(new URL('./schema.sql', import.meta.url), 'utf8'));
    if (restoring) {
      const { restoreSite } = await import('./backup');
      const created = await owner.query(
        'INSERT INTO portales(municipio,origen,dominio) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING',
        [id, origin, hostname],
      );
      if (!created.rowCount)
        throw Error('La restauración exige un municipio y un dominio sin registrar');
      await restoreSite(owner);
    } else {
      const registered = await owner.query(
        `INSERT INTO portales(municipio,origen,dominio) VALUES ($1,$2,$3)
    ON CONFLICT(municipio) DO UPDATE SET origen=excluded.origen,
    pendiente=CASE WHEN portales.origen<>excluded.origen THEN now() ELSE portales.pendiente END,
    solicitada=portales.solicitada+(portales.origen<>excluded.origen)::int
    WHERE portales.dominio=excluded.dominio`,
        [id, origin, hostname],
      );
      if (!registered.rowCount) throw Error('Este portal ya tiene otro dominio');
    }
    await owner.query('COMMIT');
  } catch (error) {
    await owner.query('ROLLBACK');
    throw error;
  } finally {
    owner.release();
  }

  try {
    await auth(runtime, portal).api.getSession({ headers: new Headers() });
  } catch (cause) {
    throw Error(
      'El portal ya está registrado. Revisa la conexión del CMS y ejecuta municipios:setup sin volver a importar datos.',
      { cause },
    );
  }
  if (!restoring)
    await transaction(id, async (client) => {
      const admins =
        await sql`SELECT 1 FROM "user" WHERE role='admin' AND banned IS NOT TRUE LIMIT 1`.execute(
          client,
        );
      if (admins.rows.length) return;
      const email = z.email().parse(process.env.CMS_ADMIN_EMAIL);
      const password = z.string().min(12).max(128).parse(process.env.CMS_ADMIN_PASSWORD);
      await auth(client, portal).api.createUser({
        body: { email, password, name: 'Administración', role: 'admin' },
      });
    });
  console.log('Portal preparado para ' + id + '. Editor en ' + editor);
} finally {
  await Promise.all([runtime.end(), admin.end()]);
}
