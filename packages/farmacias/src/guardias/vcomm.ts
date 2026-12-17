// Motor «vcomm» de WordPress en sus dos versiones (vcomm.py). Da toda la provincia en una petición.
// - Nueva (admin-ajax.php con un nonce público de la página): Almería, Las Palmas y Sevilla.
// - Antigua (API REST /wp-json/vcomm con un uuid de cliente que está en la página): Cádiz y Ourense.

import {
  type Adaptador,
  bytes,
  delMunicipio,
  type Farmacia,
  farmacia,
  pedirJson,
  sinRepetidas,
  tramo,
  type Obj,
  str,
} from '../comun';
import { noVacia, upstream } from '../errores';

const NUEVA: Record<string, [string, string]> = {
  '04': [
    'Colegio Oficial de Farmacéuticos de Almería',
    'https://www.cofalmeria.com/buscador-de-farmacias/?activo_guardias=on',
  ],
  '35': [
    'Colegio Oficial de Farmacéuticos de Las Palmas',
    'https://www.coflaspalmas.es/es/buscador-de-farmacias/',
  ],
  '41': [
    'Real e Ilustre Colegio Oficial de Farmacéuticos de Sevilla',
    'https://www.farmaceuticosdesevilla.es/buscador-de-farmacias/',
  ],
};
const ANTIGUA: Record<string, [string, string, string]> = {
  '11': [
    'Colegio Oficial de Farmacéuticos de Cádiz',
    'https://www.cofcadiz.es/farmacias-de-guardia/',
    'soe DESC,hora_entrada ASC',
  ],
  '32': [
    'Colegio Oficial de Farmacéuticos de Ourense',
    'https://www.cofourense.es/buscador-de-farmacias-de-guardia/',
    'salida_dia_siguiente DESC,soe ASC',
  ],
};

/** Las farmacias vienen agrupadas por estado a varios niveles: recorre el JSON y saca las que traen guardias. */
function* fichas(o: unknown): Generator<Obj> {
  if (Array.isArray(o)) for (const v of o) yield* fichas(v);
  else if (o && typeof o === 'object')
    if ('guardias' in o) yield o;
    else for (const v of Object.values(o)) yield* fichas(v);
}

const minutos = (s: unknown) =>
  typeof s === 'string' && s ? s.slice(0, 16).replace(' ', 'T') : null;

function parsearNueva(datos: unknown, dia: string): Farmacia[] {
  const out = [];
  for (const d of fichas(datos))
    for (const g of (d.guardias as Obj[] | null) ?? []) {
      const ini = minutos(g.guardia_horario_fecha_inicio);
      const fin = minutos(g.guardia_horario_fecha_fin);
      // Cada ficha puede traer también el turno de anoche o el de mañana.
      if (!ini || ini.slice(0, 10) !== dia) continue;
      const [lat, lon] = (d.coordenadas as unknown[] | null) ?? [null, null];
      out.push(
        farmacia({
          nombre: str(d.nombre),
          direccion: str(d.direccion),
          municipio: str(d.municipio),
          codigo_postal: str(d.codigo_postal),
          telefono: str(d.guardias_telefono) || str(d.telefono),
          lat,
          lon,
          horario: fin ? `De ${ini.slice(11)} a ${fin.slice(11)}` : null,
          inicio: ini,
          fin,
          tipo: str(g.tipo_guardia) || 'presencial',
          id_fuente: d.uuid,
        }),
      );
    }
  return sinRepetidas(out);
}

function parsearAntigua(datos: unknown, dia: string): Farmacia[] {
  const out = [];
  for (const d of ((datos as Obj | null)?.informacion as Obj[] | null) ?? []) {
    const c = ((d.contactos_profesionales as Obj[] | null) ?? [{}])[0] ?? {};
    const coord = (str(c.coordenadas) ?? '').replace(/^\[+|\]+$/g, '');
    const coma = coord.indexOf(',');
    const [lat, lon] = coma < 0 ? [coord, ''] : [coord.slice(0, coma), coord.slice(coma + 1)];
    // Como `or [{}]` en Python: una lista vacía también deja la farmacia, sin horas.
    const horarios = Array.isArray(d.horarios) && d.horarios.length ? (d.horarios as Obj[]) : [{}];
    for (const h of horarios) {
      const t = tramo(
        dia,
        (str(h.hora_apertura) ?? '').slice(0, 5),
        (str(h.hora_cierre) ?? '').slice(0, 5),
      );
      out.push(
        farmacia({
          nombre: str(d.nombre),
          direccion: str(c.direccion),
          municipio: str(c.municipio),
          zona: str(d.zona_guardia),
          codigo_postal: str(c.codigo_postal),
          telefono: str(c.telefono),
          lat,
          lon,
          horario: str(h.tipo),
          ...t,
          id_fuente: d.soe,
        }),
      );
    }
  }
  return sinRepetidas(out);
}

function buscar(patron: RegExp, pagina: Uint8Array, fuente: string) {
  const m = patron.exec(new TextDecoder().decode(pagina).replaceAll('\\/', '/'));
  if (!m) {
    throw upstream(`La página de ${fuente} ha cambiado: no encuentro los datos para consultarla.`, {
      hint: 'Mientras tanto, usa guardias_url.',
    });
  }
  return m[1]!;
}

export const vcomm: Adaptador = {
  provincias: [...Object.keys(NUEVA), ...Object.keys(ANTIGUA)],
  async consultar(ctx, prov, dia, municipio) {
    let fuente: string, url: string, farmacias: Farmacia[];
    const nueva = NUEVA[prov.codigo];
    if (nueva) {
      [fuente, url] = nueva;
      const pagina = await bytes(ctx, url, fuente);
      const nonce = buscar(/vbf_vars\s*=\s*\{\s*"nonce"\s*:\s*"([^"]+)"/, pagina, fuente);
      const datos = await pedirJson(ctx, `${new URL(url).origin}/wp-admin/admin-ajax.php`, fuente, {
        method: 'POST',
        form: {
          action: 'bearer_authentication_with_params',
          nonce,
          vbf_req_endpoint: '/farmacias-abiertas',
          vbf_req_municipio: '',
          vbf_req_es_listado_geo: 'false',
          vbf_req_latitud: 'null',
          vbf_req_longitud: 'null',
          vbf_req_solo_guardias: 'true',
          vbf_req_aplica_filtro_fecha: 'true',
          vbf_req_fecha: dia,
          vbf_req_lang: 'es-ES',
        },
      });
      farmacias = parsearNueva(datos, dia);
    } else {
      const [f, u, orden] = ANTIGUA[prov.codigo]!;
      [fuente, url] = [f, u];
      const pagina = await bytes(ctx, url, fuente);
      const uuid = buscar(/wp-json\/vcomm\/v1\/farmacias\/[^"']*uuid=([^&"']+)/, pagina, fuente);
      const datos = await pedirJson(
        ctx,
        `${new URL(url).origin}/wp-json/vcomm/v1/farmacias/guardia`,
        fuente,
        {
          params: {
            estilo: 'completo',
            servicios: '',
            tipo: '',
            orden,
            uuid,
            fecha: dia,
            limit: '999',
          },
        },
      );
      farmacias = parsearAntigua(datos, dia);
    }
    const [suyas, avisos] = delMunicipio(noVacia(farmacias, fuente), municipio, prov.codigo);
    return { farmacias: suyas, fuente: { nombre: fuente, url }, avisos };
  },
};
