'use client';

import { useRef, useState } from 'react';
import { cn } from '@reforma-digital/design/lib/utils';
import { Icon } from '../../../../../components/brand/icon';

const copiado = 'Copiado. Pégalo en tu agente.';
const fallo = 'No se ha podido copiar. Revisa el permiso del portapapeles.';

function capa(visible: boolean, overlay: boolean) {
  return cn(
    'flex items-center gap-2 text-sm transition duration-150 ease-(--ease-brand) motion-reduce:transition-none',
    overlay && 'absolute inset-0 px-4',
    visible ? 'scale-100 opacity-100' : 'pointer-events-none scale-[0.92] opacity-0',
  );
}

/** Copia la pregunta tal cual: las comillas « » solo se pintan en la tarjeta. */
export function Ejemplos({ examples }: { examples: string[] }) {
  const [estado, setEstado] = useState<{ example: string; ok: boolean }>();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  async function copiar(example: string) {
    try {
      await navigator.clipboard.writeText(example);
      setEstado({ example, ok: true });
    } catch (error) {
      setEstado({ example, ok: false });
      if (!(error instanceof DOMException)) throw error;
    } finally {
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setEstado(undefined), 2000);
    }
  }

  return (
    <ul className="grid gap-3">
      {examples.map((example) => {
        const propio = estado !== undefined && estado.example === example ? estado : undefined;
        return (
          <li key={example}>
            <button
              type="button"
              onClick={() => void copiar(example)}
              className={cn(
                'relative grid w-full rounded-2xl px-4 py-3 text-left outline-none transition-colors duration-150 ease-(--ease-brand) motion-reduce:transition-none',
                propio !== undefined && propio.ok && 'bg-success-bg text-success-fg',
                propio !== undefined && !propio.ok && 'bg-destructive/10 text-destructive',
                propio === undefined && 'bg-muted',
              )}
            >
              <span className={capa(propio === undefined, false)}>
                <span className="sr-only">Copiar la pregunta: </span>«{example}»
              </span>
              <span aria-hidden="true" className={capa(propio !== undefined && propio.ok, true)}>
                <Icon name="hecho" size={16} />
                {copiado}
              </span>
              <span aria-hidden="true" className={capa(propio !== undefined && !propio.ok, true)}>
                {fallo}
              </span>
            </button>
            <span className="sr-only" aria-live="polite">
              {propio !== undefined && (propio.ok ? copiado : fallo)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
