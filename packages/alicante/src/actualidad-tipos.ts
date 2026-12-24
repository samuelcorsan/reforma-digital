// Tipos del contrato de actualidad: port de internal/model/news.go y de las consultas de
// internal/app/news.go de alicante-cli (commit d94f25c). Los campos de estado local de la CLI
// (source, retrieved_at de cada entidad) viajan en meta y atribucion, como en el resto del
// paquete.
import type { Atribucion, Meta } from './cita-tipos';

export type Noticia = {
  id: string;
  titulo: string;
  entradilla: string | null;
  publicada_en: string | null;
  url: string;
};

export type Evento = {
  id: string;
  titulo: string;
  categoria: string | null;
  empieza_en: string | null;
  termina_en: string | null;
  hora_inicio: string | null;
  hora_fin: string | null;
  descripcion: string | null;
  url: string;
};

export type RespuestaNoticias = {
  schema_version: 1;
  consulta: {
    since: string | null;
    until: string | null;
    grep: string | null;
    limit: number;
  };
  meta: Meta;
  noticias: Noticia[];
  atribucion: Atribucion;
};

export type RespuestaEventos = {
  schema_version: 1;
  consulta: {
    since: string | null;
    until: string | null;
    grep: string | null;
    limit: number;
  };
  meta: Meta;
  eventos: Evento[];
  atribucion: Atribucion;
};

export type OpcionesNews = {
  since?: string;
  until?: string;
  grep?: string;
  limit: number;
  refresh: boolean;
  offline: boolean;
};

export type OpcionesEvents = {
  since?: string;
  until?: string;
  grep?: string;
  limit: number;
  refresh: boolean;
  offline: boolean;
};

export type ClienteActualidad = {
  news: (opciones: OpcionesNews) => Promise<RespuestaNoticias>;
  events: (opciones: OpcionesEvents) => Promise<RespuestaEventos>;
};
