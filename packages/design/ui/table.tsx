'use client';

import * as React from 'react';
import { cn } from '../lib/utils';

const TableVariantContext = React.createContext<'muted' | undefined>(undefined);

function Table({
  className,
  variant,
  ...props
}: React.ComponentProps<'table'> & { variant?: 'muted' }) {
  return (
    <TableVariantContext.Provider value={variant}>
      <div data-slot="table-container" className="relative w-full overflow-x-auto">
        <table
          data-slot="table"
          data-variant={variant}
          // Respecto a shadcn: `tabular-nums`, porque casi todas las tablas son de cifras.
          // `muted` (docs): filas con fondo y hueco, sin `border-b` ni líneas exteriores.
          className={cn(
            'group/table w-full caption-bottom text-sm tabular-nums',
            variant === 'muted' && 'border-separate border-spacing-x-0 border-spacing-y-2',
            className,
          )}
          {...props}
        />
      </div>
    </TableVariantContext.Provider>
  );
}

function TableHeader({ className, ...props }: React.ComponentProps<'thead'>) {
  const variant = React.useContext(TableVariantContext);
  return (
    <thead
      data-slot="table-header"
      className={cn(variant !== 'muted' && '[&_tr]:border-b', className)}
      {...props}
    />
  );
}

function TableBody({ className, ...props }: React.ComponentProps<'tbody'>) {
  return (
    <tbody
      data-slot="table-body"
      className={cn('[&_tr:last-child]:border-0', className)}
      {...props}
    />
  );
}

function TableFooter({ className, ...props }: React.ComponentProps<'tfoot'>) {
  return (
    <tfoot
      data-slot="table-footer"
      className={cn('border-t bg-muted/50 font-medium [&>tr]:last:border-b-0', className)}
      {...props}
    />
  );
}

function TableRow({ className, ...props }: React.ComponentProps<'tr'>) {
  const variant = React.useContext(TableVariantContext);
  return (
    <tr
      data-slot="table-row"
      className={cn(
        'transition-colors',
        variant === 'muted'
          ? 'hover:bg-transparent has-aria-expanded:bg-transparent'
          : 'border-b hover:bg-muted/50 has-aria-expanded:bg-muted/50 data-[state=selected]:bg-muted',
        className,
      )}
      {...props}
    />
  );
}

function TableHead({ className, ...props }: React.ComponentProps<'th'>) {
  const variant = React.useContext(TableVariantContext);
  return (
    <th
      data-slot="table-head"
      className={cn(
        'h-10 px-2 text-left align-middle font-medium whitespace-nowrap text-foreground [&:has([role=checkbox])]:pr-0',
        variant === 'muted' && 'h-auto px-3 pb-2 text-muted-foreground',
        className,
      )}
      {...props}
    />
  );
}

function TableCell({ className, ...props }: React.ComponentProps<'td'>) {
  const variant = React.useContext(TableVariantContext);
  return (
    <td
      data-slot="table-cell"
      className={cn(
        'p-2 align-middle whitespace-nowrap [&:has([role=checkbox])]:pr-0',
        variant === 'muted' && 'bg-muted px-3 py-3 align-top first:rounded-l-xl last:rounded-r-xl',
        className,
      )}
      {...props}
    />
  );
}

function TableCaption({ className, ...props }: React.ComponentProps<'caption'>) {
  return (
    <caption
      data-slot="table-caption"
      className={cn('mt-4 text-sm text-muted-foreground', className)}
      {...props}
    />
  );
}

export { Table, TableHeader, TableBody, TableFooter, TableHead, TableRow, TableCell, TableCaption };
