'use client';
import { Button } from '@reforma-digital/design/ui/button';
export function Exit({ municipio }: { municipio: string }) {
  const base = '/m/' + municipio;
  async function logout() {
    const response = await fetch(base + '/api/auth/sign-out', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    if (response.ok) location.assign(base + '/acceso');
  }
  return (
    <form action={logout}>
      <Button type="submit" variant="outline">
        Cerrar sesión
      </Button>
    </form>
  );
}
