'use client';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from '@reforma-digital/design/ui/context-menu';
import Link from 'next/link';
import { useState, useSyncExternalStore, type MouseEvent, type ReactNode } from 'react';
import { LogoMark, logoSvg } from './logo';

// Se pliega al pasar de 40 px y se despliega por debajo de 20 px: entre los dos umbrales se queda
// como estaba, para que no tiemble al pararse justo en uno.
let plegado = false;
function subscribe(onChange: () => void) {
  const update = () => {
    const next = window.scrollY > (plegado ? 20 : 40);
    if (next === plegado) return;
    plegado = next;
    onChange();
  };
  update();
  window.addEventListener('scroll', update, { passive: true });
  return () => window.removeEventListener('scroll', update);
}

export function LogoLink({ className, children }: { className: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [copia, setCopia] = useState<'copiado' | 'error' | null>(null);
  const folded = useSyncExternalStore(
    subscribe,
    () => plegado,
    () => false,
  );

  function onClick(event: MouseEvent) {
    const modified = event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
    if (modified || !folded) return;
    event.preventDefault();
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
  }

  // El menú se queda abierto un momento para que se vea que se ha copiado.
  async function copiar() {
    try {
      await navigator.clipboard.writeText(logoSvg);
      setCopia('copiado');
    } catch {
      setCopia('error');
    }
    setTimeout(() => setOpen(false), 900);
  }

  return (
    <ContextMenu
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setCopia(null);
      }}
    >
      <ContextMenuTrigger
        render={
          <Link
            href="/"
            aria-label="Reforma Digital, portada de la iniciativa"
            className={className}
            data-plegado={folded || undefined}
            onClick={onClick}
          />
        }
      >
        {children}
      </ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuItem closeOnClick={false} onClick={() => void copiar()}>
          <span className="flex w-4 justify-center">
            <LogoMark size={14} />
          </span>
          {copia === 'copiado'
            ? 'Logo copiado'
            : copia === 'error'
              ? 'No se ha podido copiar'
              : 'Copiar el logo'}
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}
