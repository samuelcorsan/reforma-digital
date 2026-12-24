// Colegio de Farmacéuticos de la Región de Murcia (murcia.py). La API da el estado de hoy de las 582 farmacias. Para
// otro día hay que pedir el calendario de cada una, así que solo se hace en municipios con pocas farmacias.

import {
  type Adaptador,
  coincide,
  delMunicipio,
  type Farmacia,
  farmacia,
  hhmm,
  pedirJson,
  tramo,
  variantes,
  type Obj,
  str,
} from '../comun';
import { FormatoDesconocido, noVacia, SinCobertura } from '../errores';

const API = 'https://guardias.cofrm.com/api/pharmacies';
const FUENTE = 'Colegio Oficial de Farmacéuticos de la Región de Murcia';
const MAX_CALENDARIOS = 12;

// `municipality` es "36 - San Pedro del Pinatar"; `town` es el pueblo o la pedanía.
const municipioDe = (d: Obj) => {
  const m = str(d.municipality) ?? '';
  return m.includes(' - ') ? m.slice(m.indexOf(' - ') + 3) : '';
};

const ficha = (
  d: Obj,
  extra: { horario: string; inicio: string | null; fin: string | null; tipo?: string },
) =>
  farmacia({
    nombre: str(d.name),
    direccion: str(d.address),
    zona: str(d.town),
    municipio: municipioDe(d) || str(d.town),
    codigo_postal: str(d.postalCode),
    telefono: str(d.phone),
    id_fuente: d.pharmacyNumber,
    ...extra,
  });

/** Hoy: las que están de guardia y las que abren las 24 horas, que la web no marca como guardia. */
function parsear(datos: unknown, dia: string): Farmacia[] {
  return ((datos as Obj[] | null) ?? []).flatMap((d) => {
    const texto = str(d.currentDaySchedule) ?? '';
    const horas = hhmm(texto);
    const todoElDia = horas.length === 2 && horas[0] === '00:00' && horas[1] === '23:59';
    if (!d.isOnCallRotation && !todoElDia) return [];
    const ultima = horas.at(-1);
    const t = tramo(dia, horas[0], ultima === '23:59' ? '00:00' : ultima);
    return [
      ficha(d, { horario: texto, ...t, tipo: d.isOnCallRotation ? 'presencial' : '24 horas' }),
    ];
  });
}

function deCalendario(d: Obj, calendario: unknown, dia: string) {
  if (!Array.isArray(calendario)) throw new FormatoDesconocido(FUENTE, 'la lista del calendario');
  return (calendario as Obj[])
    .filter(
      (x) => (str(x.title) ?? '').startsWith('On-Call') && String(x.start).slice(0, 10) === dia,
    )
    .map((x) => {
      const [start, end] = [String(x.start), String(x.end)];
      return ficha(d, {
        horario: `De ${start.slice(11, 16)} a ${end.slice(11, 16)}`,
        inicio: start,
        fin: end,
      });
    });
}

export const murcia: Adaptador = {
  provincias: ['30'],
  async consultar(ctx, prov, dia, municipio) {
    const fuente = { nombre: FUENTE, url: 'https://guardias.cofrm.com/' };
    if (dia !== ctx.hoy && !municipio)
      throw new SinCobertura(
        'Para otra fecha, la web de Murcia obliga a mirar farmacia por farmacia: indica el municipio.',
      );
    // Pide `town=MURCIA`, pero devuelve toda la Región.
    const datos = noVacia(
      (await pedirJson(ctx, API, FUENTE, { params: { town: 'MURCIA' } })) as Obj[],
      FUENTE,
    );
    if (dia === ctx.hoy) {
      const suyas = delMunicipio(noVacia(parsear(datos, dia), FUENTE), municipio, prov.codigo);
      return {
        farmacias: suyas,
        fuente,
        avisos: [
          'tipo «24 horas»: abre siempre, aunque la web no la marca de guardia.',
          'Si el horario acaba a medianoche, la guardia puede seguir hasta la mañana siguiente.',
        ],
      };
    }
    const vs = variantes(municipio!, prov.codigo);
    const suyas = datos.filter((d) =>
      vs.some((v) => coincide(v, municipioDe(d)) || coincide(v, str(d.town) ?? '')),
    );
    // Sin farmacias que coincidan no se sabe si no tiene o si la fuente escribe el nombre de otra manera: «no lo sé».
    if (!suyas.length)
      throw new SinCobertura(
        `No encuentro ${municipio} entre las farmacias de la Región de Murcia.`,
      );
    if (suyas.length > MAX_CALENDARIOS)
      throw new SinCobertura(
        `Para otra fecha hay que mirar el calendario de las ${suyas.length} farmacias de ${municipio}, y son demasiadas peticiones.`,
      );
    const farmacias = [];
    for (const d of suyas)
      farmacias.push(
        ...deCalendario(d, await pedirJson(ctx, `${API}/${String(d.id)}/calendar`, FUENTE), dia),
      );
    if (!farmacias.length)
      throw new SinCobertura(
        `Los calendarios de las farmacias de ${municipio} no traen guardias para el ${dia}.`,
      );
    return { farmacias, fuente, avisos: [] };
  },
};
