import { sql } from 'kysely';
import { auth } from '../../../../../../auth';
import { inPortal, type PortalParams } from '../../../../../../session';

export async function POST(request: Request, { params }: PortalParams) {
  const { municipio } = await params;
  const base = '/m/' + municipio + '/api/auth/';
  const { pathname } = new URL(request.url);
  if (pathname !== base + 'sign-in/email' && pathname !== base + 'sign-out')
    return new Response(null, { status: 404 });
  return inPortal(municipio, async (client) => {
    // Dos primeros accesos simultáneos podrían crear el mismo contador de intentos.
    await sql`SELECT pg_advisory_xact_lock(hashtextextended(${municipio},1))`.execute(client);
    return auth(client, municipio).handler(request);
  });
}
