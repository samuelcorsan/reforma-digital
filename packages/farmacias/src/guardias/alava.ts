// Colegio de Farmacéuticos de Álava (alava.py): todo el año en un JSON dentro de la página.

import {
  type Adaptador,
  cacheado,
  delMunicipio,
  dosHoras,
  farmacia,
  tramo,
  type Obj,
  str,
  ddmmaaaa,
} from '../comun';
import { SinCobertura, upstream } from '../errores';

const URL_ALAVA = 'https://cofalava.org/farmacias-de-guardia/';
const FUENTE = 'Colegio Oficial de Farmacéuticos de Álava';

/** El array `"places":[…]` incrustado en la página, sin leer nada más allá de su cierre. */
function turnos(html: Uint8Array): Obj[] {
  const texto = new TextDecoder().decode(html);
  const i = texto.indexOf('"places":[');
  if (i < 0)
    throw upstream(`La página de ${FUENTE} ha cambiado: no encuentro el calendario.`, {
      hint: 'Mientras tanto, usa guardias_url.',
    });
  const inicio = i + '"places":'.length;
  let nivel = 0;
  let cadena = false;
  for (let j = inicio; j < texto.length; j++) {
    const c = texto[j];
    if (cadena) {
      if (c === '\\') j++;
      else if (c === '"') cadena = false;
    } else if (c === '"') cadena = true;
    else if (c === '[' || c === '{') nivel++;
    else if ((c === ']' || c === '}') && --nivel === 0) {
      try {
        return JSON.parse(texto.slice(inicio, j + 1));
      } catch {
        break;
      }
    }
  }
  throw upstream(`No se pudo leer el calendario de ${FUENTE}.`, { hint: 'Usa guardias_url.' });
}

function parsear(lista: Obj[], dia: string) {
  return lista.flatMap((t) => {
    const loc = (t.location as Obj | null) ?? {};
    const x = (loc.extra_fields as Obj | null) ?? {};
    if (x.fecha !== ddmmaaaa(dia)) return [];
    const horarios = str(x.horarios);
    return [
      farmacia({
        nombre: str(t.title),
        direccion: str(x['direccion-corta']) || str(t.address),
        municipio: str(x.poblacion) || str(loc.city),
        zona: str(x.zona),
        telefono: str(x.telefono),
        lat: loc.lat,
        lon: loc.lng,
        horario: horarios,
        ...tramo(dia, ...dosHoras(horarios ?? '')),
      }),
    ];
  });
}

export const alava: Adaptador = {
  provincias: ['01'],
  async consultar(ctx, prov, dia, municipio) {
    // Son más de 6 MB con el año entero: se baja una vez cada 6 horas como mucho.
    const farmacias = parsear(turnos(await cacheado(ctx, URL_ALAVA, FUENTE, 6 * 3600)), dia);
    if (!farmacias.length)
      throw new SinCobertura(`El calendario de Álava no trae guardias para el ${dia}.`);
    const [suyas, avisos] = delMunicipio(farmacias, municipio, prov.codigo);
    return { farmacias: suyas, fuente: { nombre: FUENTE, url: URL_ALAVA }, avisos };
  },
};
