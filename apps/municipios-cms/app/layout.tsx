import type { ReactNode } from 'react';
import { project } from '@reforma-digital/municipios/project';
import { currentPortal } from '../session';
import '@reforma-digital/design/municipios.css';
import './editor.css';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Gestión municipal', robots: { index: false, follow: false } };

export default async function Layout({ children }: { children: ReactNode }) {
  const { municipio, origen } = await currentPortal();
  const site = project(municipio, origen);
  return (
    <html lang="es">
      <body data-editor="">
        <link rel="stylesheet" href="/tema.css" precedence="municipal" />
        <header>
          <a href="/" data-marca="">
            {site.crest && <img src="/escudo.svg" width="36" height="56" alt="" />}
            <strong>
              <span>Ayuntamiento de</span>
              {site.name}
            </strong>
          </a>
          <a href={site.origin}>Ver portal</a>
        </header>
        <main>{children}</main>
        <footer>
          Gestión municipal · Propuesta independiente
          {site.crest && (
            <>
              {' '}
              · <a href={site.crest.href}>Escudo de {site.crest.label}</a>
            </>
          )}
        </footer>
      </body>
    </html>
  );
}
