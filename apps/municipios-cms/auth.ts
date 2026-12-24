import { betterAuth } from 'better-auth';
import { admin } from 'better-auth/plugins/admin';
import type { Pool } from 'pg';
import type { Client } from './db';

export function authOptions() {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret || secret.length < 32) throw Error('Configura el secreto del CMS');
  return { secret, plugins: [admin()], rateLimit: { enabled: true, storage: 'database' as const } };
}
export function cmsOrigin(origin: string) {
  const { protocol, hostname } = new URL(origin);
  if (hostname.startsWith('cms.')) throw Error('El prefijo cms está reservado para el editor');
  if (protocol === 'http:') {
    if (hostname !== 'localhost' && !hostname.endsWith('.localhost'))
      throw Error('Usa HTTPS fuera del entorno local');
    return 'http://cms.' + hostname + ':3100';
  }
  return 'https://cms.' + hostname;
}

export function auth(
  client: Client | Pool,
  { municipio, origen }: { municipio: string; origen: string },
) {
  return betterAuth({
    // Better Auth comparte la transacción y la política de filas de la petición.
    database:
      'isTransaction' in client ? { db: client, type: 'postgres', transaction: false } : client,
    baseURL: cmsOrigin(origen),
    // La introspección requiere otra conexión y se ejecuta en setup antes de servir peticiones.
    advanced: {
      database: { validateSchema: !('isTransaction' in client) },
      cookiePrefix: 'municipios-' + municipio,
      defaultCookieAttributes: { sameSite: 'strict' },
    },
    emailAndPassword: { enabled: true, disableSignUp: true, minPasswordLength: 12 },
    ...authOptions(),
    session: { expiresIn: 60 * 60 * 8 },
  });
}
