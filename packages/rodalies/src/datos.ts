// De dónde salen los datos del servidor: el horario estático de Renfe, en memoria y renovado cada día, y el
// tiempo real, que se pide a demanda y se guarda unos segundos. La lógica de las herramientas es de
// @rodalies-radar/core (https://github.com/schecop/rodalies-radar), la misma que usa el bot de Telegram.

import {
  FeedUnavailableError,
  RODALIES,
  buildSnapshot,
  fetchFeed,
  fetchStaticGtfs,
  loadTimetableFromZip,
  madridClock,
  shiftDate,
  type Snapshot,
  type Timetable,
  type ToolContext,
} from '@rodalies-radar/core';

/** Un directo más viejo que esto no se enseña como actual (el mismo umbral que el bot). */
const DIRECTO_CADUCA_MS = 3 * 60_000;
/** Renfe actualiza sus feeds cada ~30 s: pedirlos antes no aporta nada y la carga es suya. */
const DIRECTO_CACHE_MS = 30_000;
/** Si Renfe bloquea o limita (403, 429), no se le vuelve a pedir el directo hasta pasado este tiempo. */
const DIRECTO_BLOQUEO_MS = 10 * 60_000;
/** Tras un fallo del horario no se vuelve a bajar el zip (~30 MB) en cada llamada. */
const REINTENTO_HORARIO_MS = 5 * 60_000;
/** Renfe publica el horario hacia las 04:08; se renueva a partir de las 05:15 de Madrid, como el bot. */
const RENOVACION_SEG = 5 * 3600 + 15 * 60;

export interface Cargadores {
  horario: () => Promise<Timetable>;
  /** `paradas`: las del horario; Renfe etiqueta avisos con paradas de otros núcleos. */
  directo: (paradas: ReadonlySet<string>) => Promise<Snapshot>;
  ahora: () => Date;
}

export const cargadoresDeRenfe: Cargadores = {
  horario: async () => loadTimetableFromZip(await fetchStaticGtfs(), RODALIES),
  directo: async (paradas) => {
    // Una petición por feed, en paralelo; si falla una, el directo entero no está disponible.
    const [alerts, tripUpdates] = await Promise.all([
      fetchFeed('alerts'),
      fetchFeed('tripUpdates'),
    ]);
    // Sin su hora no se sabe si los trenes son de ahora (core tomaría la de los avisos en su lugar).
    if (!tripUpdates.header.timestamp)
      throw new FeedUnavailableError('tripUpdates', 'feed without timestamp');
    return buildSnapshot(alerts, tripUpdates, paradas, RODALIES);
  },
  ahora: () => new Date(),
};

/** El horario no se pudo cargar y no hay copia anterior: la herramienta lo dice, nunca responde con datos vacíos. */
export class HorarioNoDisponible extends Error {}

/**
 * El día del último 05:15 de Madrid: el horario caduca cuando cambia. Se lee del reloj de Madrid en vez de sumar
 * horas, que se desfasaría una hora los días de cambio de hora.
 */
function diaDeHorario(fecha: Date): string {
  const { date, seconds } = madridClock(fecha);
  return seconds >= RENOVACION_SEG ? date : shiftDate(date, -1);
}

export function crearFuentes(cargadores: Cargadores) {
  let horario: { timetable: Timetable; dia: string; cargadoA: Date } | null = null;
  let cargandoHorario: Promise<Timetable> | null = null;
  let falloHorario: { a: number; error: HorarioNoDisponible } | null = null;

  let directo: { a: number; snapshot: Snapshot | null } | null = null;
  let leyendoDirecto: Promise<Snapshot | null> | null = null;
  let caidoDesde: number | null = null;
  let bloqueadoHasta = 0;

  async function cargarHorario() {
    const timetable = await cargadores.horario();
    // Un zip válido sin trenes de Rodalies (otro formato, otro núcleo) no es un horario: nunca estaciones vacías.
    if (timetable.schedules.size === 0) throw new Error('timetable without Rodalies schedules');
    const ahora = cargadores.ahora();
    horario = { timetable, dia: diaDeHorario(ahora), cargadoA: ahora };
    falloHorario = null;
    return timetable;
  }

  const horarioAlDia = (ahora: Date) => horario !== null && horario.dia === diaDeHorario(ahora);

  async function obtenerHorario() {
    const ahora = cargadores.ahora();
    if (horario && horarioAlDia(ahora)) return horario.timetable;
    if (!falloHorario || ahora.getTime() - falloHorario.a >= REINTENTO_HORARIO_MS) {
      cargandoHorario ??= cargarHorario().finally(() => {
        cargandoHorario = null;
      });
      try {
        return await cargandoHorario;
      } catch (error) {
        console.error('rodalies: no se pudo cargar el horario de Renfe', error);
        // La espera cuenta desde el fallo: una descarga que tarda en caducar no acorta el reintento.
        falloHorario = {
          a: cargadores.ahora().getTime(),
          error: new HorarioNoDisponible(
            'Renfe timetable not available, try again in a few minutes',
            { cause: error },
          ),
        };
      }
    }
    // Un horario viejo sigue valiendo, avisando de que lo es (`avisoHorario`).
    if (horario) return horario.timetable;
    throw falloHorario.error;
  }

  async function leerDirecto(timetable: Timetable): Promise<Snapshot | null> {
    const a = cargadores.ahora().getTime();
    let snapshot: Snapshot | null = null;
    try {
      snapshot = await cargadores.directo(new Set(timetable.stations.keys()));
    } catch (error) {
      if (!(error instanceof FeedUnavailableError)) throw error;
      console.error('rodalies: tiempo real de Renfe no disponible', error.message);
      if (/^HTTP (403|429)$/.test(error.reason)) bloqueadoHasta = a + DIRECTO_BLOQUEO_MS;
    }
    directo = { a, snapshot };
    return snapshot;
  }

  /** Si el directo vale ahora. Se mira en cada llamada, también con la caché: un feed se hace viejo mientras está guardado. */
  function evaluarDirecto(snapshot: Snapshot | null, leidoA: number, ahora: number) {
    // Sin la hora del feed de avisos no se sabe si es actual: el bot lo trata igual, como no disponible.
    const avisosA = snapshot?.alertsTimestamp;
    if (!snapshot || typeof avisosA !== 'number') {
      caidoDesde ??= leidoA;
      return { snapshot: null, caidoDesde };
    }
    // Los feeds tienen su propio reloj: uno parado no es «sin incidencias».
    const viejo = [snapshot.feedTimestamp, avisosA].find(
      (s): s is number => s !== null && ahora - s * 1000 > DIRECTO_CADUCA_MS,
    );
    if (viejo !== undefined) {
      caidoDesde = viejo * 1000;
      return { snapshot: null, caidoDesde };
    }
    caidoDesde = null;
    return { snapshot, caidoDesde };
  }

  async function obtenerDirecto(timetable: Timetable) {
    const ahora = cargadores.ahora().getTime();
    if (!directo || (ahora - directo.a >= DIRECTO_CACHE_MS && ahora >= bloqueadoHasta)) {
      leyendoDirecto ??= leerDirecto(timetable).finally(() => {
        leyendoDirecto = null;
      });
      await leyendoDirecto;
    }
    return evaluarDirecto(directo!.snapshot, directo!.a, ahora);
  }

  return {
    /** El contexto de las herramientas, como el del bot pero sin viajes guardados. */
    async contexto(conDirecto: boolean): Promise<ToolContext> {
      const timetable = await obtenerHorario();
      const datos = conDirecto
        ? await obtenerDirecto(timetable)
        : { snapshot: null, caidoDesde: null };
      return {
        timetable,
        network: RODALIES,
        snapshot: datos.snapshot,
        feedDownSince: datos.caidoDesde,
        now: cargadores.ahora(),
        myTrips: [],
      };
    },
    /** Si se está sirviendo un horario de un día anterior porque falló su renovación: el resultado lo dice. */
    avisoHorario(): string | null {
      if (!horario || horarioAlDia(cargadores.ahora())) return null;
      const dia = madridClock(horario.cargadoA).date;
      return `Renfe timetable downloaded on ${dia.slice(0, 4)}-${dia.slice(4, 6)}-${dia.slice(6)}: today's update failed, so recent timetable changes may be missing`;
    },
  };
}
