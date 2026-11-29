'use client';

import { useRef, useState } from 'react';
import { cn } from '@reforma-digital/design/lib/utils';

const foco =
  'outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-foreground';

const copiado = 'Copiado. Pégalo en tu agente.';
const fallo = 'No se ha podido copiar. Revisa el permiso del portapapeles.';

// Las tres capas comparten celda y siguen montadas: la tarjeta mide lo que la más alta y no salta.
function capa(visible: boolean) {
  return cn(
    '[grid-area:1/1] transition duration-200 ease-(--ease-brand)',
    visible ? 'opacity-100' : 'opacity-0 motion-safe:translate-y-0.5',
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
        const propio = estado?.example === example ? estado : undefined;
        return (
          <li key={example}>
            <button
              type="button"
              onClick={() => void copiar(example)}
              className={cn('grid w-full rounded-2xl bg-muted px-5 py-4 text-left', foco)}
            >
              <span className={capa(!propio)}>
                <span className="sr-only">Copiar la pregunta: </span>«{example}»
              </span>
              <span aria-hidden="true" className={capa(propio?.ok === true)}>
                {copiado}
              </span>
              <span aria-hidden="true" className={capa(propio?.ok === false)}>
                {fallo}
              </span>
            </button>
            <span className="sr-only" aria-live="polite">
              {propio && (propio.ok ? copiado : fallo)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
