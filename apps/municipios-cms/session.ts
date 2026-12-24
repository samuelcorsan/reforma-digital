import { cache } from 'react';
import { headers } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { sql } from 'kysely';
import { auth, cmsOrigin } from './auth';
import { db, transaction, type Client } from './db';

type Portal = { municipio: string; origen: string };

export const currentPortal = cache(async () => {
  const request = await headers();
  const direct = request.get('host')?.toLowerCase();
  const forwarded = request.get('x-forwarded-host')?.toLowerCase();
  // Next vuelve a pedir la página por el puerto local tras una redirección de Server Actions.
  const internal =
    direct && ['127.0.0.1:3100', 'localhost:3100', '0.0.0.0:3100', '[::1]:3100'].includes(direct);
  if (!internal && forwarded && forwarded !== direct) notFound();
  const host = internal ? forwarded : direct;
  if (!host?.startsWith('cms.')) notFound();
  const domain = host.slice(4).split(':')[0];
  const { rows } = await db().query<Portal>(
    'SELECT municipio,origen FROM portales WHERE dominio=$1',
    [domain],
  );
  const portal = rows[0];
  if (!portal || new URL(cmsOrigin(portal.origen)).host !== host) notFound();
  return portal;
});

type Access = Portal & {
  user: { id: string; name: string };
  rol: string;
  api: ReturnType<typeof auth>['api'];
};

export async function withAccess<T>(work: (client: Client, access: Access) => Promise<T>) {
  const portal = await currentPortal();
  const request = await headers();
  const origin = request.get('origin');
  if (origin && origin !== cmsOrigin(portal.origen)) notFound();
  return transaction(portal.municipio, async (client) => {
    const { api } = auth(client, portal);
    const session = await api.getSession({ headers: request });
    if (!session) redirect('/acceso');
    const { user } = session;
    const { rows } = await sql<{
      role: string;
    }>`SELECT role FROM "user" WHERE id=${user.id} AND banned IS NOT TRUE FOR SHARE`.execute(
      client,
    );
    const account = rows[0];
    if (!account) redirect('/acceso');
    return work(client, { ...portal, user, rol: account.role, api });
  });
}
