import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';

const origin = 'http://cms.higuera.localhost:3100';

test('el editor y su biblioteca requieren sesión', async ({ request }) => {
  for (const path of ['', '/editar', '/medios', '/usuarios', '/archivos/ejemplo.pdf']) {
    const page = await request.get(origin + path);
    expect(page.url()).toBe(origin + '/acceso');
  }
});

test('la vista previa conserva los bloques y detecta una edición concurrente', async ({
  page,
  context,
}) => {
  const email = process.env.CMS_TEST_EMAIL;
  const password = process.env.CMS_TEST_PASSWORD;
  if (!email || !password) throw Error('Indica la cuenta de una instalación local de prueba');
  await page.goto(origin + '/acceso');
  await page.getByLabel('Correo electrónico').fill(email);
  await page.getByLabel('Contraseña').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.getByText('Nueva página').click();
  const slug = 'borrador-' + randomUUID() + '/ficha';
  await page.getByLabel('Título', { exact: true }).fill('Prueba editorial');
  await page.getByLabel('Dirección sin barra inicial').fill(slug);
  await page.getByLabel('Entradilla y descripción para buscadores').fill('Revisión de contenido');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await button('Texto').click();
  await page.getByLabel('Encabezado').fill('Encabezado opcional');
  await page.getByRole('textbox', { name: 'Contenido', exact: true }).fill('Primera revisión');
  await button('Vista previa').click();
  await expect(page.getByText('Primera revisión')).toBeVisible();
  await button('Publicar').click();
  await expect(page.getByRole('main').getByRole('alert')).toContainText('Falta la sección');
  await button('Guardar borrador').click();
  await expect(page.getByText(/Borrador guardado/)).toBeVisible();
  const url = origin + '/editar?slug=' + slug;
  const other = await context.newPage();
  await Promise.all([page.goto(url), other.goto(url)]);
  await expect(other.getByRole('textbox', { name: 'Contenido', exact: true })).toHaveValue(
    'Primera revisión',
  );
  await page.getByRole('textbox', { name: 'Contenido', exact: true }).fill('Segunda revisión');
  await button('Guardar borrador').click();
  await expect(page.getByText(/Borrador guardado/)).toBeVisible();
  await other.getByRole('button', { name: 'Guardar borrador' }).click();
  await expect(other.getByRole('main').getByRole('alert')).toContainText('hay otra versión');
  await page.goto(url);
  await page.getByText('Historial de versiones').click();
  await page.getByRole('link', { name: /Versión 1 \(borrador\)/ }).click();
  await expect(page.getByRole('textbox', { name: 'Contenido', exact: true })).toHaveValue(
    'Primera revisión',
  );
});
