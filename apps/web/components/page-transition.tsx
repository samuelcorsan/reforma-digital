'use client';

import { usePathname } from 'next/navigation';
import { ViewTransition, type ReactNode } from 'react';

// El layout no se desmonta, así que enter/exit no correrían ahí. La clave es el
// pathname, salvo en MCP: ahí no cambia, para no recapturar la página.
export function PageTransition({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const mcp = pathname.startsWith('/developers/mcp');
  return (
    <ViewTransition key={mcp ? 'mcp' : pathname} default="none" enter="none" exit="none">
      {children}
    </ViewTransition>
  );
}
