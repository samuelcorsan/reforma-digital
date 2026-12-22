// Madrid (madrid.py y cofm.py). La capital, con los datos abiertos del Ayuntamiento (origen: Colegio de Farmacéuticos
// de Madrid, CC BY 4.0): el CSV trae todo el año, solo de la capital, y la farmacia viene como número, sin nombre. El
// resto de la Comunidad, con el buscador del Colegio, solo para hoy (y, de madrugada, las de ayer que siguen abiertas).

import { addDays } from '@reforma-digital/renfe/time';
import {
  type Adaptador,
  cacheado,
  coincide,
  csv,
  delMunicipio,
  dosHoras,
  farmacia,
  instante,
  pedirJson,
  tramo,
  type Obj,
  str,
  titulo,
  ddmmaaaa,
} from '../comun';
import { noVacia, SinCobertura } from '../errores';

const CSV_URL =
  'https://datos.madrid.es/dataset/214440-0-farmacias-guardia/resource/214440-3-farmacias-guardia-csv/download/farmacias.csv';
const FUENTE = 'Ayuntamiento de Madrid, datos abiertos (origen: COF Madrid)';
const COFM_API = 'https://www.cofm.es/rest/farmacias/es?direccion=';
const COFM = 'Colegio Oficial de Farmacéuticos de Madrid';
const SIN_NOMBRE =
  'Esta fuente no publica el nombre de la farmacia: id_fuente es su número en el colegio.';

function filas(contenido: Uint8Array, dia: string) {
  const fecha = ddmmaaaa(dia);
  return csv(new TextDecoder().decode(contenido))
    .filter((r) => (r.Fecha ?? '').trim() === fecha)
    .map((r) => {
      const dur = r['Duración'] ?? '';
      return farmacia({
        direccion: r['Dirección'],
        municipio: titulo(r.Municipio ?? ''),
        zona: r.Barrio,
        telefono: r['Teléfono'],
        horario: dur,
        ...tramo(dia, ...dosHoras(dur.includes('(') ? dur.slice(dur.indexOf('(')) : dur)),
        id_fuente: r.Farmacia,
      });
    });
}

function delColegio(datos: unknown) {
  return ((datos as Obj[] | null) ?? []).flatMap((d) => {
    const h = /^(\S+) (\S+?)-(\d{4}-\S+) (\S+)$/.exec(str(d.horarioGuardia) ?? '');
    if (!d.guardia || !h) return [];
    return [
      farmacia({
        direccion: str(d.direccion),
        municipio: str(d.poblacion),
        codigo_postal: str(d.codigoPostal),
        telefono: str(d.telefono),
        lat: d.latitud,
        lon: d.longitud,
        horario: str(d.horarioGuardiaDesc),
        inicio: `${h[1]}T${h[2]}`,
        fin: `${h[3]}T${h[4]}`,
        id_fuente: d.identificador,
      }),
    ];
  });
}

export const madrid: Adaptador = {
  provincias: ['28'],
  async consultar(ctx, prov, dia, municipio) {
    if (municipio && !coincide(municipio, 'Madrid')) {
      // Las de ayer que siguen abiertas ya vienen en la consulta de hoy (abajo): no hay que añadir nada.
      if (dia === addDays(ctx.hoy, -1))
        return { farmacias: [], fuente: { nombre: COFM, url: prov.guardias_url }, avisos: [] };
      if (dia !== ctx.hoy)
        throw new SinCobertura(
          'Fuera de Madrid capital, el Colegio solo publica las guardias de hoy.',
        );
      const datos = await pedirJson(ctx, COFM_API, COFM);
      // Valen también las que empezaron ayer y siguen abiertas: dos días seguidos de guardia salen en un solo tramo, y
      // pasada la medianoche el Colegio tarda en publicar las de hoy. Hasta entonces no se puede decir que en un
      // municipio no haya ninguna.
      const todas = noVacia(delColegio(datos), COFM);
      const deHoy = todas.some((f) => f.horario.inicio!.startsWith(dia));
      const suyas = delMunicipio(
        todas.filter(
          ({ horario: h }) =>
            h.inicio!.slice(0, 10) <= dia &&
            (h.inicio!.startsWith(dia) || instante(h.fin!) > ctx.ahora),
        ),
        municipio,
        prov.codigo,
      );
      if (!deHoy && !suyas.length)
        throw new SinCobertura('El Colegio todavía no ha publicado las guardias que empiezan hoy.');
      const avisos = deHoy
        ? []
        : [
            'El Colegio todavía no ha publicado las guardias que empiezan hoy: solo salen las que empezaron ayer y siguen abiertas.',
          ];
      return {
        farmacias: suyas,
        fuente: { nombre: COFM, url: prov.guardias_url },
        avisos: [...avisos, SIN_NOMBRE],
      };
    }
    if (dia.slice(0, 4) !== ctx.hoy.slice(0, 4))
      throw new SinCobertura('El fichero de datos abiertos solo trae el año en curso.');
    // Se publica una vez al mes con el año entero: basta con bajarlo una vez al día.
    const farmacias = filas(await cacheado(ctx, CSV_URL, FUENTE, 86400), dia);
    if (!farmacias.length)
      throw new SinCobertura(`El fichero de datos abiertos no trae guardias para el ${dia}.`);
    return {
      farmacias,
      fuente: { nombre: FUENTE, url: CSV_URL, licencia: 'CC BY 4.0' },
      avisos: municipio
        ? [SIN_NOMBRE]
        : [
            'Solo Madrid capital: para otros municipios de la Comunidad, pasa el municipio.',
            SIN_NOMBRE,
          ],
    };
  },
};
