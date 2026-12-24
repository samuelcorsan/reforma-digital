import { headers } from 'next/headers';
import { Exit } from '../exit';
import { notFound } from 'next/navigation';
import { Button } from '@reforma-digital/design/ui/button';
import { Input } from '@reforma-digital/design/ui/input';
import { withAccess } from '../../session';
import { account } from '../actions';

export default async function Users({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; pagina?: string }>;
}) {
  return withAccess(async (_client, { api, rol, user }) => {
    if (rol !== 'admin') notFound();
    const { pagina, error } = await searchParams;
    const page = Number(pagina ?? 1);
    if (!Number.isSafeInteger(page) || page < 1 || page > 1000000) notFound();
    const limit = 25;
    const { users, total } = await api.listUsers({
      headers: await headers(),
      query: { limit, offset: (page - 1) * limit, sortBy: 'email', sortDirection: 'asc' },
    });
    return (
      <>
        <div data-line="">
          <a href="/">← Contenidos</a>
          <Exit />
        </div>
        <h1>Usuarios</h1>
        <p>Activar o desactivar el acceso solo afecta a este ayuntamiento.</p>
        {users.map((member) => (
          <form key={member.id} data-item="" action={account}>
            <div>
              <strong>{member.name}</strong>
              <br />
              {member.email}
            </div>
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
          {page > 1 && <a href={'/usuarios?pagina=' + (page - 1)}>Anterior</a>}
          {page * limit < total && <a href={'/usuarios?pagina=' + (page + 1)}>Siguiente</a>}
        </nav>
        <h2>Crear cuenta</h2>
        {error && (
          <p role="alert">Revisa los datos y comprueba que el correo no esté registrado.</p>
        )}
        <form action={account}>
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
