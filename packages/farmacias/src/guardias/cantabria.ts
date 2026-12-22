// Colegio de Farmacéuticos de Cantabria (cantabria.py): JSON con el calendario por zonas.

import {
  type Adaptador,
  cacheado,
  delMunicipio,
  dosHoras,
  type Farmacia,
  farmacia,
  leerJson,
  sinRepetidas,
  tramo,
  type Obj,
  str,
} from '../comun';
import { FormatoDesconocido, SinCobertura } from '../errores';

const URL_CANTABRIA = 'https://cofcantabria.org/cofguardiasclient/';
const FUENTE = 'Colegio Oficial de Farmacéuticos de Cantabria';

function parsear(datos: Obj, telefonos: unknown, dia: string): Farmacia[] {
  const tels = new Map(
    ((telefonos as Obj[] | null) ?? []).map((t) => [
      JSON.stringify([t.name, t.address]),
      str(t.phone),
    ]),
  );
  const vistas = new Map<string, Farmacia>();
  for (const z of (datos.zones as Obj[] | null) ?? [])
    for (const d of (((z.schedule as Obj | null) ?? {})[dia] as Obj[] | null) ?? []) {
      // La localidad va delante de la dirección: "(SANTANDER) CL. ALTA, 80".
      const [, localidad, dire] = /^(?:\(([^)]*)\))?\s*(.*)$/s.exec(str(d.address) ?? '')!;
      const t = tramo(dia, ...dosHoras(str(d.hours) ?? ''));
      const f = farmacia({
        nombre: str(d.name),
        direccion: dire,
        municipio: localidad,
        zona: str(z.name),
        telefono: str(d.phone) || tels.get(JSON.stringify([d.name, d.address])),
        horario: str(d.hours),
        ...t,
        id_fuente: d.n,
      });
      // La misma farmacia puede cubrir varias zonas.
      const clave = JSON.stringify([f.id_fuente, t.inicio, str(d.hours)]);
      const previa = vistas.get(clave);
      if (previa) previa.zona = [previa.zona, f.zona].filter(Boolean).join(', ') || null;
      else vistas.set(clave, f);
    }
  return sinRepetidas([...vistas.values()]);
}

export const cantabria: Adaptador = {
  provincias: ['39'],
  async consultar(ctx, prov, dia, municipio) {
    const [datos, telefonos] = await Promise.all(
      ['guardias', 'telefonos'].map(async (n) =>
        cacheado(ctx, `${URL_CANTABRIA}data/${n}.json`, FUENTE, 6 * 3600, (b) =>
          leerJson(b, FUENTE),
        ),
      ),
    );
    if (
      !datos ||
      typeof datos !== 'object' ||
      Array.isArray(datos) ||
      !Array.isArray(datos.zones) ||
      !datos.zones.length
    )
      throw new FormatoDesconocido(FUENTE, 'la lista "zones"');
    const farmacias = parsear(datos, telefonos, dia);
    if (!farmacias.length)
      throw new SinCobertura(`El calendario de Cantabria no trae guardias para el ${dia}.`);
    const suyas = delMunicipio(farmacias, municipio, prov.codigo);
    return { farmacias: suyas, fuente: { nombre: FUENTE, url: URL_CANTABRIA }, avisos: [] };
  },
};
