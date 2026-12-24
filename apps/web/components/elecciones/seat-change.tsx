import { cn } from '@reforma-digital/design/lib/utils';
import type { ElectionData } from './election-data';
import { Heading } from './report';
import { Tips } from './tips';

const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '=');

// Los escaños que gana o pierde cada familia de partidos respecto a la elección anterior. La usan la
// portada y la página de cada elección.
export function SeatChange({ data }: { data: ElectionData }) {
  const { history, E, k, e, label } = data;
  const previous = E[k - 1];
  if (!previous) return null;
  const change = history.familias
    .map((f) => {
      const now = e.fam[f.id]?.[1] ?? 0;
      const then = previous.fam[f.id]?.[1] ?? 0;
      return { f, now, then, d: now - then };
    })
    .filter((x) => x.now || x.then);
  const biggest = Math.max(1, ...change.map((x) => Math.abs(x.d)));
  return (
    <>
      <Heading title={`Variación de escaños respecto a ${label(previous)}`}>
        Por familia de partidos.
      </Heading>
      <Tips>
        <ul className="m-0 grid list-none gap-1 p-0 text-sm">
          {change.map(({ f, now, then, d }) => (
            <li
              key={f.id}
              tabIndex={0}
              data-tip={f.nombre}
              data-tip-text={`${then} → ${now} escaños`}
              data-tip-color={f.color}
              className="grid min-h-9 grid-cols-[minmax(0,9rem)_minmax(0,1fr)_minmax(0,1fr)_3rem] items-center gap-2 rounded-md px-1.5 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <span>{f.nombre}</span>
              <span className="flex justify-end">
                {d < 0 && (
                  <i
                    className="block h-3 rounded-l-3 w-(--w) bg-(--bg)"
                    style={{ '--w': `${(-d / biggest) * 100}%`, '--bg': f.color }}
                  />
                )}
              </span>
              <span className="flex border-l border-border">
                {d > 0 && (
                  <i
                    className="block h-3 rounded-r-3 w-(--w) bg-(--bg)"
                    style={{ '--w': `${(d / biggest) * 100}%`, '--bg': f.color }}
                  />
                )}
              </span>
              <span
                className={cn(
                  'text-right font-mono tabular-nums',
                  d > 0 ? 'text-sube' : d < 0 ? 'text-brand' : 'text-muted-foreground',
                )}
              >
                {signed(d)}
              </span>
            </li>
          ))}
        </ul>
      </Tips>
    </>
  );
}
