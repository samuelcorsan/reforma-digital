import { deputyName, getIndex, read, slug } from '../../lib/congreso/data';
import { balanceSchema } from '../../lib/congreso/schema';
import { shortDate, thousands } from '../../lib/elecciones/format';
import { href } from '../congreso/common';
import { Relevos, type Departure, type RelevoSeat } from './relevos';
import { Grid, ReportIntro } from './report';
import { electionPages } from '../../lib/elecciones/pages';

// Los relevos de la XV legislatura: quién dejó el escaño y quién entró por la lista. Estructura de Escaño Abierto.
export async function Repeat() {
  const [source, index] = await Promise.all([
    read('elecciones/elecciones.json', balanceSchema),
    getIndex(),
  ]);
  // Cada escaño con la cadena de quienes lo ocuparon: se siguen los relevos hasta quien lo ocupa hoy.
  const byName = new Map(index.diputados.map((d) => [d.nombre, d]));
  const next = new Map(source.relevos.salidas.map(([out, entry]) => [out, entry]));
  const holder = (name: string) => {
    let current = name;
    for (let k = 0; k < 10 && next.has(current); k++) current = next.get(current) ?? current;
    return byName.get(current);
  };
  const groupOf = (group: string) => index.grupos[group];
  const chains = new Map<string, { name: string; from: string; to: string }[]>();
  const seatOf = new Map<string, string>();
  for (const d of index.diputados)
    if (!d.baja && d.x !== null && d.y !== null)
      chains.set(`${d.x}|${d.y}`, [{ name: d.nombre, from: d.alta, to: '' }]);
  for (const [out] of source.relevos.salidas) {
    const last = holder(out);
    if (!last || last.x === null || last.y === null) continue;
    const key = `${last.x}|${last.y}`;
    seatOf.set(out, key);
    const chain = chains.get(key) ?? [];
    const person = byName.get(out);
    if (!chain.some((p) => p.name === out))
      chain.push({ name: out, from: person?.alta ?? '', to: person?.baja ?? '' });
    chains.set(key, chain);
  }
  const when = (iso: string) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? shortDate(iso) : '');
  const seats: RelevoSeat[] = [...chains].map(([key, chain]) => {
    chain.sort((a, b) => a.from.localeCompare(b.from));
    const [x = '0', y = '0'] = key.split('|');
    const current = byName.get(chain.at(-1)?.name ?? '');
    const group = groupOf(current?.grupo ?? '');
    return {
      key,
      x: Number(x),
      y: Number(y),
      color: group?.color ?? '#8A8F98',
      changed: chain.length > 1,
      title: `${current?.provincia ?? ''} · ${group?.nombre ?? current?.grupo ?? ''}`,
      chain: chain
        .map((p) => `${deputyName(p.name)} (${when(p.from)} – ${p.to ? when(p.to) : 'disolución'})`)
        .join(' → '),
      href: href(`diputado/${slug(current?.nombre ?? '')}`),
    };
  });
  const xs = seats.map((s) => s.x);
  const ys = seats.map((s) => s.y);
  const box = `${Math.min(...xs) - 7} ${Math.min(...ys) - 7} ${Math.max(...xs) - Math.min(...xs) + 14} ${Math.max(...ys) - Math.min(...ys) + 14}`;

  const person = (name: string) => {
    const d = byName.get(name);
    return {
      name: deputyName(name),
      href: d ? href(`diputado/${slug(name)}`) : null,
      color: (d && groupOf(d.grupo)?.color) ?? '#8A8F98',
    };
  };
  const departures: Departure[] = source.relevos.salidas.map(
    ([out, entry, date, province, party]) => ({
      seat: seatOf.get(out) ?? null,
      date,
      out: person(out),
      in: person(entry),
      where: `${province} · ${party}`,
    }),
  );
  // Un mes por columna, del inicio de la legislatura a la disolución.
  const span: string[] = [];
  for (let m = source.balance.desde.slice(0, 7); m <= source.balance.hasta.slice(0, 7);) {
    span.push(m);
    const [y = 0, mm = 0] = m.split('-').map(Number);
    m = mm === 12 ? `${y + 1}-01` : `${y}-${String(mm + 1).padStart(2, '0')}`;
  }

  return (
    <>
      <ReportIntro title={electionPages.repite.title}>
        <p>
          {thousands(source.relevos.personas)} personas ocuparon los 350 escaños.{' '}
          {source.relevos.salidas.length} diputados causaron baja y les sustituyó el siguiente
          candidato de su lista.
        </p>
      </ReportIntro>
      <Grid>
        <Relevos seats={seats} box={box} departures={departures} span={span} />
      </Grid>
    </>
  );
}
