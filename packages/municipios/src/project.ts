import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { identity, slug, portal } from './index';

export const id = slug.parse(process.env.MUNICIPIO ?? 'higuera-de-albalat');
export const directory = resolve('../../municipalities', id);
export function project(municipio = id, origin = process.env.MUNICIPIOS_ORIGIN) {
  const dir = resolve('../../municipalities', slug.parse(municipio));
  const site = identity.parse(JSON.parse(readFileSync(resolve(dir, 'config.json'), 'utf8')));
  if (origin !== undefined) site.origin = identity.shape.origin.parse(origin);
  return site;
}
export function loadPortal(file = resolve(directory, 'seed.json')) {
  return portal(project(), JSON.parse(readFileSync(file, 'utf8')));
}
