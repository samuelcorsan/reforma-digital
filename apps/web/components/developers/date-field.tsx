'use client';

import { useState } from 'react';
import { Button } from '@reforma-digital/design/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@reforma-digital/design/ui/popover';
import { Icon } from '../brand/icon';

const WEEKDAYS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'] as const;
const monthName = new Intl.DateTimeFormat('es', { month: 'long' });

function parseIso(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const y = Number(value.slice(0, 4));
  const m = Number(value.slice(5, 7));
  const d = Number(value.slice(8, 10));
  const date = new Date(y, m - 1, d);
  if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d)
    return undefined;
  return { y, m, d };
}

function iso(y: number, m: number, d: number) {
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function shiftMonth(y: number, m: number, delta: number) {
  const date = new Date(y, m - 1 + delta, 1);
  return { y: date.getFullYear(), m: date.getMonth() + 1 };
}

function titleOf(y: number, m: number) {
  const name = monthName.format(new Date(y, m - 1, 1));
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${y}`;
}

/** Valor AAAA-MM-DD; vacío permitido. El calendario es Popover + rejilla, no `type=date`. */
export function DateField({
  id,
  value,
  onChange,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const today = new Date();
  const selected = parseIso(value);
  const [open, setOpen] = useState(false);
  const [view, setView] = useState({
    y: selected?.y ?? today.getFullYear(),
    m: selected?.m ?? today.getMonth() + 1,
  });

  const blanks = (new Date(view.y, view.m - 1, 1).getDay() + 6) % 7;
  const last = new Date(view.y, view.m, 0).getDate();
  const cells = blanks + last;

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) {
          const current = parseIso(value);
          setView({
            y: current?.y ?? today.getFullYear(),
            m: current?.m ?? today.getMonth() + 1,
          });
        }
        setOpen(next);
      }}
    >
      <PopoverTrigger
        id={id}
        render={
          <Button type="button" variant="outline" className="w-full min-w-0 justify-between" />
        }
      >
        <span className={value ? undefined : 'text-muted-foreground'}>{value || 'AAAA-MM-DD'}</span>
        <Icon name="calendario" size={16} />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72">
        <div className="mb-2 flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label="Mes anterior"
            onClick={() => setView((current) => shiftMonth(current.y, current.m, -1))}
          >
            <Icon name="izquierda" size={16} />
          </Button>
          <p className="min-w-0 flex-1 text-center text-sm font-medium">
            {titleOf(view.y, view.m)}
          </p>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label="Mes siguiente"
            onClick={() => setView((current) => shiftMonth(current.y, current.m, 1))}
          >
            <Icon name="derecha" size={16} />
          </Button>
        </div>
        <div className="grid grid-cols-7 gap-1">
          {WEEKDAYS.map((day) => (
            <span key={day} className="text-center text-xs text-muted-foreground">
              {day}
            </span>
          ))}
          {Array.from({ length: cells }, (_, index) => {
            const day = index - blanks + 1;
            if (day < 1) return <span key={index} />;
            const isoDay = iso(view.y, view.m, day);
            const isSelected = value === isoDay;
            const isToday =
              today.getFullYear() === view.y &&
              today.getMonth() + 1 === view.m &&
              today.getDate() === day;
            return (
              <Button
                key={isoDay}
                type="button"
                size="icon-xs"
                variant={isSelected ? 'default' : 'ghost'}
                className="w-full"
                aria-pressed={isSelected}
                aria-current={isToday ? 'date' : undefined}
                onClick={() => {
                  onChange(isoDay);
                  setOpen(false);
                }}
              >
                {day}
              </Button>
            );
          })}
        </div>
        {value ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="mt-2 w-full"
            onClick={() => {
              onChange('');
              setOpen(false);
            }}
          >
            Quitar fecha
          </Button>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
