import { betterAuth } from 'better-auth';
import { admin } from 'better-auth/plugins/admin';
import type { Pool } from 'pg';
import type { Client } from './db';

export const authOptions = {
  plugins: [admin()],
  rateLimit: { enabled: true, storage: 'database' as const },
};
export function auth(client: Client | Pool, municipio: string) {
  const { BETTER_AUTH_SECRET: secret, BETTER_AUTH_URL: baseURL } = process.env;
  if (!baseURL || !secret || secret.length < 32)
    throw Error('Configura el origen y el secreto del CMS');
  const path = '/m/' + municipio;
  return betterAuth({
    // Better Auth comparte la transacción y la política de filas de la petición.
    database:
      'isTransaction' in client ? { db: client, type: 'postgres', transaction: false } : client,
    secret,
    baseURL,
    basePath: path + '/api/auth',
    // La introspección requiere otra conexión y se ejecuta en setup antes de servir peticiones.
    advanced: {
      database: { validateSchema: !('isTransaction' in client) },
      cookiePrefix: 'municipios-' + municipio,
      defaultCookieAttributes: { path },
    },
    emailAndPassword: { enabled: true, disableSignUp: true, minPasswordLength: 12 },
    ...authOptions,
    session: { expiresIn: 60 * 60 * 8 },
  });
}
