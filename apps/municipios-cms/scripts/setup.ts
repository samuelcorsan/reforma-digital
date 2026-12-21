import { getMigrations } from 'better-auth/db/migration';
import { z } from 'zod';
import { id } from '@reforma-digital/municipios/project';
import { checkSite, db, transaction } from '../db';
import { auth } from '../auth';

try {
  await transaction(async (client) => {
    await client.query(
      'CREATE TABLE IF NOT EXISTS instalacion (unica boolean PRIMARY KEY DEFAULT true CHECK (unica), municipio text NOT NULL, generada jsonb)',
    );
    await client.query('INSERT INTO instalacion(municipio) VALUES ($1) ON CONFLICT DO NOTHING', [
      id,
    ]);
    await checkSite(client);
    await client.query(`CREATE TABLE IF NOT EXISTS revisiones (
    slug text NOT NULL, version integer NOT NULL, action text NOT NULL CHECK(action IN ('borrador','publicar','retirar')),
    body jsonb NOT NULL, author text NOT NULL, created timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY(slug,version)
  );
  CREATE TABLE IF NOT EXISTS archivos (
    filename text PRIMARY KEY, metadata jsonb NOT NULL, data bytea NOT NULL, created timestamptz NOT NULL DEFAULT now()
  )`);
  });
  const migrations = await getMigrations(auth().options, { throwOnUnsafe: true });
  await migrations.runMigrations();
  if (!(await db().query('SELECT 1 FROM "user" LIMIT 1')).rowCount) {
    const email = z.email().parse(process.env.CMS_ADMIN_EMAIL);
    const password = z.string().min(12).max(128).parse(process.env.CMS_ADMIN_PASSWORD);
    await auth().api.createUser({
      body: { email, password, name: 'Administración', role: 'admin' },
    });
    console.log('Primer administrador creado.');
  }
  console.log('Base municipal preparada.');
} finally {
  await db().end();
}
