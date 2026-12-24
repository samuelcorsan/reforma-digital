import type { ReactNode } from 'react';
import { longDate } from '../../lib/elecciones/format';
import { semicircle } from '../../lib/elecciones/hemicycle';
import { shortParty } from '../../lib/elecciones/parties';
import { clusters, sunflower } from '../../lib/elecciones/seats';
import type { ElectionData } from './election-data';
import { Cell, Legend } from './report';
import { SeatsMap, type Seat } from './seats-map';

// Los 350 escaños de la elección, en su provincia y en el hemiciclo, con el color de quien los ganó.
// La usan la portada y «Los 350»; `footer` pone lo que va al pie (en la portada, el enlace de la
// tarjeta).
export function SeatsCard({
  data,
  span = 12,
  footer,
}: {
  data: ElectionData;
  span?: 7 | 12;
  footer?: ReactNode;
}) {
  const { history, map, e, k, details, codes, name, color, provinceHref, withSeats } = data;
  const order = (family: string) => history.familias.findIndex((f) => f.id === family);
  const won = codes.flatMap((code) => {
    const seats = (details[k]?.prov[code]?.c ?? [])
      .flatMap(([siglas, family, , n]) => Array.from({ length: n }, () => ({ siglas, family })))
      .sort((a, b) => order(a.family) - order(b.family));
    return seats.map((s, j) => ({ ...s, code, j, n: seats.length }));
  });
  const centres = clusters(
    Object.fromEntries(codes.map((c) => [c, e.prov[c]?.e ?? 0])),
    Object.fromEntries(codes.map((c) => [c, map.provincias[c]?.c ?? [0, 0]])),
  );
  // El hemiciclo, centrado sobre el mapa: cada familia ocupa una cuña.
  const plan = semicircle(won.length);
  const zoom = Math.min((map.ancho * 0.86) / 600, (map.alto * 0.8) / 300);
  const ox = (map.ancho - 600 * zoom) / 2;
  const oy = (map.alto - 300 * zoom) / 2 + 20;
  const points = [...won]
    .sort((a, b) => order(a.family) - order(b.family) || a.siglas.localeCompare(b.siglas, 'es'))
    .flatMap((s, i) => {
      const centre = centres[s.code];
      const place = plan.points[i];
      const spot = sunflower(s.n)[s.j];
      if (!centre || !place || !spot) return [];
      return [
        {
          ax: centre.x + spot.x,
          ay: centre.y + spot.y,
          bx: ox + place[0] * zoom,
          by: oy + place[1] * zoom,
          color: color(s.family),
          name: shortParty(s.siglas),
          detail: name(s.code),
          href: provinceHref(s.code),
        },
      ];
    });
  const xs = points.map((p) => p.ax);
  const west = Math.min(...xs);
  const width = Math.max(...xs) - west || 1;
  // Los del oeste salen antes; un pequeño desfase determinista evita que se muevan en bloque.
  const seats: Seat[] = points.map((p, i) => ({
    ...p,
    delay: Math.round((((p.ax - west) / width) * 0.45 + ((i * 37) % 100) / 1250) * 1700),
  }));
  // El dibujo, recortado a lo que ocupan los escaños en las dos vistas; 30 unidades de margen
  // dejan entrar la costa que queda por encima y por debajo de los puntos.
  const ys = seats.flatMap((s) => [s.ay, s.by]);
  const top = Math.max(0, Math.min(...ys) - 30);
  const height = Math.min(map.alto, Math.max(...ys) + 30) - top;

  return (
    <Cell span={span}>
      <SeatsMap
        width={map.ancho}
        top={top}
        height={height}
        provinces={Object.entries(map.provincias).map(([id, p]) => ({ id, name: p.circ, d: p.d }))}
        canarias={map.canarias}
        seats={seats}
        hemicycleRadius={5.3 * zoom}
        note={`Resultado del ${longDate(e.fecha)}.`}
      />
      <Legend
        small
        items={withSeats.map(([siglas, , family, , n]) => ({
          label: `${shortParty(siglas)} ${n}`,
          color: color(family),
        }))}
      />
      {footer}
    </Cell>
  );
}
