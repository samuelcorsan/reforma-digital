import Link from 'next/link';
import type { ReactNode } from 'react';
import { cn } from '@reforma-digital/design/lib/utils';
import { ButtonLink } from '@reforma-digital/design/ui/button-link';
import { getElections, getIndex, getPolls, read } from '../../lib/congreso/data';
import { accuracySchema, balanceSchema, projectionSchema } from '../../lib/congreso/schema';
import { candidates } from '../../lib/elecciones/candidates';
import { change, decimal, formatDate, percent, thousands } from '../../lib/elecciones/format';
import { origins } from '../../lib/elecciones/laws';
import { electionPages, electionsHref, type ElectionPage } from '../../lib/elecciones/pages';
import { pollResults, shortParty } from '../../lib/elecciones/parties';
import { Icon } from '../brand/icon';
import { href, Source } from '../congreso/common';
import { electionData } from './election-data';
import { Portrait } from './portrait';
import { ProvincePicker, type ProvinceSummary } from './province-picker';
import { Hemicycle } from './province-section';
import { Bars, CardCta, Cell, Chapter, Grid, Legend, PageCard, Stat } from './report';
import { SeatBars } from './seat-bars';
import { SeatChange } from './seat-change';
import { SeatsCard } from './seats-card';
import { Tips } from './tips';

const chapters = [
  { id: 'tu-provincia', title: 'Resultados por provincia' },
  { id: 'mapa', title: 'Fuerza más votada' },
  { id: 'escanos', title: 'Reparto de escaños' },
  { id: 'encuestas', title: 'Encuestas y resultado' },
  { id: 'historia', title: 'Elecciones desde 1977' },
  { id: 'entrevistas', title: 'Entrevistas a los candidatos' },
  { id: 'legislatura', title: 'XV legislatura' },
];

const card = (id: ElectionPage, span: 4 | 6 | 12, children?: ReactNode) => (
  <PageCard
    key={id}
    href={electionsHref(id)}
    title={electionPages[id].title}
    text={electionPages[id].text}
    cta={electionPages[id].cta}
    span={span}
  >
    {children}
  </PageCard>
);

// Meses contados desde el año 0, para colocar fechas en una escala mensual.
const month = (iso: string) => Number(iso.slice(0, 4)) * 12 + Number(iso.slice(5, 7)) - 1;

// Los años bajo un gráfico de una columna por mes, cada uno donde empieza su enero.
function Years({ from, count }: { from: number; count: number }) {
  const first = Math.ceil(from / 12);
  const last = Math.floor((from + count - 1) / 12);
  return (
    <p aria-hidden="true" className="relative m-0 h-4 font-mono text-xs text-muted-foreground">
      {Array.from({ length: last - first + 1 }, (_, i) => (
        <span
          key={first + i}
          className="absolute border-l border-border pl-1 left-(--left)"
          style={{ '--left': `${(((first + i) * 12 - from) / count) * 100}%` }}
        >
          {first + i}
        </span>
      ))}
    </p>
  );
}

// Una barra por mes, partida en tramos de color, con los años debajo. Misma altura en todas las
// tarjetas para que los gráficos de un capítulo se lean igual.
function MonthBars({
  from,
  columns,
}: {
  from: number;
  columns: { value: number; color: string }[][];
}) {
  const totals = columns.map((column) => column.reduce((sum, s) => sum + s.value, 0));
  const top = Math.max(...totals, 1);
  return (
    <div className="grid gap-1.5">
      <div aria-hidden="true" className="flex h-20 items-end gap-px">
        {columns.map((column, i) => (
          <span
            key={i}
            className="flex flex-1 flex-col-reverse overflow-hidden rounded-t-xs h-(--h)"
            style={{ '--h': `${((totals[i] ?? 0) / top) * 100}%` }}
          >
            {column.map((s) => (
              <i
                key={s.color}
                className="block grow-(--grow) bg-(--bg)"
                style={{ '--grow': s.value, '--bg': s.color }}
              />
            ))}
          </span>
        ))}
      </div>
      <Years from={from} count={columns.length} />
    </div>
  );
}

function Spark({
  values,
  label,
  from,
  to,
}: {
  values: number[];
  label: string;
  from: string;
  to: string;
}) {
  const top = Math.max(...values);
  const bottom = Math.min(...values);
  const points = values.map(
    (v, i) =>
      `${(i / (values.length - 1)) * 100},${38 - ((v - bottom) / (top - bottom || 1)) * 36}`,
  );
  return (
    <div className="mt-auto grid gap-2">
      <svg
        viewBox="0 0 100 40"
        preserveAspectRatio="none"
        role="img"
        aria-label={label}
        className="block h-20 w-full overflow-visible"
      >
        <polyline
          fill="none"
          stroke="currentColor"
          strokeWidth={1.5}
          vectorEffect="non-scaling-stroke"
          points={points.join(' ')}
        />
      </svg>
      <p className="m-0 flex justify-between font-mono text-sm text-muted-foreground">
        <span>{from}</span>
        <span>{to}</span>
      </p>
    </div>
  );
}

// Lo que decían las encuestas y lo que se votó, partido a partido.
function Compared({
  rows,
  digits,
}: {
  digits: 0 | 1;
  rows: {
    id: string;
    nombre: string;
    color: string;
    polled: number;
    real: number;
  }[];
}) {
  return (
    <table className="w-full border-collapse text-left">
      <thead>
        <tr className="border-b border-border text-sm text-muted-foreground">
          <th className="py-2 font-normal">Partido</th>
          <th className="py-2 pl-2 text-right font-normal">Encuestas</th>
          <th className="py-2 pl-2 text-right font-normal">Resultado</th>
          <th className="py-2 pl-2 text-right font-normal">
            <abbr title="Diferencia" className="no-underline">
              Dif.
            </abbr>
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id} className="border-b border-border last:border-0">
            <td className="py-2">
              <span className="inline-flex items-center gap-2">
                <i
                  className="block size-2.5 shrink-0 rounded-full bg-(--bg)"
                  style={{ '--bg': r.color }}
                />
                {r.nombre}
              </span>
            </td>
            <td className="py-2 text-right font-mono text-muted-foreground tabular-nums">
              {decimal(r.polled, digits)}
            </td>
            <td className="py-2 text-right font-mono font-medium tabular-nums">
              {decimal(r.real, digits)}
            </td>
            <td className="py-2 text-right font-mono tabular-nums">
              {change(Number((r.real - r.polled).toFixed(digits)), digits)}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export async function ElectionsHome() {
  const [data, election, source, index, polls, accuracy, projection] = await Promise.all([
    electionData(),
    getElections(),
    read('elecciones/elecciones.json', balanceSchema),
    getIndex(),
    getPolls(),
    read('encuestas/aciertos.json', accuracySchema),
    read('encuestas/proyeccion.json', projectionSchema),
  ]);
  const { history, map, e: last, E, k, details, withSeats, largest, turnoutBefore } = data;
  const first = E[0];
  const previous = E[k - 1];
  if (!first || !previous || !largest) throw new Error('El histórico de elecciones está vacío');
  const year = last.fecha.slice(0, 4);
  const firstYear = first.fecha.slice(0, 4);
  const turnout = last.votantes / last.censo;
  const turnoutChange = turnoutBefore === null ? null : (turnout - turnoutBefore) * 100;

  // Tu provincia.
  const provinces: ProvinceSummary[] = data.provinces
    .map((p) => {
      const before = previous.prov[p.code]?.e ?? p.seats;
      const change = p.seats - before;
      return {
        id: p.code,
        name: p.name,
        seats: p.seats,
        note: change
          ? `${Math.abs(change) === 1 ? 'Un escaño' : `${Math.abs(change)} escaños`} ${change > 0 ? 'más' : 'menos'} que en ${data.label(previous)}${last.fecha === election.votacion ? `, por población (${election.decreto.rd})` : ''}.`
          : `Mismo número de escaños que en ${data.label(previous)}.`,
        stats: [
          {
            value: percent(p.turnout),
            caption: `de participación (conjunto de España: ${percent(turnout)})`,
          },
          {
            value: thousands(p.price),
            caption: `votos por escaño (conjunto de España: ${thousands(last.validos / 350)})`,
          },
          ...(p.last
            ? [
                {
                  value: thousands(p.last.missing),
                  caption: `votos faltaron a ${p.last.to} para obtener el último escaño, asignado a ${p.last.from}`,
                },
              ]
            : []),
        ],
        parties: (details[k]?.prov[p.code]?.c ?? [])
          .filter(([, , , s]) => s > 0)
          .map(([name, family, , s]) => ({
            name: shortParty(name),
            seats: s,
            color: data.color(family),
          })),
        deputiesHref: p.href,
        geographyHref: href(`geografia/${p.code}`),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'es'));

  // El reparto por población es el de las elecciones convocadas; no vale para las anteriores.
  const changes =
    last.fecha === election.votacion
      ? election.escanos_cambian.filter(([id]) => map.provincias[id])
      : [];
  const changesText = new Intl.ListFormat('es', { type: 'conjunction' }).format(
    changes.map(([id, before, after]) => {
      const n = Math.abs(after - before);
      return `${data.name(id)} ${after > before ? 'gana' : 'pierde'} ${n === 1 ? 'un escaño' : `${n} escaños`}`;
    }),
  );

  // El precio de un escaño, de la provincia más cara a la más barata.
  const prices = Object.entries(last.prov)
    .map(([id, p]) => ({ name: map.provincias[id]?.corto ?? id, price: p.validos / p.e }))
    .sort((a, b) => b.price - a.price);
  const dearest = prices[0];
  const cheapest = prices.at(-1);
  if (!dearest || !cheapest) throw new Error('Faltan los resultados por provincia');
  const priceRow = (p: { name: string; price: number }) => ({
    label: p.name,
    value: p.price,
    display: thousands(p.price),
  });

  // El mapa del voto: la candidatura más votada en cada provincia.
  const won: Record<string, { label: string; color: string; n: number }> = {};
  for (const { winner: w } of data.provinces)
    if (w) won[w.brand] = { label: w.brand, color: w.color, n: (won[w.brand]?.n ?? 0) + 1 };
  const winners = Object.values(won).sort((x, y) => y.n - x.n);
  const topWinner = winners[0];

  // La legislatura.
  const b = source.balance;
  const caducan = source.caducan;
  // Una columna por mes, de la sesión constitutiva a la disolución.
  const firstMonth = month(b.desde);
  const monthCount = month(b.hasta) - firstMonth + 1;
  const monthOf = (iso: string) => month(iso) - firstMonth;
  const lawColumns = Array.from({ length: monthCount }, (_, i) =>
    origins.map(([id, , color]) => ({
      value: caducan.lista.filter((law) => law[3] === id && monthOf(law[5]) === i).length,
      color,
    })),
  );
  const votesByMonth = new Map(index.meses.map((m) => [monthOf(`${m.mes}-01`), m.votaciones]));
  const voteColumns = Array.from({ length: monthCount }, (_, i) => [
    { value: votesByMonth.get(i) ?? 0, color: 'var(--foreground)' },
  ]);

  // Las encuestas: la media y la proyección de la víspera, frente a los votos y los escaños.
  const results = last.fecha === polls.eleccion ? pollResults(last) : {};
  const compared = polls.partidos.flatMap((p) => {
    const vote = projection.media[p.id];
    const r = results[p.id];
    return vote === undefined || !r
      ? []
      : [{ ...p, vote, seats: projection.central[p.id] ?? 0, result: r }];
  });
  compared.sort((a, b) => b.result.vote - a.result.vote);
  const accuracyByDate = [...accuracy.elecciones].sort((x, y) => x.fecha.localeCompare(y.fecha));
  const lastAccuracy = accuracyByDate.at(-1);
  const worstAccuracy = Math.max(...accuracyByDate.map((e) => e.media_mae));
  const accuracyCard = card(
    'acierto',
    12,
    lastAccuracy && (
      <>
        <Stat
          value={`${decimal(lastAccuracy.media_mae, 2)} pt`}
          caption={`de error medio de las encuestas en ${lastAccuracy.fecha.slice(0, 4)}`}
        />
        <div aria-hidden="true" className="grid auto-cols-fr grid-flow-col items-end gap-1.5">
          {accuracyByDate.map((e) => (
            <span key={e.id} className="grid gap-1.5">
              <i
                className={cn(
                  'block rounded-t-sm',
                  e === lastAccuracy ? 'bg-brand' : 'bg-muted-foreground/30',
                  'h-(--h)',
                )}
                style={{ '--h': `${(e.media_mae / worstAccuracy) * 56}px` }}
              />
              <span className="text-center font-mono text-xs text-muted-foreground">
                {e.fecha.slice(2, 4)}
              </span>
            </span>
          ))}
        </div>
      </>
    ),
  );

  const presentFamilies = history.familias.filter((f) =>
    E.some((e) => (e.fam[f.id]?.[1] ?? 0) > 0),
  );

  const chapter = (id: string) => {
    const c = chapters.find((c) => c.id === id);
    if (!c) throw new Error(`Capítulo desconocido: ${id}`);
    return c;
  };

  return (
    <>
      <div className="flex flex-col items-center gap-8 pt-4 pb-12 text-center lg:pt-8 lg:pb-16">
        <div className="grid justify-items-center gap-4">
          <h1 className="m-0 max-w-[20ch] font-heading text-4xl leading-1.08 font-normal lg:text-56">
            Resultados de las elecciones del{' '}
            {formatDate(last.fecha, { day: 'numeric', month: 'long' })}
          </h1>
          <p className="m-0 max-w-[58ch] text-lg leading-relaxed text-muted-foreground">
            {data.summary}
          </p>
        </div>
      </div>
      <Grid>
        <Cell span={7}>
          <Hemicycle data={data} limit={withSeats.length} caption={year} />
        </Cell>
        <Cell span={5}>
          <SeatBars data={data} />
        </Cell>
        <Cell span={6}>
          <SeatChange data={data} />
        </Cell>
        <Cell span={6}>
          <Stat
            value={percent(turnout)}
            caption={
              turnoutChange === null
                ? 'de participación'
                : `de participación, ${turnoutChange >= 0 ? '+' : '−'}${decimal(Math.abs(turnoutChange))} puntos respecto a ${data.label(previous)}`
            }
          />
          <Stat value={thousands(last.votantes)} caption="votantes" />
          <Stat
            value={withSeats.length}
            caption={`candidaturas con escaño (${previous.partidos.filter(([, , , , s]) => s > 0).length} en ${data.label(previous)})`}
          />
          {last.sin_cera && (
            <p className="m-0 text-muted-foreground">
              Los escaños son los definitivos. El voto de los residentes en el extranjero cambió
              uno: el último de A Coruña pasó del BNG al PSOE. Los votos y la participación, también
              la de {data.label(previous)}, son los de la noche electoral, sin ese voto.
            </p>
          )}
          <ButtonLink
            render={<Link href={electionsHref(last.id)} />}
            variant="outline"
            size="xl"
            className="mt-auto justify-self-start self-start"
          >
            Resultados completos <Icon name="derecha" size={16} />
          </ButtonLink>
        </Cell>
      </Grid>

      <Chapter
        {...chapter('tu-provincia')}
        insight="Escaños, participación y último escaño en cada una de las 52 circunscripciones."
      >
        <Cell>
          <ProvincePicker provinces={provinces} />
        </Cell>
      </Chapter>

      {topWinner && (
        <Chapter
          {...chapter('mapa')}
          insight={
            <>
              <b>{topWinner.label}</b> fue la candidatura más votada en {topWinner.n} de las{' '}
              {data.provinces.length} circunscripciones.
            </>
          }
        >
          <Cell span={7}>
            {/* Las provincias no entran en el orden de tabulación: el buscador de «Resultados por provincia» lleva a cada ficha. */}
            <Tips>
              <svg
                viewBox={`0 0 ${map.ancho} ${map.alto}`}
                role="img"
                aria-label={`Mapa de España con el color de la candidatura más votada en cada provincia en ${year}`}
                className="block h-auto w-full"
              >
                {data.provinces.map((p) => (
                  <a
                    key={p.code}
                    href={href(`geografia/${p.code}`)}
                    tabIndex={-1}
                    data-tip={p.name}
                    data-tip-text={data.tipFor(p.code)}
                    data-tip-color={p.winner?.color}
                    className="[&:hover>path]:opacity-75"
                  >
                    <path
                      d={map.provincias[p.code]?.d}
                      fill={p.winner?.color ?? 'var(--muted)'}
                      className="stroke-background"
                      strokeWidth={0.8}
                    />
                  </a>
                ))}
                <path d={map.canarias} fill="none" className="stroke-border" strokeWidth={0.8} />
              </svg>
            </Tips>
            <Legend items={winners.map((w) => ({ label: `${w.label} ${w.n}`, color: w.color }))} />
          </Cell>
          <div className="col-span-12 grid grid-cols-12 gap-4 md:col-span-5">
            {card('mapa', 12)}
            {card('voto', 12)}
          </div>
        </Chapter>
      )}

      <Chapter
        {...chapter('escanos')}
        insight={
          <>
            Cada provincia es una circunscripción y elige a sus propios diputados. Un escaño en{' '}
            {dearest.name} requirió <b>{decimal(dearest.price / cheapest.price)} veces más votos</b>{' '}
            que en {cheapest.name}.
          </>
        }
      >
        {/* Como las demás tarjetas, toda la tarjeta lleva a «Los 350»; las pestañas y los escaños quedan encima del enlace. */}
        <SeatsCard
          data={data}
          span={7}
          footer={
            <Link
              href={electionsHref('350')}
              className="mt-auto self-end no-underline outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-3 focus-visible:after:ring-ring/50"
            >
              <CardCta>{electionPages['350'].cta}</CardCta>
            </Link>
          }
        />
        <div className="col-span-12 grid grid-cols-12 grid-rows-[auto_auto_auto_1fr] gap-4 md:col-span-5">
          {card(
            'escano',
            12,
            <>
              <div className="grid gap-3">
                <Bars rows={prices.slice(-5).reverse().map(priceRow)} max={dearest.price} narrow />
                <span aria-hidden="true" className="font-mono text-sm text-muted-foreground">
                  …
                </span>
                <Bars
                  rows={prices
                    .slice(0, 5)
                    .reverse()
                    .map((p) => ({ ...priceRow(p), color: 'var(--brand)' }))}
                  max={dearest.price}
                  narrow
                />
              </div>
              {changes.length > 0 && (
                <p className="m-0 border-t border-border pt-4 text-muted-foreground">
                  Por población, {changesText} respecto a {data.label(previous)}.
                </p>
              )}
            </>,
          )}
        </div>
      </Chapter>

      <Chapter
        {...chapter('encuestas')}
        insight={
          lastAccuracy && (
            <>
              En {lastAccuracy.fecha.slice(0, 4)}, la media de las encuestas falló{' '}
              <b>{decimal(lastAccuracy.media_mae, 2)} puntos por partido</b>.
            </>
          )
        }
      >
        {compared.length > 0 && (
          <>
            <Cell span={6} label="Voto (%)">
              <Compared
                digits={1}
                rows={compared
                  .slice(0, 8)
                  .map((p) => ({ ...p, polled: p.vote, real: p.result.vote }))}
              />
              <p className="m-0 text-sm text-muted-foreground">
                En las dos tablas, el PP incluye UPN-PP, y Frente Amplio, sus candidaturas de Aragón
                y Canarias.
              </p>
              <Source url={polls.fuente}>Encuestas: Wikipedia, CC BY-SA 4.0</Source>
            </Cell>
            <Cell span={6} label="Escaños">
              <Compared
                digits={0}
                rows={[...compared]
                  .sort((a, b) => b.result.seats - a.result.seats)
                  .slice(0, 8)
                  .map((p) => ({ ...p, polled: p.seats, real: p.result.seats }))}
              />
              <p className="m-0 text-sm text-muted-foreground">
                {compared.reduce((sum, p) => sum + Math.max(0, p.seats - p.result.seats), 0)} de los
                350 escaños fueron a otro partido. Los de las encuestas salen de repartir su media
                de la víspera provincia a provincia, con el sistema D'Hondt y el voto de 2023 como
                base.
              </p>
            </Cell>
          </>
        )}
        {accuracyCard}
      </Chapter>

      <Chapter
        {...chapter('historia')}
        insight={
          <>
            Reparto de los 350 escaños en las <b>{E.length} elecciones generales</b> celebradas
            desde {firstYear}.
          </>
        }
      >
        <Cell>
          <Tips className="grid auto-cols-fr grid-flow-col gap-0.5 sm:gap-1">
            {history.elecciones.map((e, i) => {
              const ranked = history.familias
                .map((f) => ({ name: f.nombre, color: f.color, seats: e.fam[f.id]?.[1] ?? 0 }))
                .filter((f) => f.seats)
                .sort((x, y) => y.seats - x.seats);
              const name = `Elecciones de ${formatDate(e.fecha, { month: 'long', year: 'numeric' })}`;
              const summary = ranked
                .slice(0, 3)
                .map((f) => `${f.name} ${f.seats}`)
                .join(' · ');
              return (
                <Link
                  key={e.id}
                  href={electionsHref(e.id)}
                  aria-label={`${name}: ${summary}`}
                  data-tip={name}
                  data-tip-text={summary}
                  data-tip-color={ranked[0]?.color}
                  className="group grid min-w-0 grid-cols-1 gap-2 rounded-md no-underline outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <div className="flex h-60 flex-col overflow-hidden rounded-md transition-opacity group-hover:opacity-75">
                    {history.familias.map((f) => {
                      const seatsOf = e.fam[f.id]?.[1] ?? 0;
                      return seatsOf ? (
                        <i
                          key={f.id}
                          className="block h-(--h) bg-(--bg)"
                          style={{ '--h': `${(seatsOf / 350) * 100}%`, '--bg': f.color }}
                        />
                      ) : null;
                    })}
                  </div>
                  <span
                    className={cn(
                      'justify-self-center text-center font-mono text-xs text-muted-foreground sm:text-sm',
                      i % 2 && 'max-sm:invisible',
                    )}
                  >
                    {e.fecha.slice(0, 4)}
                    {history.elecciones.filter((x) => x.fecha.startsWith(e.fecha.slice(0, 4)))
                      .length > 1 && (
                      <span className="block">{formatDate(e.fecha, { month: 'short' })}</span>
                    )}
                  </span>
                </Link>
              );
            })}
          </Tips>
          <Legend items={presentFamilies.map((f) => ({ label: f.nombre, color: f.color }))} />
        </Cell>
        <Cell span={6}>
          <Stat
            value={decimal(last.metricas.nep_votos)}
            caption={`número efectivo de partidos en ${year} (${decimal(first.metricas.nep_votos)} en ${firstYear})`}
          />
          <Spark
            values={history.elecciones.map((e) => e.metricas.nep_votos)}
            label={`Número efectivo de partidos desde ${firstYear}`}
            from={firstYear}
            to={year}
          />
        </Cell>
        <Cell span={6}>
          <Stat
            value={percent(turnout)}
            caption={`de participación en ${year}${last.sin_cera ? ', sin el voto desde el extranjero' : ''} (${percent(first.votantes / first.censo)} en ${firstYear})`}
          />
          <Spark
            values={history.elecciones.map((e) => e.votantes / e.censo)}
            label={`Participación desde ${firstYear}`}
            from={firstYear}
            to={year}
          />
        </Cell>
        {card('historico', 6)}
        {card('metricas', 6)}
      </Chapter>

      <Chapter
        {...chapter('entrevistas')}
        insight={
          <>
            Entrevistas a los cuatro candidatos con el mismo método: cada afirmación comprobable se
            contrasta con <b>fuentes oficiales</b> y pasa una segunda revisión con IA.
          </>
        }
      >
        {card(
          'entrevistas',
          4,
          <div className="flex">
            {candidates.map((c) => (
              <Portrait
                key={c.slug}
                candidate={c}
                kind="avatar"
                sizes="112px"
                className="-mr-2 size-16 ring-4 ring-card"
              />
            ))}
          </div>,
        )}
        {card('entrevistas/comparar', 4)}
        {card('entrevistas/metodologia', 4)}
      </Chapter>

      <Chapter
        {...chapter('legislatura')}
        insight={
          <>
            La disolución dejó sin aprobar{' '}
            <b>{thousands(caducan.total)} iniciativas legislativas</b>. La mayoría eran
            proposiciones de ley de los grupos parlamentarios.
          </>
        }
      >
        {card(
          'caducan',
          4,
          <>
            <Stat
              value={thousands(caducan.total)}
              caption="iniciativas legislativas caducaron sin completar su tramitación"
            />
            <MonthBars from={firstMonth} columns={lawColumns} />
            <Legend items={origins.map(([, label, color]) => ({ label, color }))} small />
          </>,
        )}
        {card(
          'legislatura',
          4,
          <>
            <Stat
              value={thousands(b.votaciones)}
              caption={
                b.mas_ajustada
                  ? `votaciones; la más ajustada, ${b.mas_ajustada.si} votos a favor y ${b.mas_ajustada.no} en contra`
                  : `votaciones en ${b.plenos} sesiones plenarias`
              }
            />
            <MonthBars from={firstMonth} columns={voteColumns} />
          </>,
        )}
        {card(
          'repite',
          4,
          <Stat
            value={source.relevos.salidas.length}
            caption="diputados dejaron su escaño antes de la disolución"
          />,
        )}
      </Chapter>
    </>
  );
}
