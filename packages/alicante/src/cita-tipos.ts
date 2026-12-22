// Tipos del contrato de cita previa: port de internal/model/appointments.go,
// internal/source/cita/write.go y internal/mcp/tools_cita.go de alicante-cli
// (commit d94f25c).
export const TIPOS_DOCUMENTO = ['NIF', 'NIE', 'PASAPORTE', 'CIF'] as const;
export type TipoDocumento = (typeof TIPOS_DOCUMENTO)[number];

export type ServicioCita = {
  id: string;
  id_area: string;
  id_cola: string;
  area: string;
  nombre: string;
  descripcion: string | null;
  oficina: string | null;
  telefono: string | null;
  correo: string | null;
  solo_telefono: boolean;
  dias_anticipacion: number | null;
  requiere_motivo: boolean;
};

export type HuecoCita = {
  id: string;
  id_area: string;
  id_cola: string;
  fecha: string;
  hora: string;
};

export type Cita = {
  id: string;
  id_area: string | null;
  id_cola: string | null;
  codigo: string | null;
  fecha: string | null;
  hora: string | null;
  oficina: string | null;
  estado: string | null;
  documento_enmascarado: string | null;
};

export type Meta = {
  consultado: string;
  edad_segundos: number;
  desde_cache: boolean;
  total: number;
  aviso?: string;
};

export type Atribucion = {
  fuente: string;
  licencia: string;
  url: string;
  consultado: string;
};

export type RespuestaServicios = {
  schema_version: 1;
  consulta: { area: string | null; limite: number };
  meta: Meta;
  servicios: ServicioCita[];
  atribucion: Atribucion;
};

export type RespuestaHuecos = {
  schema_version: 1;
  consulta: {
    servicio: string;
    fecha?: string;
    antes_de?: string | null;
    manana?: boolean;
    tarde?: boolean;
    limite?: number;
  };
  meta: Meta;
  huecos: HuecoCita[];
  atribucion: Atribucion;
};

export type RespuestaCita = {
  schema_version: 1;
  consulta: { codigo: string; tipo_documento: TipoDocumento };
  meta: Meta;
  citas: Cita[];
  atribucion: Atribucion;
};

export type OpcionesServicios = { area?: string; limite: number; refrescar: boolean };
export type OpcionesHuecos = {
  servicio: string;
  fecha: string;
  limite: number;
  refrescar: boolean;
};
export type OpcionesProximo = {
  servicio: string;
  antesDe?: string;
  manana: boolean;
  tarde: boolean;
  refrescar: boolean;
};
export type OpcionesVerCita = {
  codigo: string;
  documento: string;
  tipoDocumento?: string;
};

export type ClienteCita = {
  servicios: (opciones: OpcionesServicios) => Promise<RespuestaServicios>;
  huecos: (opciones: OpcionesHuecos) => Promise<RespuestaHuecos>;
  proximoHueco: (opciones: OpcionesProximo) => Promise<RespuestaHuecos>;
  verCita: (opciones: OpcionesVerCita) => Promise<RespuestaCita>;
};
