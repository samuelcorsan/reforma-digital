import { auth } from '../../../../auth';
import { checkSite } from '../../../../db';
export async function POST(request: Request) {
  const { pathname } = new URL(request.url);
  if (!['/api/auth/sign-in/email', '/api/auth/sign-out'].includes(pathname))
    return new Response(null, { status: 404 });
  await checkSite();
  return auth().handler(request);
}
