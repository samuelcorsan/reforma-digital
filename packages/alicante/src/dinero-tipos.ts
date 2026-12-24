// Tipos del contrato de la tanda de dinero: port de internal/model/money.go y de las
// consultas de internal/app/{budget,taxes,holidays}.go de alicante-cli (commit d94f25c).
// Los campos de estado local de la CLI (source, source_url, retrieved_at) viajan en meta y
// atribucion, como en el resto del paquete.
import type { Atribucion, Meta } from './cita-tipos';

export type DocumentoPresupuesto = {
  id: string;
  tipo: 'presupuesto' | 'modificacion' | 'liquidacion';
  anio: number;
  organismo: string;
  titulo: string;
  url: string;
  aprobado_en: string | null;
  publicado_en: string | null;
};

export type PeriodoTributo = {
  id: string;
  tributo: string;
  desde: string | null;
  hasta: string | null;
  fecha_cargo: string | null;
  nota_regla: null;
};

export type AmbitoInhabil = 'nacional' | 'autonomico' | 'local';

export type DiaInhabil = {
  id: string;
  fecha: string;
  ambito: AmbitoInhabil | null;
  nombre: string;
};

export type RespuestaPresupuesto = {
  schema_version: 1;
  consulta: { year: number | null; grep: string | null; limit: number };
  meta: Meta;
  documentos: DocumentoPresupuesto[];
  atribucion: Atribucion;
};

export type RespuestaTributos = {
  schema_version: 1;
  consulta: { year: number | null; grep: string | null; limit: number };
  meta: Meta;
  periodos: PeriodoTributo[];
  atribucion: Atribucion;
};

export type RespuestaInhabiles = {
  schema_version: 1;
  consulta: { year: number | null; grep: string | null; limit: number };
  meta: Meta;
  dias: DiaInhabil[];
  atribucion: Atribucion;
};

export type OpcionesPresupuesto = {
  year: number;
  grep?: string;
  limit: number;
  refresh: boolean;
  offline: boolean;
};

export type OpcionesTributos = OpcionesPresupuesto;
export type OpcionesInhabiles = OpcionesPresupuesto;

export type ClienteDinero = {
  presupuesto: (opciones: OpcionesPresupuesto) => Promise<RespuestaPresupuesto>;
  tributos: (opciones: OpcionesTributos) => Promise<RespuestaTributos>;
  inhabiles: (opciones: OpcionesInhabiles) => Promise<RespuestaInhabiles>;
};
