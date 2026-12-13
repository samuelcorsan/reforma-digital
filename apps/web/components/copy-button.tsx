'use client';

import { useRef, useState } from 'react';
import { Button } from '@reforma-digital/design/ui/button';
import { cn } from '@reforma-digital/design/lib/utils';
import { Icon } from './brand/icon';

export function CopyButton({ label, code }: { label: string; code: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  async function copy() {
    // Sin permiso de portapapeles el código sigue a la vista para seleccionarlo.
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 2000);
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'NotAllowedError')) throw error;
    }
  }

  return (
    <Button
      variant="ghost"
      size="icon"
      className="group m-2 shrink-0"
      onClick={() => void copy()}
      aria-label={copied ? 'Copiado' : `Copiar ${label}`}
    >
      {/* Siguen montados: cambiar el nodo del icono no deja transición que animar. */}
      <span className="grid size-4 place-items-center" aria-hidden="true">
        <span
          className={cn(
            '[grid-area:1/1] transition duration-150 ease-(--ease-brand) group-active:scale-[0.92] motion-reduce:transition-none motion-reduce:group-active:scale-100',
            copied ? 'scale-[0.92] opacity-0' : 'scale-100 opacity-100',
          )}
        >
          <Icon name="copiar" size={16} />
        </span>
        <span
          className={cn(
            '[grid-area:1/1] transition ease-(--ease-brand) motion-reduce:transition-none',
            copied
              ? 'scale-100 opacity-100 duration-150'
              : 'scale-[0.92] opacity-0 delay-0 duration-100',
          )}
        >
          <Icon name="hecho" size={16} />
        </span>
      </span>
      <span className="sr-only" aria-live="polite">
        {copied ? 'Copiado' : ''}
      </span>
    </Button>
  );
}
