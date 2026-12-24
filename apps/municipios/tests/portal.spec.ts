import { test, expect } from '@playwright/test';
import { AxeBuilder } from '@axe-core/playwright';
import { mdPath, pathOf } from '@reforma-digital/municipios';
import { id, loadPortal } from '@reforma-digital/municipios/project';

const { site, pages } = loadPortal();
test('cada página comparte contenido y enlaces con los índices públicos', async ({ request }) => {
  const llms = await (await request.get('/llms.txt')).text();
  const sitemap = await (await request.get('/sitemap.xml')).text();
  for (const p of pages) {
    const url = pathOf(p);
    const html = await request.get(url);
    const md = await request.get(mdPath(p));
    expect(html.ok(), url).toBe(true);
    expect(md.ok(), mdPath(p)).toBe(true);
    expect(await html.text()).toContain(site.origin + mdPath(p));
    const source = await md.text();
    expect(source).toContain(p.source);
    expect(source).toContain(p.date);
    expect(llms).toContain(site.origin + mdPath(p));
    expect(sitemap).toContain('<loc>' + site.origin + url + '</loc>');
  }
});

for (const width of [390, 768, 1440]) {
  test('lectura y navegación a ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    for (const path of new Set([
      '/',
      ...pages
        .filter((p) => ['tramites', 'contacto', 'turismo', 'ayuntamiento'].includes(p.slug))
        .map(pathOf),
    ])) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      );
      const { violations } = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze();
      expect(violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([]);
    }
    if (width < 1080) {
      await page.getByLabel('Menú', { exact: true }).press('Enter');
      await expect(page.getByRole('navigation', { name: 'Menú móvil' })).toBeVisible();
    }
  });
}
test('Pagefind encuentra una ficha desde la portada', async ({ page }) => {
  const target = pages.find((p) => p.kind === 'tramite') ?? pages[0];
  if (!target) throw Error('Falta la portada');
  await page.goto('/');
  const input = page.getByRole('searchbox');
  await input.fill(target.title);
  await input.press('Enter');
  const result = page.getByRole('search').getByRole('link', { name: target.title, exact: true });
  await result.click();
  await expect(page.locator('h1')).toHaveText(target.title);
});

if (id === 'higuera-de-albalat') {
  test('el archivo filtra tanto anuncios en HTML como documentos', async ({ page }) => {
    await page.goto('/comunicados');
    const year = page.getByRole('combobox', { name: 'Año', exact: true });
    const query = page.getByRole('searchbox');
    const announcement = page.getByRole('link', {
      name: /Aprobación inicial cambio Nombre Municipio/i,
    });
    await query.fill('aprobacion nombre');
    await expect(announcement).toBeVisible();
    await year.selectOption('2025');
    await expect(announcement).not.toBeVisible();
    await expect(page.getByRole('status')).toContainText('Sin resultados');
    await query.clear();
    await expect(
      page.getByRole('link', { name: /Subvención de la Diputación a entidades locales/i }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Limpiar filtros' }).click();
    await expect(announcement).toBeVisible();
  });
}
