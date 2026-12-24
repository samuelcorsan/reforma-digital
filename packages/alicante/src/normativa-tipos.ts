// Tipos del contrato de normativa y normativa urbanística: port de
// internal/model/regulation.go y de las consultas de internal/app/regs.go y
// internal/app/urban.go de alicante-cli (commit d94f25c). Los campos de estado
// local de la CLI (source, retrieved_at de cada entidad) viajan en meta y
// atribucion, como en el resto del paquete; la url de cada norma urbanística
// viaja en `url` porque la ficha es única por fila.
import type { Atribucion, Meta } from './cita-tipos';

export type TipoNorma =
  | 'ordenanza_fiscal'
  | 'ordenanza'
  | 'reglamento'
  | 'estatutos'
  | 'instruccion'
  | 'criterio_urbanistico'
  | 'decreto'
  | 'otra';

export type FaseProyecto =
  'consulta_previa' | 'exposicion_publica' | 'aprobacion_inicial' | 'aprobacion_definitiva';

export type Norma = {
  id: string;
  url: string | null;
  titulo: string;
  tipo: TipoNorma;
  subtipo: string | null;
  area: string | null;
  aprobado_por: string | null;
  aprobado_en: string | null;
  boletin: null;
  en_vigor_desde: string | null;
  pdf_url: string | null;
  sha256: string | null;
  articulos: null;
  publicacion_sin_verificar: boolean;
};

export type Proyecto = {
  id: string;
  titulo: string;
  fase: FaseProyecto;
  plazo: string | null;
  url: string;
};

export type RespuestaNormas = {
  schema_version: 1;
  consulta: {
    area: string | null;
    kind: string | null;
    year: number | null;
    grep: string | null;
    limit: number;
  };
  meta: Meta;
  normas: Norma[];
  atribucion: Atribucion;
};

export type RespuestaUrbanismo = {
  schema_version: 1;
  consulta: { kind: string | null; grep: string | null; limit: number };
  meta: Meta;
  normas: Norma[];
  atribucion: Atribucion;
};

export type RespuestaProyectos = {
  schema_version: 1;
  consulta: { refresh: boolean; offline: boolean };
  meta: Meta;
  proyectos: Proyecto[];
  atribucion: Atribucion;
};

export type OpcionesRegsList = {
  area?: string;
  kind?: string;
  year: number;
  grep?: string;
  limit: number;
  refresh: boolean;
  offline: boolean;
};

export type OpcionesUrban = {
  kind?: string;
  grep?: string;
  limit: number;
  refresh: boolean;
};

export type OpcionesRegsDrafts = { refresh: boolean; offline: boolean };

export type ClienteNormativa = {
  regsList: (opciones: OpcionesRegsList) => Promise<RespuestaNormas>;
  regsDrafts: (opciones: OpcionesRegsDrafts) => Promise<RespuestaProyectos>;
  urbanRegsSearch: (opciones: OpcionesUrban) => Promise<RespuestaUrbanismo>;
};
