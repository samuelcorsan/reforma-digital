'use client';

import { usePathname } from 'next/navigation';
import { ViewTransition, type ReactNode } from 'react';

// El layout no se desmonta, así que enter/exit no correrían ahí. La clave es el
// pathname: un ancla en la misma página no la cambia y no hay transición.
export function PageTransition({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return (
    <ViewTransition key={pathname} enter="pagina-entra" exit="pagina-sale" default="none">
      {children}
    </ViewTransition>
  );
}
