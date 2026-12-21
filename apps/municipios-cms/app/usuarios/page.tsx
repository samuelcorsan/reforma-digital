import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { Button } from '@reforma-digital/design/ui/button';
import { Input } from '@reforma-digital/design/ui/input';
import { auth } from '../../auth';
import { staff } from '../../session';
import { account } from '../actions';

export default async function Users({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; pagina?: string }>;
}) {
  const admin = await staff();
  if (admin.role !== 'admin') notFound();
  const { pagina, error } = await searchParams;
  const page = Number(pagina ?? 1);
  if (!Number.isSafeInteger(page) || page < 1 || page > 1000000) notFound();
  const limit = 25;
  const { users, total } = await auth().api.listUsers({
    headers: await headers(),
    query: { limit, offset: (page - 1) * limit, sortBy: 'email', sortDirection: 'asc' },
  });
  return (
    <>
      <a href="/">← Contenidos</a>
      <h1>Usuarios</h1>
      {users.map((user) => (
        <form key={user.id} data-item="" action={account}>
          <strong>
            {user.name} · {user.email}
          </strong>
          <span>{user.role === 'admin' ? 'Administrador' : 'Editor'}</span>
          {admin.id !== user.id && (
            <>
              <input type="hidden" name="cuenta" value={user.id} />
              <Button
                type="submit"
                variant="outline"
                name="accion"
                value={user.banned ? 'activar' : 'desactivar'}
              >
                {user.banned ? 'Activar' : 'Desactivar'}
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
      {error && <p role="alert">Revisa los datos y comprueba que el correo no esté registrado.</p>}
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
}
