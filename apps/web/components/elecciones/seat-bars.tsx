import { percent } from '../../lib/elecciones/format';
import { shortParty } from '../../lib/elecciones/parties';
import type { ElectionData } from './election-data';

// Las candidaturas con más escaños en una elección, con la mayoría absoluta marcada y su parte de los
// votos. La usan la portada y «Elecciones desde 1977».
export function SeatBars({ data, limit }: { data: ElectionData; limit?: number }) {
  const { e, withSeats, color } = data;
  return (
    <ul className="relative m-0 grid list-none gap-1.5 p-0 text-sm">
      {withSeats.slice(0, limit).map(([s, full, f, v, n]) => (
        <li
          key={s}
          title={full}
          className="grid grid-cols-[minmax(0,5.5rem)_minmax(0,1fr)_2.5rem_3.5rem] items-center gap-2"
        >
          <span className="font-medium break-words">{shortParty(s)}</span>
          <span className="relative h-3 rounded-xs bg-muted">
            <i
              className="absolute inset-y-0 left-0 block rounded-xs w-(--w) bg-(--bg)"
              style={{ '--w': `${(n / 350) * 100}%`, '--bg': color(f) }}
            />
            <i
              className="absolute -inset-y-1 block w-px border-l border-dashed border-foreground left-(--left)"
              style={{ '--left': `${(176 / 350) * 100}%` }}
            />
          </span>
          <b className="text-right font-mono font-medium tabular-nums">{n}</b>
          <span className="text-right font-mono text-muted-foreground tabular-nums">
            {percent(v / e.validos)}
          </span>
        </li>
      ))}
      <li className="grid grid-cols-[minmax(0,5.5rem)_minmax(0,1fr)_2.5rem_3.5rem] gap-2">
        <span />
        <span className="relative h-5">
          <span
            className="absolute -translate-x-1/2 font-mono text-sm whitespace-nowrap text-muted-foreground left-(--left)"
            style={{ '--left': `${(176 / 350) * 100}%` }}
          >
            176 · mayoría absoluta
          </span>
        </span>
      </li>
    </ul>
  );
}
