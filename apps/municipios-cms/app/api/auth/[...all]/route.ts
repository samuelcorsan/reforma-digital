import { sql } from 'kysely';
import { auth, cmsOrigin } from '../../../../auth';
import { transaction } from '../../../../db';
import { currentPortal } from '../../../../session';

export async function POST(request: Request) {
  const { pathname } = new URL(request.url);
  if (pathname !== '/api/auth/sign-in/email' && pathname !== '/api/auth/sign-out')
    return new Response(null, { status: 404 });
  const portal = await currentPortal();
  if (request.headers.get('origin') !== cmsOrigin(portal.origen))
    return new Response(null, { status: 403 });
  return transaction(portal.municipio, async (client) => {
    // Dos primeros accesos simultáneos podrían crear el mismo contador de intentos.
    await sql`SELECT pg_advisory_xact_lock(hashtextextended(${portal.municipio},1))`.execute(
      client,
    );
    return auth(client, portal).handler(request);
  });
}
