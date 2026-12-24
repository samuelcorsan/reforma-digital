import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { project } from '@reforma-digital/municipios/project';
import { currentPortal } from '../../session';

export async function GET() {
  const { municipio, origen } = await currentPortal();
  if (!project(municipio, origen).crest) return new Response(null, { status: 404 });
  const svg = await readFile(
    resolve('../../municipalities', municipio, 'assets/escudo.svg'),
    'utf8',
  );
  return new Response(svg, {
    headers: {
      'Content-Type': 'image/svg+xml',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    },
  });
}
