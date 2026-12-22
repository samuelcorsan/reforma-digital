// Tipos del bus urbano de Alicante: port de internal/model/city.go y de las consultas de
// internal/app/bus.go de alicante-cli (commit d94f25c). Los campos de estado local de la CLI
// (source, source_url, retrieved_at) viajan en meta y atribucion, como en el resto del paquete.
import type { Atribucion, Meta } from './cita-tipos';

export type RutaBus = {
  id: string;
  nombre_corto: string;
  nombre_largo: string;
  color: string | null;
  color_texto: string | null;
};

export type ParadaBus = {
  id: string;
  nombre: string;
  latitud: number;
  longitud: number;
  zona: string | null;
  rutas: RutaBus[];
};

export type LlegadaBus = {
  id: string;
  parada_id: string;
  parada_nombre: string;
  viaje_id: string;
  linea: string;
  destino: string;
  hora_llegada: string;
  hora_salida: string;
};

export type RespuestaParadasBus = {
  schema_version: 1;
  consulta: { grep: string | null; limit: number };
  meta: Meta;
  paradas: ParadaBus[];
  atribucion: Atribucion;
};

export type RespuestaLlegadasBus = {
  schema_version: 1;
  consulta: { stop: string; at: string | null; limit: number };
  meta: Meta;
  llegadas: LlegadaBus[];
  atribucion: Atribucion;
};

export type RespuestaRutaBus = {
  schema_version: 1;
  consulta: { route: string; limit: number };
  meta: Meta;
  paradas: ParadaBus[];
  atribucion: Atribucion;
};

export type OpcionesParadasBus = {
  grep?: string;
  limit: number;
  refresh: boolean;
  offline: boolean;
};

export type OpcionesLlegadasBus = {
  stop: string;
  at?: string;
  limit: number;
};

export type OpcionesRutaBus = {
  route: string;
  limit: number;
};

export type ClienteBus = {
  paradas: (opciones: OpcionesParadasBus) => Promise<RespuestaParadasBus>;
  llegadas: (opciones: OpcionesLlegadasBus) => Promise<RespuestaLlegadasBus>;
  ruta: (opciones: OpcionesRutaBus) => Promise<RespuestaRutaBus>;
};
