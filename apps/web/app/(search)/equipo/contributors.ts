import { z } from 'zod';
import { links } from '../../../lib/site';

const contributorsSchema = z.array(
  z.object({
    id: z.number().int().positive(),
    login: z.string().min(1).max(100),
    type: z.string(),
  }),
);

export const coreTeam = [
  {
    name: 'Leo',
    login: 'mrloldev',
    twitter: 'mrloldev',
    image: 'https://pbs.twimg.com/profile_images/2090145611005788161/1L6CPWpB_400x400.jpg',
  },
  {
    name: 'Samu',
    login: 'samuelcorsan',
    twitter: 'disamdev',
    image: 'https://pbs.twimg.com/profile_images/1977656740494675968/fdYfdr5e_400x400.jpg',
  },
  {
    name: 'Pablo',
    login: 'pdepablocom',
    twitter: 'pdepablocom',
    image: 'https://pbs.twimg.com/profile_images/2124137023556481024/7kJ3umbb_400x400.jpg',
  },
  {
    name: 'Jorge',
    login: 'jorgegarcelan',
    twitter: 'jgarcelan',
    image: 'https://pbs.twimg.com/profile_images/2082855749382705152/kB_ow6Ma_400x400.jpg',
  },
];

const coreLogins = new Set(coreTeam.map(({ login }) => login.toLowerCase()));

export async function getContributors() {
  try {
    // Hasta 100 perfiles en esta vista; el enlace a GitHub permite consultar la lista completa.
    const response = await fetch(
      `https://api.github.com/repos${new URL(links.repo).pathname}/contributors?per_page=100`,
      {
        headers: { Accept: 'application/vnd.github+json' },
        next: { revalidate: 3600 },
        signal: AbortSignal.timeout(5000),
      },
    );
    if (!response.ok) return null;
    if (response.status === 204) return [];
    const parsed = contributorsSchema.safeParse(await response.json());
    if (!parsed.success) return null;
    // GitHub no cuenta a rogerkernel: sus commits van con otro correo o son merges.
    const people = parsed.data.some(({ login }) => login.toLowerCase() === 'rogerkernel')
      ? parsed.data
      : [{ id: 45967941, login: 'rogerkernel', type: 'User' }, ...parsed.data];
    return people.filter(
      ({ type, login }) => type === 'User' && !coreLogins.has(login.toLowerCase()),
    );
  } catch (error) {
    // Sin conexión, GitHub tarda más de 5 s o no responde JSON: la página sale sin la lista.
    if (
      error instanceof TypeError ||
      error instanceof SyntaxError ||
      (error instanceof DOMException && error.name === 'TimeoutError')
    )
      return null;
    throw error;
  }
}
