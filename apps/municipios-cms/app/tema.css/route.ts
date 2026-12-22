import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { currentPortal } from '../../session';

export async function GET() {
  const { municipio } = await currentPortal();
  const css = await readFile(resolve('../../municipalities', municipio, 'theme.css'), 'utf8');
  return new Response(css, { headers: { 'Content-Type': 'text/css; charset=utf-8' } });
}
