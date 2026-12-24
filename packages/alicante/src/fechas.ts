// Helpers de fecha compartidos por las fuentes del Ayuntamiento: el día natural en
// Europe/Madrid y la aritmética de días ISO (AAAA-MM-DD) sobre el calendario, sin zonas
// horarias. El reloj se inyecta como milisegundos para que los tests lo fijen.
const FORMATO_MADRID = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Madrid',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

function parteMadrid(tipo: 'year' | 'month' | 'day', ahoraMs: number): string {
  for (const parte of FORMATO_MADRID.formatToParts(new Date(ahoraMs))) {
    if (parte.type === tipo) return parte.value;
  }
  throw new Error(`no se pudo leer la parte ${tipo} de la fecha de Madrid`);
}

export function hoyMadrid(ahoraMs: number): string {
  return `${parteMadrid('year', ahoraMs)}-${parteMadrid('month', ahoraMs)}-${parteMadrid('day', ahoraMs)}`;
}

export function sumarDias(fecha: string, dias: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(fecha);
  if (match === null) throw new Error(`fecha inválida: ${fecha}`);
  const instante = new Date(
    Date.UTC(Number(match[1] ?? ''), Number(match[2] ?? '') - 1, Number(match[3] ?? '') + dias),
  );
  const anio = String(instante.getUTCFullYear()).padStart(4, '0');
  const mes = String(instante.getUTCMonth() + 1).padStart(2, '0');
  const dia = String(instante.getUTCDate()).padStart(2, '0');
  return `${anio}-${mes}-${dia}`;
}
