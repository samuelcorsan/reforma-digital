import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { auth } from './auth';
import { checkSite } from './db';

export async function staff() {
  await checkSite();
  const session = await auth().api.getSession({ headers: await headers() });
  if (!session) redirect('/acceso');
  return session.user;
}
