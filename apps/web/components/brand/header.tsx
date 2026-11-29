import { Logo } from './logo';
import { LogoLink } from './logo-link';
import { MobileMenu } from './mobile-menu';
import { Nav } from './nav';

// 90 px cubre «Reforma Digital» a dos líneas con la R a 36 px (mide 87.8).
const logo =
  'relative isolate mr-auto flex shrink-0 items-center outline-none transition-pliegue data-plegado:[--pliegue:1] [--marca-ancho:90px] [--despliegue:calc(1-var(--pliegue))] [--marca-hueco:calc(0.5em*var(--despliegue))] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-foreground [&_[data-part=marca]]:gap-(--marca-hueco) [&_[data-part=marca-texto]]:[overflow-x:clip] [&_[data-part=marca-texto]]:[min-width:calc(var(--marca-ancho)*var(--despliegue))] [&_[data-part=marca-texto]]:[max-width:calc(var(--marca-ancho)*var(--despliegue))] [&_[data-part=marca-texto]]:opacity-(--despliegue)';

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
