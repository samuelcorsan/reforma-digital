// API JSON de guardias de los colegios de Castilla-La Mancha (farmaciasdeguardia.cofcam.es), de cofcam.py: Albacete,
// Ciudad Real, Cuenca, Guadalajara y Toledo, con nombre, teléfono y coordenadas.

import { addDays } from '@reforma-digital/renfe/time';
import { type Adaptador, bytes, coincide, farmacia, leerJson } from '../comun';
import { FormatoDesconocido } from '../errores';

const API = 'https://farmaciasdeguardia.cofcam.es/api.php';
const FUENTE = 'Colegios de Farmacéuticos de Castilla-La Mancha (COFCAM)';
const PROVINCIAS: Record<string, string> = {
  '02': 'Albacete',
  '13': 'Ciudad Real',
  '16': 'Cuenca',
  '19': 'Guadalajara',
  '45': 'Toledo',
};

type Fila = Record<string, string | number | boolean | null | undefined>;
const s = (x: Fila[string]) => (x === null || x === undefined || x === '' ? null : String(x));

function convertir(d: Fila) {
  const ini = d.fecha_inicio && d.hora_inicio ? `${d.fecha_inicio}T${d.hora_inicio}` : null;
  let fin = d.fecha_fin && d.hora_fin ? `${d.fecha_fin}T${d.hora_fin}` : null;
  // Por si algún turno trae la fecha de fin sin avanzar.
  if (ini && fin && fin <= ini) fin = `${addDays(fin.slice(0, 10), 1)}${fin.slice(10, 16)}`;
  return farmacia({
    nombre: s(d.nombre),
    direccion: s(d.domicilio),
    municipio: s(d.localidad),
    zona: s(d.zona),
    telefono: s(d.telefono),
    lat: d.lat,
    lon: d.lng,
    horario: d.hora_inicio ? `De ${d.hora_inicio} a ${s(d.hora_fin) ?? ''}` : null,
    inicio: ini,
    fin,
    tipo: d.guardia_localizada ? 'localizada' : 'presencial',
    id_fuente: d.numero_farmacia,
  });
}

export const cofcam: Adaptador = {
  provincias: Object.keys(PROVINCIAS),
  incluyeNocheAnterior: true,
  async consultar(ctx, prov, dia, municipio) {
    const contenido = await bytes(ctx, API, FUENTE, {
      params: {
        action: 'list',
        fecha: dia,
        provincia: PROVINCIAS[prov.codigo]!,
        ...(municipio ? { localidad: municipio.toUpperCase() } : {}),
      },
    });
    const data = contenido.length ? leerJson(contenido, FUENTE) : null;
    // Un día sin guardias llega como "data": []. Si falta "data" (o no es una lista) la API ha cambiado.
    const lista = data && typeof data === 'object' && !Array.isArray(data) ? data.data : null;
    if (!Array.isArray(lista)) throw new FormatoDesconocido(FUENTE, 'la lista "data" del JSON');
    // La API filtra por subcadena ("Toledo" trae también sus barrios); quitamos lo que no es del municipio.
    const filas = (lista as Fila[]).filter(
      (d) =>
        !municipio ||
        coincide(municipio, s(d.localidad) ?? '') ||
        coincide(municipio, s(d.zona) ?? ''),
    );
    return {
      farmacias: filas
        .map(convertir)
        .sort((a, b) => (a.horario.inicio ?? '').localeCompare(b.horario.inicio ?? '')),
      fuente: { nombre: FUENTE, url: prov.guardias_url },
      avisos: [
        'Incluye los turnos de la noche anterior que acaban esa mañana: mira horario.inicio y horario.fin.',
      ],
    };
  },
};
