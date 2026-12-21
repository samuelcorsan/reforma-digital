import { headers } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { sql } from 'kysely';
import { slug } from '@reforma-digital/municipios';
import { auth } from './auth';
import { transaction, type Client } from './db';

export type PortalParams = { params: Promise<{ municipio: string }> };

export async function inPortal<T>(
  municipio: string,
  work: (client: Client, origin: string) => Promise<T>,
) {
  if (!slug.safeParse(municipio).success) notFound();
  return transaction(municipio, async (client) => {
    const { rows } = await sql<{
      origen: string;
    }>`SELECT origen FROM portales WHERE municipio=${municipio}`.execute(client);
    const portal = rows[0];
    if (!portal) notFound();
    return work(client, portal.origen);
  });
}

type Access = {
  origen: string;
  user: { id: string; name: string };
  rol: string;
};
export function withAccess<T>(
  municipio: string,
  work: (client: Client, access: Access) => Promise<T>,
) {
  return inPortal(municipio, async (client, origen) => {
    const session = await auth(client, municipio).api.getSession({ headers: await headers() });
    if (!session) redirect('/m/' + municipio + '/acceso');
    const { user } = session;
    const { rows } = await sql<{
      role: string;
    }>`SELECT role FROM "user" WHERE id=${user.id} AND banned IS NOT TRUE FOR SHARE`.execute(
      client,
    );
    const account = rows[0];
    if (!account) redirect('/m/' + municipio + '/acceso');
    return work(client, { user, rol: account.role, origen });
  });
}
