// Tipos del contrato de deportes: port de internal/model y de las consultas de
// internal/app/sports_{facilities,calendar}.go de alicante-cli (commit d94f25c). Los campos de
// estado local de la CLI (source, source_url, retrieved_at) viajan en meta y atribucion, como
// en el resto del paquete; cada instalación conserva su url de ficha.
import type { Atribucion, Meta } from './cita-tipos';

export type HorasInstalacion = {
  instalacion: string;
  espacio: string | null;
  dias: string | null;
  franjas: string[];
  estado: string | null;
  literal: string;
  entrada_en_vigor: string | null;
};

export type Instalacion = {
  id: string;
  url: string;
  nombre: string;
  tipo: string | null;
  ruta_tipo: string | null;
  tipo_via: string | null;
  calle: string | null;
  numero: string | null;
  codigo_postal: string | null;
  direccion: string | null;
  url_guia: string | null;
  latitud: number | null;
  longitud: number | null;
  horario: string[];
  url_horario: string | null;
  horas: HorasInstalacion[];
  reservable_en_linea: boolean | null;
  texto_reserva: string | null;
  abierto_ahora: null;
};

export type RespuestaInstalaciones = {
  schema_version: 1;
  consulta: {
    kind: string | null;
    open_now: boolean;
    grep: string | null;
    limit: number;
  };
  meta: Meta;
  instalaciones: Instalacion[];
  atribucion: Atribucion;
};

export type OpcionesInstalaciones = {
  kind?: string;
  open_now: boolean;
  grep?: string;
  limit: number;
  refresh: boolean;
  offline: boolean;
};

export type EntradaCalendario = {
  id: string;
  tipo: string;
  titulo: string;
  para: string[];
  temporada: string | null;
  desde: string | null;
  hasta: string | null;
  texto: string;
  url: string;
};

export type RespuestaCalendario = {
  schema_version: 1;
  consulta: {
    season: string | null;
    for: string | null;
  };
  meta: Meta;
  entradas: EntradaCalendario[];
  atribucion: Atribucion;
};

export type OpcionesCalendario = {
  season?: string;
  for?: string;
  refresh: boolean;
  offline: boolean;
};

export type ClienteDeportes = {
  instalaciones: (opciones: OpcionesInstalaciones) => Promise<RespuestaInstalaciones>;
  calendario: (opciones: OpcionesCalendario) => Promise<RespuestaCalendario>;
};
