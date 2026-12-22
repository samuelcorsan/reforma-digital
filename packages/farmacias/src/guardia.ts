// Farmacias de guardia (guardias/__init__.py de farmacias-cli): elige el adaptador de cada provincia y, si no hay, da la
// web oficial. Si no hay adaptador, o la consulta queda fuera de lo que su fuente publica, la respuesta lo dice con
// `cobertura: "enlace_oficial"` y `farmacias: null`, para que un asistente nunca confunda «no lo sé» con «no hay
// ninguna de guardia».

import { addDays } from '@reforma-digital/renfe/time';
import { type Adaptador, type Contexto, type Farmacia, HORAS_SUPUESTAS, instante } from './comun';
import { FarmaciasError, FormatoDesconocido, SinCobertura, usage } from './errores';
import { alava } from './guardias/alava';
import { alicante } from './guardias/alicante';
import { cantabria } from './guardias/cantabria';
import { cgcof } from './guardias/cgcof';
import { castellon } from './guardias/castellon';
import { cofcam } from './guardias/cofcam';
import { madrid } from './guardias/madrid';
import { murcia } from './guardias/murcia';
import { pontevedra } from './guardias/pontevedra';
import { vcomm } from './guardias/vcomm';
import {
  buscarMunicipio,
  type Municipio,
  PROVINCIAS,
  provincia as buscarProvincia,
  provinciaDeMunicipio,
} from './territorio';

const ADAPTADORES = {
  cgcof,
  cofcam,
  vcomm,
  madrid,
  castellon,
  alava,
  alicante,
  cantabria,
  murcia,
  pontevedra,
};
const POR_PROVINCIA = new Map<string, [string, Adaptador]>(
  Object.entries(ADAPTADORES).flatMap(([nombre, a]) =>
    a.provincias.map((p) => [p, [nombre, a]] as const),
  ),
);

// Provincias sin adaptador en farmacias-cli en las que se sabe por qué.
const MOTIVOS: Record<string, string> = {
  '08': 'La web de guardias de Barcelona rechaza las consultas automáticas.',
  '18': 'Granada publica un PDF por localidad, con excepciones en texto libre, que no se puede leer con seguridad.',
  '24': 'El servicio de guardias de León no respondía cuando se estudió (15/12/2026) y todavía no se puede leer.',
  '27': 'El buscador de Lugo exige un captcha, y esta herramienta no los resuelve.',
  '34': 'Palencia publica un PDF por zona que no se puede leer con seguridad.',
};

// Canarias va una hora por detrás de la península todo el año (las dos cambian de hora el mismo día).
const CANARIAS = new Set(['35', '38']);

function horaLocal(ctx: Contexto, provincia: string): Contexto {
  if (!CANARIAS.has(provincia)) return ctx;
  const ahora = new Date(Date.parse(`${ctx.ahora}Z`) - 3_600_000).toISOString().slice(0, 19);
  return { ...ctx, hoy: ahora.slice(0, 10), ahora };
}

// Antes de esta hora siguen abiertas guardias que empezaron ayer (los turnos cambian entre las 9:00 y las 10:00).
const HORA_CAMBIO_TURNO = '10:00';

const AVISO_GENERAL =
  'Los turnos pueden cambiar a última hora: si es importante, llama antes a la farmacia o consulta guardias_url. En una urgencia sanitaria, llama al 112.';

/** True/False si se sabe por el horario; null si la fuente no da horas (p. ej. guardias localizadas). */
function abierta(f: Farmacia, ahora: string) {
  const { inicio, fin } = f.horario;
  if (!inicio || !fin) return null;
  return instante(inicio) <= ahora && ahora < instante(fin);
}

/**
 * De madrugada, las guardias de 24 h o de noche que empezaron ayer siguen abiertas: se añaden. Si no se pueden leer,
 * se dice en un aviso: puede faltar justo la que sigue abierta ahora.
 */
async function deAyerAunAbiertas(
  ctx: Contexto,
  adaptador: Adaptador,
  prov: { codigo: string; guardias_url: string },
  dia: string,
  municipio: string | null,
  ahora: string,
): Promise<[Farmacia[], string | null]> {
  const ayer = addDays(dia, -1);
  let farmacias;
  try {
    ({ farmacias } = await adaptador.consultar(ctx, prov, ayer, municipio));
  } catch (error) {
    if (error instanceof SinCobertura || error instanceof FarmaciasError)
      return [
        [],
        `No he podido leer las guardias que empezaron ayer y pueden seguir abiertas ahora (${error.message}). Puede faltar la de esta noche: consulta guardias_url o llama antes.`,
      ];
    throw error;
  }
  const out = [];
  for (const f of farmacias) {
    const h = f.horario;
    if (h.fin) {
      if (instante(h.fin) > ahora) out.push(f);
    } else if (!(h.texto ?? '').toLowerCase().startsWith('diurn')) {
      // Sin hora de fin no se puede descartar: mejor enseñarla diciendo de qué día es.
      h.texto = `${h.texto || 'Sin horario'} (guardia que empezó el ${ayer})`;
      out.push(f);
    }
  }
  return [out, null];
}

export async function guardia(
  args: { provincia?: string; municipio?: string; fecha?: string },
  ctxMadrid: Contexto,
) {
  const municipio = (args.municipio ?? '').trim() || null;
  let p;
  let municipioIne: Municipio | null = null;
  if (args.provincia) {
    p = buscarProvincia(args.provincia);
    const codigo = p.codigo;
    municipioIne = municipio
      ? (buscarMunicipio(municipio).find((m) => m.provincia === codigo) ?? null)
      : null;
  } else if (municipio) [p, municipioIne] = provinciaDeMunicipio(municipio);
  else throw usage('Indica el municipio, la provincia o los dos.');
  const ctx = horaLocal(ctxMadrid, p.codigo);
  const dia = args.fecha || ctx.hoy;
  // addDays pasa el 31 de febrero a marzo: la fecha tiene que volver igual.
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia) || Number.isNaN(Date.parse(dia)) || addDays(dia, 0) !== dia)
    throw usage('La fecha va en formato YYYY-MM-DD.');
  const base = {
    provincia: { codigo: p.codigo, nombre: p.nombre, comunidad: p.comunidad },
    municipio,
    municipio_ine: municipioIne
      ? { codigo: municipioIne.codigo, nombre: municipioIne.nombre }
      : null,
    fecha: dia,
    guardias_url: p.guardias_url,
  };
  const encontrado = POR_PROVINCIA.get(p.codigo);
  let motivo = MOTIVOS[p.codigo] ?? 'Todavía no leo los turnos de esta provincia.';
  if (encontrado) {
    const [nombre, adaptador] = encontrado;
    let r;
    try {
      r = await adaptador.consultar(ctx, p, dia, municipio);
    } catch (error) {
      if (error instanceof SinCobertura) motivo = error.message;
      // La web respondió algo que no sabemos leer: no es lo mismo que «no hay ninguna de guardia».
      else if (error instanceof FormatoDesconocido)
        motivo = `No he podido leer la web de turnos. ${error.message}`;
      else throw error;
    }
    if (r) {
      let farmacias = r.farmacias;
      const avisos = [...r.avisos];
      if (
        dia === ctx.hoy &&
        ctx.ahora.slice(11, 16) < HORA_CAMBIO_TURNO &&
        !adaptador.incluyeNocheAnterior
      ) {
        const [deAyer, avisoAyer] = await deAyerAunAbiertas(
          ctx,
          adaptador,
          p,
          dia,
          municipio,
          ctx.ahora,
        );
        farmacias = [...deAyer, ...farmacias];
        if (avisoAyer) avisos.push(avisoAyer);
      }
      if (dia === ctx.ahora.slice(0, 10))
        for (const f of farmacias) f.abierta_ahora = abierta(f, ctx.ahora);
      if (
        !avisos.includes(HORAS_SUPUESTAS) &&
        farmacias.some((f) => f.tipo === 'presencial' && !f.horario.inicio)
      )
        avisos.push(HORAS_SUPUESTAS);
      if (!farmacias.length)
        avisos.unshift(
          'La fuente oficial no lista ninguna farmacia de guardia para esta consulta. Comprueba el municipio y la fecha, o consulta guardias_url.',
        );
      return {
        ...base,
        cobertura: 'turnos',
        adaptador: nombre,
        municipio_fuente: r.municipio_fuente ?? null,
        total: farmacias.length,
        farmacias,
        fuente: r.fuente,
        avisos,
        aviso: AVISO_GENERAL,
      };
    }
  }
  return {
    ...base,
    cobertura: 'enlace_oficial',
    adaptador: null,
    farmacias: null,
    aviso: `${motivo} Consulta la web oficial de guardias_url. farmacias es null porque no se ha consultado, no porque no haya ninguna de guardia. En una urgencia sanitaria, llama al 112.`,
  };
}

export function provincias() {
  const lista = PROVINCIAS.map((p) => ({ ...p, lee_turnos: POR_PROVINCIA.has(p.codigo) }));
  return {
    total: lista.length,
    con_turnos: lista.filter((p) => p.lee_turnos).length,
    provincias: lista,
  };
}
