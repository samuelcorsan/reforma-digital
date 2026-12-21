import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { identity, slug, portal } from './index';

export const id = slug.parse(process.env.MUNICIPIO ?? 'higuera-de-albalat');
export const directory = resolve('../../municipalities', id);
export function project() {
  const site = identity.parse(JSON.parse(readFileSync(resolve(directory, 'config.json'), 'utf8')));
  if (process.env.MUNICIPIOS_ORIGIN !== undefined)
    site.origin = identity.shape.origin.parse(process.env.MUNICIPIOS_ORIGIN);
  return site;
}
export function loadPortal(file = resolve(directory, 'seed.json')) {
  return portal(project(), JSON.parse(readFileSync(file, 'utf8')));
}
