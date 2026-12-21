import { cache, dist } from '../paths';
import { createIndex, close } from 'pagefind';
import { copyFileSync, cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { files, markdown, mdPath, pathOf } from '@reforma-digital/municipios';
import { directory, id, loadPortal } from '@reforma-digital/municipios/project';

const snapshot = process.env.MUNICIPIOS_SNAPSHOT;
const data = loadPortal(snapshot);
const assets = resolve(directory, 'assets');
const media = snapshot ? resolve('../municipios-cms/.cache/media', id) : assets;
const pub = cache + '/public';
rmSync(pub, { force: true, recursive: true });
mkdirSync(pub + '/media', { recursive: true });
copyFileSync(directory + '/theme.css', cache + '/theme.css');
writeFileSync(cache + '/site.json', JSON.stringify(data));
if (data.site.crest) copyFileSync(assets + '/escudo.svg', pub + '/escudo.svg');
const urls = [];
const index = [
  '# ' + data.site.name,
  '> Propuesta independiente de Reforma Digital.',
  '',
  '## Páginas',
];
for (const p of data.pages) {
  for (const f of files(p)) copyFileSync(resolve(media, f.filename), pub + '/media/' + f.filename);
  const md = mdPath(p);
  mkdirSync(resolve(pub + md, '..'), { recursive: true });
  writeFileSync(pub + md, markdown(data, p));
  urls.push(
    `<url><loc>${data.site.origin}${pathOf(p)}</loc><lastmod>${p.updated ?? p.date}</lastmod></url>`,
  );
  index.push(`- [${p.title}](${data.site.origin}${md})`);
}
writeFileSync(
  pub + '/sitemap.xml',
  `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join('')}</urlset>`,
);
writeFileSync(pub + '/llms.txt', index.join('\n') + '\n');
const run = (bin: string, ...args: string[]) => execFileSync(bin, args, { stdio: 'inherit' });
run('astro', 'build');
for (const p of data.pages)
  if (!existsSync(dist + pathOf(p) + '/index.html') || !existsSync(dist + mdPath(p)))
    throw Error('Falta ' + p.slug);
try {
  const { index: search, errors } = await createIndex();
  if (!search) throw Error(errors.join(' '));
  const added = await search.addDirectory({ path: dist });
  if (added.errors.length || added.page_count !== data.pages.length)
    throw Error('Índice incompleto. ' + added.errors.join(' '));
  const output = await search.writeFiles({ outputPath: dist + '/pagefind' });
  if (output.errors.length) throw Error(output.errors.join(' '));
} finally {
  await close();
}
if (!existsSync(dist + '/pagefind/pagefind.js')) throw Error('Falta Pagefind');
if (process.argv.includes('dev')) {
  cpSync(dist + '/pagefind', pub + '/pagefind', { recursive: true });
  run('astro', 'dev');
}
