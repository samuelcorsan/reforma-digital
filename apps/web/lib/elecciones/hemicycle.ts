// Un hemiciclo de semicírculos concéntricos: los escaños van de
// izquierda a derecha, así que cada partido ocupa una cuña seguida.
export function semicircle(total = 350) {
  const rows = 10;
  const outer = 300;
  const radii = Array.from({ length: rows }, (_, i) => outer * (0.4 + (0.6 * i) / (rows - 1)));
  const sum = radii.reduce((t, r) => t + r, 0);
  // Escaños por fila, en proporción a su radio, y lo que sobre o falte en las de fuera.
  const counts = radii.map((r) => Math.round((total * r) / sum));
  for (let i = rows - 1; counts.reduce((t, n) => t + n, 0) !== total; i = (i + rows - 1) % rows)
    counts[i] = (counts[i] ?? 0) + (counts.reduce((t, n) => t + n, 0) < total ? 1 : -1);
  const seats = radii.flatMap((r, i) => {
    const n = counts[i] ?? 0;
    return Array.from({ length: n }, (_, j) => {
      const a = Math.PI * (1 - j / Math.max(1, n - 1));
      return { a, x: outer + r * Math.cos(a), y: outer - r * Math.sin(a) };
    });
  });
  seats.sort((p, q) => q.a - p.a);
  return {
    box: `-8 -8 ${outer * 2 + 16} ${outer + 16}`,
    points: seats.map((p): [number, number] => [p.x, p.y]),
    label: { x: outer, y: outer - 20, size: 64 },
  };
}
