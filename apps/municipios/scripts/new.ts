import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { identity, slug, type Page } from '@reforma-digital/municipios';

const [id, name, province, official, office] = process.argv.slice(2);
if (!id || !name || !province || !official || !office)
  throw Error('Indica identificador, nombre, provincia, web y sede');
const dir = resolve('../../municipalities', slug.parse(id));
const site = identity.parse({ name, province, official, office, origin: 'http://localhost:4321' });
mkdirSync(dir);
mkdirSync(dir + '/assets');
const write = (file: string, data: typeof site | Page[]) =>
  writeFileSync(dir + '/' + file + '.json', JSON.stringify(data, null, 2) + '\n');
write('config', site);
writeFileSync(dir + '/theme.css', '/* Personaliza aquí los tokens institucionales. */\n');
write('seed', [
  {
    slug: 'inicio',
    kind: 'pagina',
    title: name,
    date: new Date().toISOString().slice(0, 10),
    summary: 'Propuesta independiente en preparación.',
    source: official,
    settings: { menu: [{ label: 'Inicio', href: '/' }] },
  },
]);
