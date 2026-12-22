// Colegio de Farmacéuticos de Alicante (alicante.py): API JSON por zona de guardia.

import {
  type Adaptador,
  cacheado,
  elegir,
  farmacia,
  leerJson,
  pedirJson,
  tramo,
  type Obj,
  str,
} from '../comun';
import { noVacia } from '../errores';

const API = 'https://cofalicante.com/wp-json/wp-cofa/v2';
const FUENTE = 'Colegio Oficial de Farmacéuticos de la provincia de Alicante';

function parsear(datos: unknown, dia: string) {
  const lista = (((datos as Obj | null)?.data as Obj | null)?.pharmacies as Obj[] | null) ?? [];
  // `open: "yesterday"` es la guardia de anoche, que acaba la mañana del día pedido.
  return lista
    .filter((d) => d.open !== 'yesterday')
    .map((d) =>
      farmacia({
        nombre: str(d.name),
        direccion: str(d.address),
        municipio: str(d.location),
        codigo_postal: str(d.pc),
        telefono: str(d.phone),
        horario: `De ${str(d.from)} a ${str(d.until)}`,
        ...tramo(dia, str(d.from), str(d.until)),
        id_fuente: d.code,
      }),
    );
}

export const alicante: Adaptador = {
  provincias: ['03'],
  async consultar(ctx, prov, dia, municipio) {
    const zonas = (await cacheado(ctx, `${API}/locations`, FUENTE, 7 * 86400, (b) =>
      leerJson(b, FUENTE),
    )) as Obj[];
    const [zona, nombre] = elegir(
      zonas.map((z) => [String(z.value), String(z.name)]),
      municipio,
      prov.codigo,
    );
    const datos = await pedirJson(ctx, `${API}/pharmacies`, FUENTE, {
      params: { d: dia, l: zona },
    });
    return {
      farmacias: noVacia(parsear(datos, dia), FUENTE),
      municipio_fuente: nombre,
      fuente: { nombre: FUENTE, url: prov.guardias_url },
      avisos: [
        'Las guardias son por zona: puede salir una farmacia de un pueblo vecino.',
        'Esta fuente no da el teléfono.',
      ],
    };
  },
};
