'use client';

import * as React from 'react';
import { cn } from '../lib/utils';

function Table({
  className,
  variant,
  ...props
}: React.ComponentProps<'table'> & { variant?: 'muted' }) {
  return (
    <div data-slot="table-container" className="relative w-full overflow-x-auto">
      <table
        data-slot="table"
        data-variant={variant}
        // Respecto a shadcn: `tabular-nums`, porque casi todas las tablas son de cifras.
        // `muted` (docs): filas con fondo y hueco, no `border-b`.
        className={cn(
          'group/table w-full caption-bottom text-sm tabular-nums',
          variant === 'muted' && 'border-separate border-spacing-x-0 border-spacing-y-2',
          className,
        )}
        {...props}
      />
    </div>
  );
}

function TableHeader({ className, ...props }: React.ComponentProps<'thead'>) {
  return (
    <thead
      data-slot="table-header"
      className={cn('[&_tr]:border-b group-data-[variant=muted]/table:[&_tr]:border-0', className)}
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
  return (
    <tr
      data-slot="table-row"
      className={cn(
        'border-b transition-colors hover:bg-muted/50 has-aria-expanded:bg-muted/50 data-[state=selected]:bg-muted group-data-[variant=muted]/table:border-0 group-data-[variant=muted]/table:hover:bg-transparent group-data-[variant=muted]/table:has-aria-expanded:bg-transparent',
        className,
      )}
      {...props}
    />
  );
}

function TableHead({ className, ...props }: React.ComponentProps<'th'>) {
  return (
    <th
      data-slot="table-head"
      className={cn(
        'h-10 px-2 text-left align-middle font-medium whitespace-nowrap text-foreground group-data-[variant=muted]/table:h-auto group-data-[variant=muted]/table:px-3 group-data-[variant=muted]/table:pb-2 group-data-[variant=muted]/table:text-muted-foreground [&:has([role=checkbox])]:pr-0',
        className,
      )}
      {...props}
    />
  );
}

function TableCell({ className, ...props }: React.ComponentProps<'td'>) {
  return (
    <td
      data-slot="table-cell"
      className={cn(
        'p-2 align-middle whitespace-nowrap group-data-[variant=muted]/table:bg-muted group-data-[variant=muted]/table:px-3 group-data-[variant=muted]/table:py-3 group-data-[variant=muted]/table:align-top group-data-[variant=muted]/table:first:rounded-l-xl group-data-[variant=muted]/table:last:rounded-r-xl [&:has([role=checkbox])]:pr-0',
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
