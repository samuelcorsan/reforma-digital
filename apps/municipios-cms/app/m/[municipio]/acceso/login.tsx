'use client';
import { useState } from 'react';
import { Button } from '@reforma-digital/design/ui/button';
import { Input } from '@reforma-digital/design/ui/input';

export default function Login({ municipio, name }: { municipio: string; name: string }) {
  const base = '/m/' + municipio;
  const [error, setError] = useState(false);
  return (
    <form
      data-login=""
      action={async (form) => {
        const response = await fetch(base + '/api/auth/sign-in/email', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(Object.fromEntries(form)),
        });
        if (response.ok) location.assign(base);
        else setError(true);
      }}
    >
      <p>{name}</p>
      <h1>Iniciar sesión</h1>
      <label>
        Correo electrónico
        <Input type="email" autoComplete="username" name="email" required />
      </label>
      <label>
        Contraseña
        <Input name="password" type="password" autoComplete="current-password" required />
      </label>
      {error && (
        <p role="alert">No se pudo iniciar sesión. Revisa tus datos o inténtalo más tarde.</p>
      )}
      <Button type="submit" size="xl">
        Entrar
      </Button>
    </form>
  );
}
