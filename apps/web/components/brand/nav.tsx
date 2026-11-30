import { ButtonLink } from '@reforma-digital/design/ui/button-link';
import Link from 'next/link';
import { Icon } from './icon';

const destinos = [
  { href: '/congreso', text: 'El Congreso' },
  { href: '/developers/api', text: 'API' },
  { href: '/developers/mcp', text: 'MCP' },
  { href: '/equipo', text: 'Equipo' },
] as const;

const destinosMovil = [
  destinos[0],
  { href: '/elecciones', text: 'Elecciones' },
  ...destinos.slice(1),
];

const contribuir = { href: '/#participar', text: 'Cómo contribuir' } as const;

const destino =
  'inline-flex min-h-11 items-center px-2 text-15 font-medium text-foreground underline decoration-tinta-sol/35 decoration-from-font underline-offset-em-25 outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-foreground aria-[current=page]:decoration-foreground [@media(hover:_hover)_and_(pointer:_fine)]:hover:decoration-foreground';

export function Nav({
  current,
  variant = 'bar',
  onNavigate,
}: {
  current?: string;
  variant?: 'bar' | 'menu';
  onNavigate?: () => void;
}) {
  const links = (variant === 'menu' ? destinosMovil : destinos).map((link) => ({
    ...link,
    current: current === link.href,
  }));

  if (variant === 'menu') {
    return (
      <>
        <nav aria-label="Menú" className="mt-2 grid border-t border-foreground/15">
          {links.map(({ href, text, current: here }) => (
            <Link
              key={href}
              href={href}
              aria-current={here ? 'page' : undefined}
              onClick={onNavigate}
              className="flex min-h-[76px] items-center justify-between border-b border-foreground/15 font-heading text-4xl leading-tight no-underline"
            >
              {text}
              <Icon name="derecha" size={18} />
            </Link>
          ))}
        </nav>
        <ButtonLink
          render={<Link href={contribuir.href} />}
          onClick={onNavigate}
          variant="sunset"
          className="mt-auto min-h-13"
        >
          {contribuir.text} <Icon name="derecha" size={16} />
        </ButtonLink>
      </>
    );
  }

  return (
    <nav aria-label="Navegación principal" className="flex items-center gap-2 max-[800px]:hidden">
      {links.map(({ href, text, current: here }) => (
        <Link key={href} href={href} aria-current={here ? 'page' : undefined} className={destino}>
          {text}
        </Link>
      ))}
      <ButtonLink render={<Link href={contribuir.href} />} variant="sunset" size="xl">
        {contribuir.text} <Icon name="derecha" size={16} />
      </ButtonLink>
    </nav>
  );
}
