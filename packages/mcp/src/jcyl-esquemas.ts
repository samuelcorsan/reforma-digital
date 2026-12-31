// Esquemas de entrada y de respuesta del servidor MCP de Castilla y León, compartidos por sus
// herramientas. Solo dependen de zod.
import { z } from 'zod';

const provincia = z
  .string()
  .max(60)
  .describe('Nombre de la provincia, por ejemplo «Zamora» o «Burgos».');

const desde = z.iso.date().optional().describe('Fecha mínima del dato, AAAA-MM-DD.');
const hasta = z.iso.date().optional().describe('Fecha máxima del dato, AAAA-MM-DD.');

export const entradaSerie = z.object({ provincia, desde, hasta });
export const entradaAire = z.object({
  provincia: provincia.optional().describe('Provincia de la medición.'),
  estacion: z.string().max(80).optional().describe('Nombre o parte del nombre de la estación.'),
});
export const entradaOfertas = z.object({
  q: z.string().max(200).optional().describe('Palabras que deben aparecer en el título.'),
  provincia: provincia.optional(),
  limite: z.number().int().min(1).max(50).default(20).describe('Ofertas por respuesta (20).'),
});

// Un campo obligatorio que falta en la fuente es un error de lectura, nunca un cero.
export const paro = z.object({
  fecha: z.iso.date(),
  total: z.number(),
  mujer: z.number(),
  varon: z.number(),
});
export const afiliacion = z.object({ fecha: z.iso.date(), total: z.number() });
export const contratos = z.object({
  fecha: z.iso.date(),
  total: z.number(),
  indefinido: z.number(),
  temporal: z.number(),
});
export const aire = z.object({
  dia: z.iso.date(),
  hora: z.string(),
  nombreprovincia: z.string(),
  nombreestacion: z.string(),
  contaminantes: z.string(),
  valor: z.number(),
});
export const oferta = z.object({
  titulo: z.string(),
  provincia: z.string(),
  fecha_publicacion: z.iso.date().nullable(),
  descripcion: z.string().nullable(),
  identificador: z.string().nullable(),
  enlace_al_contenido: z.string().nullable(),
});

export type Registro =
  z.output<typeof paro> | z.output<typeof afiliacion> | z.output<typeof contratos>;

const municipioFiltro = z
  .string()
  .max(80)
  .optional()
  .describe('Municipio, con o sin tildes. Por ejemplo «Zamora».');
const provinciaFiltro = z
  .string()
  .max(60)
  .optional()
  .describe('Provincia, con o sin tildes. Por ejemplo «Valladolid».');
const limiteLista = z
  .number()
  .int()
  .min(1)
  .max(50)
  .default(10)
  .describe('Resultados por respuesta (10).');

// Registros de la tanda 2: solo los campos que se devuelven. Los teléfonos y los nombres de
// titulares (que pueden ser personas físicas) no están en estos esquemas y se descartan al leer.
export const fiesta = z.object({
  provincia: z.string(),
  municipio: z.string(),
  fecha_fiesta: z.iso.date(),
  nombre_fiesta: z.string().nullish(),
  ine: z.number().optional(),
});
export const farmacia = z.object({
  num_reg: z.string(),
  calle: z.string().nullish(),
  numero: z.string().nullish(),
  codigo_postal: z.string().nullish(),
  localidad: z.string().nullish(),
  municipio: z.string(),
  provincia: z.string(),
});
export const centro = z.object({
  nombre_del_centro: z.string(),
  no_de_registro: z.string().nullish(),
  direccion: z.string().nullish(),
  codigo_postal: z.string().nullish(),
  localidad: z.string().nullish(),
  provincia: z.string(),
  tipo_de_centro: z.string().nullish(),
  finalidad_asistencial: z.string().nullish(),
  dependencia_funcional: z.string().nullish(),
  posicion: z.object({ lat: z.number(), lon: z.number() }).nullish(),
});
// En 194 trámites la fecha viene como número (20260304) en vez de texto ISO.
const fechaBocyl = z
  .union([
    z.iso.date(),
    z
      .number()
      .int()
      .transform((v) => {
        const texto = String(v);
        return /^\d{8}$/.test(texto)
          ? `${texto.slice(0, 4)}-${texto.slice(4, 6)}-${texto.slice(6, 8)}`
          : texto;
      }),
    z
      .string()
      .regex(/^\d{8}$/)
      .transform((v) => `${v.slice(0, 4)}-${v.slice(4, 6)}-${v.slice(6, 8)}`),
  ])
  .nullish()
  .transform((v) => v ?? null);
export const tramite = z.object({
  titulo: z.string(),
  tipo: z.string().nullish(),
  tematica: z.string().nullish(),
  tipo_tramite_electronico: z.string().nullish(),
  etapa_vital: z.string().nullish(),
  destinatario_tramite: z.string().nullish(),
  materia_tramite: z.string().nullish(),
  fecha_publicacion_bocyl: fechaBocyl,
  objeto: z.string().nullish(),
});
export const oficina = z.object({
  nombre_del_organismo: z.string(),
  calle: z.string().nullish(),
  codigo_postal: z.string().nullish(),
  localidad: z.string().nullish(),
  directorio_superior: z.string().nullish(),
  identificador: z.string(),
  actualizacion_metadatos: z.iso.date().nullish(),
  enlace_al_contenido: z.string().nullish(),
});

export const entradaFestivos = z.object({
  municipio: municipioFiltro,
  provincia: provinciaFiltro,
  anio: z
    .number()
    .int()
    .min(2000)
    .max(2100)
    .optional()
    .describe('Año del calendario, por ejemplo 2026.'),
  limite: limiteLista,
});
export const entradaFarmacias = z.object({
  municipio: municipioFiltro,
  provincia: provinciaFiltro,
  codigo_postal: z
    .string()
    .regex(/^\d{5}$/, 'Usa un código postal de cinco dígitos.')
    .optional()
    .describe('Código postal de cinco dígitos, por ejemplo 05001.'),
  limite: limiteLista,
});
export const entradaCentros = z.object({
  municipio: municipioFiltro,
  provincia: provinciaFiltro,
  tipo: z
    .string()
    .max(120)
    .optional()
    .describe('Parte del tipo de centro, por ejemplo «hospital».'),
  limite: limiteLista,
});
export const entradaTramites = z.object({
  texto: z.string().max(200).optional().describe('Palabras del título del trámite.'),
  materia: z
    .string()
    .max(120)
    .optional()
    .describe('Parte de la materia, por ejemplo «Medio Ambiente».'),
  destinatario: z
    .string()
    .max(120)
    .optional()
    .describe('A quién va dirigido, por ejemplo «Empresas y autónomos».'),
  limite: limiteLista,
});
export const entradaOficinas = z.object({
  texto: z.string().max(120).optional().describe('Palabras del nombre del organismo.'),
  localidad: z.string().max(80).optional().describe('Localidad, con o sin tildes.'),
  limite: limiteLista,
});

/** Una lista paginada de un conjunto: siempre con el total, y el tope dicho si se recorta. */
// Registros de la tanda 3.
export const mesa = z.object({
  codigo_de_mesa: z.string(),
  censo: z.number(),
  total_votantes: z.number(),
  votos_nulos: z.number(),
  votos_blanco: z.number(),
});
export const partido = z.object({
  partido: z.string(),
  'sum(no_votos)': z.number().nullish(),
});
export const carretera = z.object({
  provincia: z.string(),
  via: z.string(),
  pkinicio: z.number().nullish(),
  pkfin: z.number().nullish(),
  tramo: z.string().nullish(),
  tipo: z.string().nullish(),
  causa: z.string().nullish(),
  calzada: z.string().nullish(),
  rutaalt: z.string().nullish(),
  observaciones: z.string().nullish(),
  fechaalta: z.string(),
  masinfo: z.string().nullish(),
  numincidencia: z.number(),
  fechamodificacion: z.string().nullish(),
});
export const incendio = z.object({
  fecha_del_parte: z.iso.date(),
  hora_del_parte: z.string().nullish(),
  provincia: z.array(z.string()),
  causa_probable: z.string().nullish(),
  termino_municipal: z.string().nullish(),
  nivel: z.string().nullish(),
  fecha_de_inicio: z.iso.date().nullish(),
  hora_de_inicio: z.string().nullish(),
  medios_de_extincion: z.string().nullish(),
  situacion_actual: z.string().nullish(),
  tipo_y_has_de_superficie_afectada: z.string().nullish(),
  fecha_extinguido: z.iso.date().nullish(),
  hora_extinguido: z.string().nullish(),
  nivel_maximo_alcanzado: z.string().nullish(),
  posicion: z.object({ lat: z.number(), lon: z.number() }).nullish(),
});
export const polen = z.object({
  fecha: z.iso.date(),
  ano: z.string(),
  semana: z.number(),
  estaciones: z.string(),
  tipos_polinicos: z.string().nullish(),
  precedentes_ultimos_dias: z.string().nullish(),
  prevision_proximos_dias: z.string().nullish(),
});

export const entradaParticipacion = z.object({
  municipio: z.string().trim().min(2).max(80).describe('Municipio, con o sin tildes.'),
  anio: z
    .number()
    .int()
    .min(1983)
    .max(2100)
    .describe('Año de la convocatoria (obligatorio).'),
  limite_mesas: z
    .number()
    .int()
    .min(1)
    .max(5000)
    .default(1000)
    .describe('Máximo de mesas a leer (1000); se piden de 100 en 100.'),
});
export const entradaCarreteras = z.object({
  provincia: provinciaFiltro,
  via: z.string().max(40).optional().describe('Carretera, por ejemplo «BU-561» o «A-62».'),
  limite: limiteLista,
});
export const entradaIncendios = z.object({
  desde: z.iso.date().describe('Primer día del parte, AAAA-MM-DD.'),
  hasta: z.iso.date().describe('Último día del parte, AAAA-MM-DD.'),
  provincia: provinciaFiltro,
  limite: z.number().int().min(1).max(50).default(20).describe('Partes por respuesta (20).'),
});
export const entradaPolen = z.object({
  estaciones: z.string().max(80).optional().describe('Estación o provincia, por ejemplo «ÁVILA».'),
  limite: z.number().int().min(1).max(50).default(20).describe('Estaciones por respuesta (20).'),
});
