// Tipos del contrato de trámites y carpeta ciudadana: port de internal/model/procedure.go,
// internal/model/access.go, internal/output/handoff.go y internal/mcp/tools_tramites.go de
// alicante-cli (commit d94f25c). Los campos de estado local del handoff de la CLI
// (alternatives, clave_status, checked_at) no viajan en el contrato del servidor.
import type { Atribucion, Meta } from './cita-tipos';

export type AuthTramite = 'ninguna' | 'clave' | 'certificado';
export type MetodoHandoff = 'clave' | 'certificado';

export type Handoff = {
  requerido: boolean;
  nivel: 'alto';
  metodos: MetodoHandoff[];
  url: string;
  instrucciones: string;
};

export type DocumentoRef = {
  titulo: string;
  url: string | null;
};

export type Tramite = {
  id: string;
  titulo: string;
  area: string;
  descripcion: string | null;
  documentos: DocumentoRef[] | null;
  lugares: string[] | null;
  enlace_online: string | null;
  auth: AuthTramite | null;
  handoff: Handoff | null;
};

export type EnlaceCarpeta = {
  id: 'carpeta-ciudadana';
  seccion: string;
  contenidos: string[];
  handoff: Handoff;
};

export type RespuestaTramites = {
  schema_version: 1;
  consulta: {
    texto: string | null;
    area: string | null;
    grep: string | null;
    limite: number;
  };
  meta: Meta;
  tramites: Tramite[];
  atribucion: Atribucion;
};

export type RespuestaTramite = {
  schema_version: 1;
  consulta: { id: string };
  meta: Meta;
  tramites: Tramite[];
  atribucion: Atribucion;
};

export type RespuestaEnlaceCarpeta = {
  schema_version: 1;
  consulta: { seccion: string };
  meta: Meta;
  enlaces: EnlaceCarpeta[];
  atribucion: Atribucion;
};

export type OpcionesBusqueda = {
  texto?: string;
  area?: string;
  grep?: string;
  limite: number;
  refrescar: boolean;
};

export type OpcionesVerTramite = {
  id: string;
  refrescar: boolean;
};

export type OpcionesEnlaceCarpeta = {
  seccion: string;
  refrescar: boolean;
};

export type ClienteTramites = {
  buscar: (opciones: OpcionesBusqueda) => Promise<RespuestaTramites>;
  ver: (opciones: OpcionesVerTramite) => Promise<RespuestaTramite>;
  enlaceCarpeta: (opciones: OpcionesEnlaceCarpeta) => Promise<RespuestaEnlaceCarpeta>;
};
