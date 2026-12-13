'use client';
import { useState, type KeyboardEvent, type ReactNode } from 'react';
import { Button } from '@reforma-digital/design/ui/button';
import { Collapsible, CollapsibleTrigger } from '@reforma-digital/design/ui/collapsible';
import { cn } from '@reforma-digital/design/lib/utils';
import { Icon } from './icon';
import { Nav } from './nav';

export function MobileMenu({
  current,
  className,
  children,
}: {
  current?: string;
  className: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === 'Escape') close();
  }

  return (
    <>
      <div
        aria-hidden
        className={cn(
          'fixed inset-0 z-30 hidden bg-black/10 transition-opacity duration-200 ease-(--ease-brand) max-[800px]:block',
          open ? 'opacity-100' : 'pointer-events-none opacity-0',
        )}
        onClick={close}
      />
      <Collapsible
        open={open}
        onOpenChange={setOpen}
        render={<header data-part="in-nav" className={className} onKeyDown={onKeyDown} />}
      >
        <div
          className={cn(
            'absolute -inset-x-px -top-px z-0 h-[calc(100%+2px)] overflow-hidden rounded-2xl border border-border bg-background transition-acordeon motion-reduce:transition-none',
            open && 'max-[800px]:h-[calc(100dvh-1rem)]',
          )}
        >
          <div
            id="menu-movil"
            inert={!open}
            className="flex h-full flex-col px-2 pt-13 pb-2 min-[801px]:hidden"
          >
            <Nav variant="menu" current={current} onNavigate={close} />
          </div>
        </div>
        <div className="relative z-10 flex items-center gap-3">
          {children}
          <CollapsibleTrigger
            render={
              <Button
                variant={open ? 'sunset' : 'outline'}
                size="icon"
                className="hidden size-11 max-[800px]:inline-flex"
                aria-label={open ? 'Cerrar el menú' : 'Abrir el menú'}
                aria-controls="menu-movil"
              />
            }
          >
            <span
              className={cn(
                'inline-flex transition-transform duration-200 ease-(--ease-brand) motion-reduce:transition-none',
                open && 'rotate-45',
              )}
            >
              <Icon name="mas" size={18} />
            </span>
          </CollapsibleTrigger>
        </div>
      </Collapsible>
    </>
  );
}
