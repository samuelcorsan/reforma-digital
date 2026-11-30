import Image from 'next/image';
import { ViewTransition, type ReactNode } from 'react';
import { cn } from '@reforma-digital/design/lib/utils';
import type { McpServer } from '../../lib/mcp/catalog';

/** Solo el logo entra en la transición: el título y la escena alargaban la captura. */
export function ServidorVt({ id, children }: { id: string; children: ReactNode }) {
  return (
    <ViewTransition
      name={`mcp-marca-${id}`}
      share="mcp-abre"
      default="none"
      enter="none"
      exit="none"
    >
      {children}
    </ViewTransition>
  );
}

/** El logo del servidor en una pieza blanca con borde. Decorativo: el nombre va al lado. */
export function ServerLogo({ logo, size = 'sm' }: { logo: McpServer['logo']; size?: 'sm' | 'lg' }) {
  const px = size === 'lg' ? 56 : 36;
  return (
    <span
      className={cn(
        'grid shrink-0 place-items-center overflow-hidden rounded-full border border-border bg-background',
        size === 'lg' ? 'size-14 p-3' : 'size-9 p-2',
      )}
    >
      {/* Ficheros pequeños y locales: sin pasar por el optimizador. */}
      <Image
        src={logo.src}
        alt=""
        width={px}
        height={px}
        unoptimized
        className="size-full object-contain"
      />
    </span>
  );
}
