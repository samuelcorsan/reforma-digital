import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';

const higuera = 'http://127.0.0.1:3100/m/higuera-de-albalat';
const villa = 'http://127.0.0.1:3100/m/villa-de-prueba';

async function login(page: Page, base: string, email: string, password: string) {
  await page.goto(base + '/acceso');
  await page.getByLabel('Correo electrónico').fill(email);
  await page.getByLabel('Contraseña').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { name: 'Contenidos' })).toBeVisible();
}

test('mismo correo, cuentas independientes y dos bibliotecas con el mismo nombre de archivo', async ({
  page,
  context,
  browser,
}) => {
  const {
    CMS_TEST_EMAIL: email,
    CMS_TEST_PASSWORD: first,
    CMS_TEST_SECOND_PASSWORD: second,
  } = process.env;
  if (!email || !first || !second || first === second)
    throw Error('Indica las dos cuentas locales de prueba con contraseñas distintas');
  await login(page, higuera, email, first);
  const other = await context.newPage();
  for (const path of ['/usuarios', '/editar?slug=inicio', '/archivos/panoramica.jpg']) {
    const response = await context.request.get(villa + path);
    expect(response.url()).toBe(villa + '/acceso');
  }
  await login(other, villa, email, second);
  const photo = async (base: string) => {
    const response = await context.request.get(base + '/archivos/panoramica.jpg');
    expect(response.headers()['content-type']).toBe('image/jpeg');
    return response.body();
  };
  expect((await photo(higuera)).equals(await photo(villa))).toBe(false);

  const account = randomUUID() + '@example.invalid';
  const password = randomUUID();
  async function findAccount(admin: Page, base: string) {
    await admin.goto(base + '/usuarios');
    const row = admin.locator('form').filter({ hasText: account });
    const next = admin.getByRole('link', { name: 'Siguiente' });
    while (!(await row.count()) && (await next.count())) await next.click();
    await expect(row).toBeVisible();
    return row;
  }
  for (const [admin, base] of [
    [page, higuera],
    [other, villa],
  ] as const) {
    await admin.goto(base + '/usuarios');
    await admin.getByLabel('Nombre').fill('Edición de prueba');
    await admin.getByLabel('Correo electrónico').fill(account);
    await admin.getByLabel('Contraseña inicial').fill(password);
    const created = admin.waitForResponse(
      (response) => response.request().method() === 'POST' && response.url() === base + '/usuarios',
    );
    await admin.getByRole('button', { name: 'Crear cuenta' }).click();
    await created;
    await findAccount(admin, base);
  }
  const editor = await browser.newPage();
  try {
    await login(editor, higuera, account, password);
    await login(editor, villa, account, password);
    await expect(editor.getByRole('link', { name: 'Usuarios' })).toHaveCount(0);
    const row = page.locator('form').filter({ hasText: account });
    const updated = page.waitForResponse((response) => response.request().method() === 'POST');
    await row.getByRole('button', { name: 'Desactivar' }).click();
    await updated;
    const disabled = await findAccount(page, higuera);
    await expect(disabled.getByRole('button', { name: 'Activar', exact: true })).toBeVisible();
    await editor.goto(higuera + '/editar?slug=inicio');
    await expect(editor).toHaveURL(higuera + '/acceso');
    await editor.goto(villa + '/editar?slug=inicio');
    await expect(editor.getByLabel('Título', { exact: true })).toHaveValue('Villa de Prueba');
  } finally {
    await editor.close();
  }
});
