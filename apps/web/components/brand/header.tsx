import { Logo } from './logo';
import { LogoLink } from './logo-link';
import { MobileMenu } from './mobile-menu';
import { Nav } from './nav';

const logo =
  'relative isolate mr-auto flex shrink-0 items-center outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-foreground';

export function Header({ current }: { current?: string }) {
  return (
    <MobileMenu
      current={current}
      className="sticky top-2 z-40 mx-2 mt-2 rounded-2xl border border-border bg-background p-2 [--ring:var(--foreground)]"
    >
      <LogoLink className={logo}>
        <Logo size={36} />
      </LogoLink>
      <Nav current={current} />
    </MobileMenu>
  );
}
