import { headers } from 'next/headers';
import { auth } from '../../../../auth';
import { Portal } from '../portal';
import { notFound } from 'next/navigation';
import { Button } from '@reforma-digital/design/ui/button';
import { Input } from '@reforma-digital/design/ui/input';
import { withAccess, type PortalParams } from '../../../../session';
import { account } from '../../../actions';

export default async function Users({
  params,
  searchParams,
}: PortalParams & {
  searchParams: Promise<{ error?: string; pagina?: string }>;
}) {
  const { municipio } = await params;
  const base = '/m/' + municipio;
  return withAccess(municipio, async (client, { origen, rol, user }) => {
    if (rol !== 'admin') notFound();
    const { pagina, error } = await searchParams;
    const page = Number(pagina ?? 1);
    if (!Number.isSafeInteger(page) || page < 1 || page > 1000000) notFound();
    const limit = 25;
    const { users, total } = await auth(client, municipio).api.listUsers({
      headers: await headers(),
      query: { limit, offset: (page - 1) * limit, sortBy: 'email', sortDirection: 'asc' },
    });
    return (
      <>
        <Portal municipio={municipio} origen={origen} />
        <a href={base}>← Contenidos</a>
        <h1>Usuarios</h1>
        <p>Activar o desactivar el acceso solo afecta a este ayuntamiento.</p>
        {users.map((member) => (
          <form key={member.id} data-item="" action={account.bind(null, municipio)}>
            <strong>
              {member.name} · {member.email}
            </strong>
            <span>{member.role === 'admin' ? 'Administrador' : 'Editor'}</span>
            {user.id !== member.id && (
              <>
                <input type="hidden" name="cuenta" value={member.id} />
                <Button
                  type="submit"
                  variant="outline"
                  name="accion"
                  value={member.banned ? 'activar' : 'desactivar'}
                >
                  {member.banned ? 'Activar' : 'Desactivar'}
                </Button>
              </>
            )}
          </form>
        ))}
        <nav>
          {page > 1 && <a href={base + '/usuarios?pagina=' + (page - 1)}>Anterior</a>}
          {page * limit < total && <a href={base + '/usuarios?pagina=' + (page + 1)}>Siguiente</a>}
        </nav>
        <h2>Crear cuenta</h2>
        {error && (
          <p role="alert">Revisa los datos y comprueba que el correo no esté registrado.</p>
        )}
        <form action={account.bind(null, municipio)}>
          <label>
            Nombre
            <Input name="name" required />
          </label>
          <label>
            Correo electrónico
            <Input type="email" name="email" required />
          </label>
          <label>
            Contraseña inicial de 12 caracteres o más
            <Input
              name="password"
              type="password"
              autoComplete="new-password"
              minLength={12}
              required
            />
          </label>
          <label>
            Permisos
            <select name="role">
              <option value="user">Editor</option>
              <option value="admin">Administrador</option>
            </select>
          </label>
          <Button type="submit">Crear cuenta</Button>
        </form>
      </>
    );
  });
}
