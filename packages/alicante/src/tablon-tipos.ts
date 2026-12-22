// Tipos del contrato del tablón de anuncios y edictos: port de internal/model/notice.go y de
// la consulta de internal/app/notices.go de alicante-cli (commit d94f25c). Los campos de estado
// local de la CLI (source, source_url, retrieved_at de cada aviso) viajan en meta y atribucion,
// como en el resto del paquete; la fecha de la cabecera del feed viaja en meta.publicado_en.
import type { Atribucion, Meta } from './cita-tipos';

export type CategoriaAviso = 'municipal' | 'otros_organismos';

export type Aviso = {
  id: string;
  titulo: string;
  categoria: CategoriaAviso;
  publicado_en: string | null;
  url: string;
  expediente: string | null;
  titulo_original: string;
};

export type RespuestaAvisos = {
  schema_version: 1;
  consulta: {
    municipal: boolean;
    others: boolean;
    since: string | null;
    until: string | null;
    grep: string | null;
    limit: number;
  };
  meta: Meta;
  avisos: Aviso[];
  atribucion: Atribucion;
};

export type OpcionesAvisos = {
  municipal: boolean;
  others: boolean;
  since?: string;
  until?: string;
  grep?: string;
  limit: number;
  refresh: boolean;
  offline: boolean;
};

export type ClienteTablon = {
  noticesList: (opciones: OpcionesAvisos) => Promise<RespuestaAvisos>;
};
