import { expect, test } from '@playwright/test';

test('la portada presenta los cuatro proyectos activos y enlaza con sus páginas', async ({
  page,
}) => {
  await page.goto('/');
  const links = page.locator('#proyectos').getByRole('link');
  await expect(links).toHaveCount(4);
  for (const href of ['/developers/mcp', '/congreso', '/developers/api', '/elecciones']) {
    await expect(page.locator(`#proyectos a[href="${href}"]`)).toBeVisible();
  }
});
