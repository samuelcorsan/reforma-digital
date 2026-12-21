import { betterAuth } from 'better-auth';
import { admin } from 'better-auth/plugins/admin';
import { db } from './db';

function createAuth() {
  const { BETTER_AUTH_SECRET: secret, BETTER_AUTH_URL: baseURL } = process.env;
  if (!baseURL || !secret || secret.length < 32)
    throw Error('Configura el origen y el secreto del CMS');
  return betterAuth({
    database: db(),
    secret,
    baseURL,
    emailAndPassword: { enabled: true, disableSignUp: true, minPasswordLength: 12 },
    plugins: [admin()],
    session: { expiresIn: 60 * 60 * 8 },
    rateLimit: { enabled: true },
  });
}
let instance: ReturnType<typeof createAuth> | undefined;
export function auth() {
  return (instance ??= createAuth());
}
