import { redirect } from 'next/navigation';
import { slug } from '@reforma-digital/municipios';
import { Button } from '@reforma-digital/design/ui/button';
import { Input } from '@reforma-digital/design/ui/input';

export default async function Start({
  searchParams,
}: {
  searchParams: Promise<{ municipio?: string }>;
}) {
  const { municipio } = await searchParams;
  if (slug.safeParse(municipio).success) redirect('/m/' + municipio);
  return (
    <form data-login="" method="get">
      <h1>Acceso municipal</h1>
      <label>
        Identificador del ayuntamiento
        <Input name="municipio" required placeholder="higuera-de-albalat" />
      </label>
      {municipio && <p role="alert">Revisa el identificador.</p>}
      <Button type="submit" size="xl">
        Continuar
      </Button>
    </form>
  );
}
