import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';

const higuera = 'http://cms.higuera.localhost:3100';
const villa = 'http://cms.villa.localhost:3100';

async function login(page: Page, base: string, email: string, password: string) {
  await page.goto(base + '/acceso');
  await page.getByLabel('Correo electrónico').fill(email);
  await page.getByLabel('Contraseña').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { name: 'Contenidos' })).toBeVisible();
}

test('cada editor se identifica por su dominio municipal', async ({ page, request }) => {
  for (const host of ['higuera.localhost', 'cms.sin-registrar.localhost']) {
    expect((await request.get('http://' + host + ':3100/acceso')).status()).toBe(404);
  }
  await page.goto(higuera + '/acceso');
  await expect(page.getByRole('banner')).toContainText('Higuera de Albalat');
  await expect(page.locator('[data-marca]')).toHaveCSS('color', 'rgb(21, 83, 61)');
  await expect(page.getByRole('banner').locator('img')).toHaveJSProperty('complete', true);
  expect((await request.get(higuera + '/escudo.svg')).ok()).toBe(true);
  await page.goto(villa + '/acceso');
  await expect(page.getByRole('banner')).toContainText('Villa de Prueba');
  await expect(page.getByRole('banner').locator('img')).toHaveCount(0);
  expect((await request.get(villa + '/escudo.svg')).status()).toBe(404);
});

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
  const cookies = await context.cookies(higuera);
  expect(
    cookies.some(
      (cookie) =>
        cookie.httpOnly && cookie.domain === 'cms.higuera.localhost' && cookie.path === '/',
    ),
  ).toBe(true);
  expect(await context.cookies(villa)).toHaveLength(0);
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
