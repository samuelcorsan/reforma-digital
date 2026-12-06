import { ButtonLink } from '@reforma-digital/design/ui/button-link';
import Link from 'next/link';

import { links } from '../../lib/site';
import { congressBase } from '../../lib/congreso/routes';
import { electionsBase } from '../../lib/elecciones/pages';
import { Icon } from './icon';
import { Logo } from './logo';
import { LogoPuzle } from './logo-puzle';

const secciones = [
  ['La iniciativa', '/#iniciativa'],
  ['MCP', '/developers/mcp'],
  ['El Congreso', congressBase],
  ['Elecciones', electionsBase],
  ['Equipo', '/equipo'],
] as const;

export function Footer() {
  return (
    <footer className={'max-w-none p-2 border-t-0'} aria-labelledby="pie-titulo">
      <div
        className={
          'flex flex-col gap-10 pt-fluid-48-112 px-gutter-wide pb-10 rounded-28 bg-(image:--footer-gradient) text-foreground [@media(max-width:_720px)]:gap-8'
        }
      >
        <h2 id="pie-titulo" className={'m-0 [max-width:20ch] text-fluid-32-56 leading-none'}>
          Lo público es de todos. Su web, también.
        </h2>
        <div
          className={
            'flex flex-wrap gap-3 [@media(max-width:_720px)]:[&_:is([data-slot=button][data-variant=sunset],_[data-slot=button][data-variant=outline])]:w-full'
          }
        >
          <ButtonLink href="/#participar" variant="sunset" size="xl">
            <Icon name="contacto" /> Cuéntanos dónde te atascaste
          </ButtonLink>
          <ButtonLink href={links.repo} variant="outline" size="xl">
            Ver el código en GitHub{' '}
            <svg width={16} height={16} viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
              <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8" />
            </svg>
          </ButtonLink>
        </div>
        <div
          className={
            'grid [grid-template-columns:1fr_auto] items-center gap-y-2 gap-x-8 pt-6 border-t border-t-tinta-sol/18 text-15 [&_ul]:flex [&_ul]:flex-wrap [&_ul]:[justify-content:flex-end] [&_ul]:gap-y-0 [&_ul]:gap-x-1 [&_ul]:[margin:0_calc(-1_*_8px)] [&_ul]:p-0 [&_ul]:list-none [&_a]:inline-flex [&_a]:items-center [&_a]:min-h-11 [&_a]:px-2 [&_a]:rounded-12 [&_a]:text-foreground [&_a]:underline [&_a]:decoration-tinta-sol/35 [&_a]:decoration-from-font [&_a]:underline-offset-em-25 [@media(hover:_hover)_and_(pointer:_fine)]:[&_a:hover]:decoration-current [@media(max-width:_720px)]:[grid-template-columns:minmax(0,_1fr)] [@media(max-width:_720px)]:[&_ul]:justify-start'
          }
        >
          <span role="img" aria-label="Reforma Digital" className={'inline-flex'}>
            <Logo size={48} mark={<LogoPuzle size={48} />} />
          </span>
          <nav aria-label="Secciones">
            <ul>
              {secciones.map(([texto, href]) => (
                <li key={href}>
                  <Link href={href} prefetch={false}>
                    {texto}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <p className={'m-0 text-sm'}>
            Proyecto independiente. Las adaptaciones son experimentales.
          </p>
          <nav className={'m-0 text-sm'} aria-label="Información legal">
            <ul>
              <li>
                <Link href="/privacy" prefetch={false}>
                  Privacidad
                </Link>
              </li>
              <li>
                <a href={links.license}>Licencia MIT</a>
              </li>
            </ul>
          </nav>
        </div>
      </div>
    </footer>
  );
}
