// Tipos del contrato de los boletines oficiales: port de internal/model/publications.go y de
// internal/app/bulletin.go de alicante-cli (commit d94f25c). Los campos de estado local de la
// CLI (source, retrieved_at de cada anuncio) viajan en meta y atribucion; `fuente_url` es el
// endpoint del día consultado, porque un recorrido consulta un día por petición.
import type { Atribucion, Meta } from './cita-tipos';

export type Boletin = 'BOE' | 'DOGV' | 'BOP';

export type BoletinPedido = 'boe' | 'dogv' | 'bop';

export type AnuncioBoletin = {
  id: string;
  boletin: Boletin;
  numero: string | null;
  fecha: string;
  emisor: string | null;
  titulo: string;
  tipo: string | null;
  url: string;
  pdf_url: string | null;
  fuente_url: string;
};

export type RespuestaBoletines = {
  schema_version: 1;
  consulta: {
    bulletin: BoletinPedido;
    since: string | null;
    grep: string | null;
    limit: number;
  };
  meta: Meta;
  anuncios: AnuncioBoletin[];
  atribucion: Atribucion;
};

export type OpcionesBoletines = {
  bulletin?: BoletinPedido;
  since?: string;
  grep?: string;
  limit: number;
  refresh: boolean;
  offline: boolean;
};

export type ClienteBoletines = {
  bulletinList: (opciones: OpcionesBoletines) => Promise<RespuestaBoletines>;
};
