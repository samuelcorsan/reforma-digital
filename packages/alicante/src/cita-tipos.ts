// Tipos del contrato de cita previa: port de internal/model/appointments.go y
// internal/mcp/tools_cita.go de alicante-cli (commit d94f25c).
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

export type Meta = {
  consultado: string;
  edad_segundos: number;
  desde_cache: boolean;
  total: number;
  aviso?: string;
  // Fecha de publicación de la cabecera del feed, cuando la fuente la publica (tablón de edictos).
  publicado_en?: string;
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
    desde?: string | null;
    manana?: boolean;
    tarde?: boolean;
    limite?: number;
  };
  meta: Meta;
  huecos: HuecoCita[];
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
  desde?: string;
  manana: boolean;
  tarde: boolean;
};

export type ClienteCita = {
  servicios: (opciones: OpcionesServicios) => Promise<RespuestaServicios>;
  huecos: (opciones: OpcionesHuecos) => Promise<RespuestaHuecos>;
  proximoHueco: (opciones: OpcionesProximo) => Promise<RespuestaHuecos>;
};
