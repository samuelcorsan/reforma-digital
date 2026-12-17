// Colegio de Farmacéuticos de Pontevedra (pontevedra.py): JSON de toda la provincia.

import {
  type Adaptador,
  delMunicipio,
  farmacia,
  hhmm,
  pedirJson,
  tramo,
  type Obj,
  str,
  ddmmaaaa,
} from '../comun';
import { noVacia } from '../errores';

const URL_PONTEVEDRA = 'https://farmacias.cofpo.org/farmaciasguardia.php';
const FUENTE = 'Colegio Oficial de Farmacéuticos de Pontevedra';

function parsear(datos: unknown, dia: string) {
  // Trae también el turno nocturno del día anterior.
  return ((datos as Obj[] | null) ?? [])
    .filter((d) => d.fecha === dia)
    .map((d) => {
      let horas = hhmm(str(d.observaciones) ?? '');
      let obs = str(d.observaciones);
      // En los turnos de noche, a veces repite el horario de día.
      if (d.tipo === 'Nocturno' && horas.length && horas[0]! < '20:00') [horas, obs] = [[], null];
      return farmacia({
        nombre: str(d.nombre),
        direccion: str(d.direccion),
        municipio: str(d.municipio),
        telefono: str(d.telefono),
        lat: d.latitud,
        lon: d.longitud,
        horario: [str(d.tipo), obs].filter(Boolean).join(' '),
        ...tramo(dia, horas[0], horas[1]),
        id_fuente: d.id,
      });
    });
}

export const pontevedra: Adaptador = {
  provincias: ['36'],
  async consultar(ctx, prov, dia, municipio) {
    const datos = await pedirJson(ctx, URL_PONTEVEDRA, FUENTE, {
      method: 'POST',
      form: { search_idmunicipio: '', search_fecha: ddmmaaaa(dia) },
    });
    const [suyas, avisos] = delMunicipio(
      noVacia(parsear(datos, dia), FUENTE),
      municipio,
      prov.codigo,
    );
    return {
      farmacias: suyas,
      fuente: { nombre: FUENTE, url: prov.guardias_url },
      avisos: [...avisos, 'La fuente no da las horas del turno nocturno.'],
    };
  },
};
