import { resolve } from 'node:path';
import { cache, dist } from './paths';
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';

export default defineConfig({
  integrations: [react()],
  publicDir: cache + '/public',
  outDir: dist,
  vite: { resolve: { alias: { '/municipal-theme.css': resolve(cache, 'theme.css') } } },
});
