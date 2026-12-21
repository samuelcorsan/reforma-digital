import type { ReactNode } from 'react';
import { project } from '@reforma-digital/municipios/project';
import '@reforma-digital/design/municipios.css';
import './editor.css';
export const metadata = {
  title: 'Editor municipal · Reforma Digital',
  robots: { index: false, follow: false },
};
export const dynamic = 'force-dynamic';
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="es">
      <body data-editor="">
        <header>
          <a href="/">
            Reforma Digital <span> / Municipios</span>
          </a>
          <strong>{project().name}</strong>
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
