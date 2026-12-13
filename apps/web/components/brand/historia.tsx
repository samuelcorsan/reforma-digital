'use client';

import { useRef, type ReactNode } from 'react';

const punteroFino = '(hover: hover) and (pointer: fine)';

/** Al salir, WAAPI vuelve desde el fotograma actual: quitar la animación CSS saltaría al reposo. */
export function Historia({ className, children }: { className: string; children: ReactNode }) {
  const dentro = useRef({ puntero: false, foco: false });
  const vuelta = useRef<Animation[]>([]);

  function cambiar(li: HTMLLIElement, cambio: Partial<typeof dentro.current>) {
    const antes = dentro.current.puntero || dentro.current.foco;
    Object.assign(dentro.current, cambio);
    const ahora = dentro.current.puntero || dentro.current.foco;
    if (ahora && !antes) {
      for (const animacion of vuelta.current) animacion.cancel();
      li.dataset.historia = '';
    }
    if (!ahora && antes) vuelta.current = volver(li);
  }

  return (
    <li
      className={className}
      onPointerEnter={(e) => {
        if (matchMedia(punteroFino).matches) cambiar(e.currentTarget, { puntero: true });
      }}
      onPointerLeave={(e) => cambiar(e.currentTarget, { puntero: false })}
      onFocus={(e) => cambiar(e.currentTarget, { foco: true })}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) cambiar(e.currentTarget, { foco: false });
      }}
    >
      {children}
    </li>
  );
}

function volver(li: HTMLLIElement) {
  const elementos = new Set<Element>();
  for (const animacion of li.getAnimations({ subtree: true })) {
    const { effect } = animacion;
    if (animacion instanceof CSSAnimation && effect instanceof KeyframeEffect && effect.target)
      elementos.add(effect.target);
  }
  const desde = [...elementos].map((elemento) => {
    const { opacity, transform } = getComputedStyle(elemento);
    return { elemento, valor: { opacity, transform } };
  });
  const easing = getComputedStyle(li).getPropertyValue('--ease-brand');
  delete li.dataset.historia;
  return desde.map(({ elemento, valor }) =>
    elemento.animate([valor, {}], { duration: 180, easing }),
  );
}
