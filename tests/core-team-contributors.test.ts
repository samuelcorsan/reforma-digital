import { afterEach, expect, it, vi } from 'vitest';
import { coreTeam, getContributors } from '../apps/web/app/(search)/equipo/contributors';

afterEach(() => vi.unstubAllGlobals());

it('sustituye a Roger por Jorge y enlaza el core team a la foto de su perfil de X', () => {
  expect(coreTeam).toEqual([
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
  ]);
});

it('muestra los perfiles humanos que devuelve GitHub fuera del core team', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(
      Response.json([
        { id: 120322525, login: 'samuelcorsan', type: 'User' },
        { id: 49699333, login: 'dependabot[bot]', type: 'Bot' },
        { id: 65485999, login: 'MrLolDev', type: 'User' },
        { id: 94297829, login: 'JorgeGarcelan', type: 'User' },
        { id: 45967941, login: 'rogerkernel', type: 'User' },
        { id: 1, login: 'm33i', type: 'User' },
      ]),
    ),
  );
  expect(await getContributors()).toEqual([
    { id: 45967941, login: 'rogerkernel', type: 'User' },
    { id: 1, login: 'm33i', type: 'User' },
  ]);
});

it('mantiene a Roger en contributors aunque GitHub no lo devuelva', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(Response.json([{ id: 1, login: 'm33i', type: 'User' }])),
  );
  expect(await getContributors()).toEqual([
    { id: 45967941, login: 'rogerkernel', type: 'User' },
    { id: 1, login: 'm33i', type: 'User' },
  ]);
});

it('distingue una lista vacía de una respuesta fallida o inválida', async () => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response(null, { status: 403 }))
      .mockResolvedValueOnce(
        Response.json([{ id: 'https://otro-host.example', login: 'perfil', type: 'User' }]),
      )
      .mockRejectedValueOnce(new TypeError('fetch failed')),
  );
  expect(await getContributors()).toEqual([]);
  expect(await getContributors()).toBeNull();
  expect(await getContributors()).toBeNull();
  expect(await getContributors()).toBeNull();
});
