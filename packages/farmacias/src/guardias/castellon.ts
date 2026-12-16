// Provincia de Castellón (castellon.py): datos abiertos de la Diputación (Opendatasoft, CC BY) para hoy y, para otras
// fechas, el buscador del Colegio.

import {
  type Adaptador,
  bytes,
  csv,
  delMunicipio,
  dosHoras,
  farmacia,
  pedirJson,
  tramo,
  type Obj,
  str,
  ddmmaaaa,
} from '../comun';
import { noVacia } from '../errores';

const DATASET = 'ubicacion-y-disponibilidad-de-las-farmacias-de-guardia-en-la-provincia-de-castel';
const CSV_URL = `https://dipcas.opendatasoft.com/api/explore/v2.1/catalog/datasets/${DATASET}/exports/csv`;
const FUENTE = 'Diputación de Castellón, datos abiertos';
const COLEGIO_URL = 'https://www.cofcastellon.org/Farmacias';
const COLEGIO = 'Colegio Oficial de Farmacéuticos de Castellón';

function filas(contenido: Uint8Array, dia: string) {
  return csv(new TextDecoder().decode(contenido)).map((r) => {
    const horario = (r.horario ?? '').trim();
    const sinFecha = /^\d\d\//.test(horario) ? horario.slice(10).trim() : horario;
    const coord = r.coordenadas ?? '';
    const coma = coord.indexOf(',');
    return farmacia({
      nombre: r.farmacia,
      direccion: r.direccion,
      municipio: r.poblacion,
      codigo_postal: r.codpostal,
      telefono: r.telefono,
      lat: coma < 0 ? coord : coord.slice(0, coma),
      lon: coma < 0 ? '' : coord.slice(coma + 1).trim(),
      horario: sinFecha,
      ...tramo(dia, ...dosHoras(sinFecha)),
    });
  });
}

function delColegio(datos: unknown, dia: string) {
  return (((datos as Obj | null)?.data as Obj[] | null) ?? []).flatMap((d) => {
    const horario = str(d.horario) ?? '';
    if (horario.slice(0, 10) !== ddmmaaaa(dia)) return [];
    // La fuente trae latitud y longitud intercambiadas.
    return [
      farmacia({
        nombre: str(d.farmacia),
        direccion: str(d.direccion),
        municipio: str(d.poblacion),
        codigo_postal: str(d.codpostal),
        telefono: str(d.telefono),
        lat: d.longitud,
        lon: d.latitud,
        horario: horario.slice(10),
        ...tramo(dia, ...dosHoras(horario.slice(10))),
        id_fuente: d.id,
      }),
    ];
  });
}

export const castellon: Adaptador = {
  provincias: ['12'],
  async consultar(ctx, prov, dia, municipio) {
    const hoy = dia === ctx.hoy;
    const farmacias = hoy
      ? filas(await bytes(ctx, CSV_URL, FUENTE), dia)
      : delColegio(
          await pedirJson(
            ctx,
            COLEGIO_URL,
            COLEGIO,
            {
              method: 'POST',
              form: { fecha: ddmmaaaa(dia), pob: '', p_clave: '', gua: '1', search_more: 'false' },
            },
            'latin1',
          ),
          dia,
        );
    const fuente = hoy
      ? { nombre: FUENTE, url: CSV_URL, licencia: 'CC BY' }
      : { nombre: COLEGIO, url: prov.guardias_url };
    const [suyas, avisos] = delMunicipio(noVacia(farmacias, fuente.nombre), municipio, prov.codigo);
    return {
      farmacias: suyas,
      fuente,
      avisos: [
        ...avisos,
        'Los horarios de esta fuente son texto libre; inicio y fin son una interpretación.',
      ],
    };
  },
};
