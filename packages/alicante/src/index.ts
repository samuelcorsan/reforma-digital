// Servidor MCP de la cita previa del Ayuntamiento de Alicante: un port a TypeScript de la parte
// de lectura de alicante-cli (https://github.com/aam9063/alicante-cli, MIT, v0.2.0, commit
// d94f25c). Porta la fila de cita previa (servicios, huecos, próximo hueco y consulta de una
// cita) y reutiliza sus capturas anonimizadas en testdata/.
import { READ_ONLY_EXTERNAL, run, server, type Fetch } from '@reforma-digital/mcp/comun';
import { z } from 'zod';
import { crearClienteCita, maskDocument, SOURCE } from './cita';
import {
  TIPOS_DOCUMENTO,
  type Atribucion,
  type Cita,
  type HuecoCita,
  type Meta,
  type RespuestaCita,
  type RespuestaHuecos,
  type RespuestaServicios,
  type ServicioCita,
  type TipoDocumento,
} from './cita-tipos';

export { maskDocument };
export type {
  Atribucion,
  Cita,
  HuecoCita,
  Meta,
  RespuestaCita,
  RespuestaHuecos,
  RespuestaServicios,
  ServicioCita,
  TipoDocumento,
};

const INSTRUCCIONES = `Cita previa online del Ayuntamiento de Alicante: gestiones con reserva, horas libres de un día, primer hueco disponible y consulta de una cita ya reservada.
- servicios_cita lista las gestiones con su área, cola, oficina y horizonte de reserva. El servicio se escribe ÁREA-COLA, por ejemplo R-A.
- huecos_cita da las horas libres de un día de una gestión; un día sin huecos es una lista vacía, no un error.
- proximo_hueco recorre día a día el horizonte de la gestión y devuelve el primer hueco que encaja: manana son las horas anteriores a las 14:00 y tarde las de las 14:00 en adelante; antes_de incluye ese día.
- ver_cita consulta una cita ya reservada con su código y el documento con el que se reservó; el documento se devuelve siempre enmascarado.
- Este servidor no reserva ni anula citas y nunca envía un documento a la fuente salvo en la consulta de una cita ya reservada. Para reservar o anular, usa la web oficial de cita previa.
- Cada respuesta dice cuándo se consultó la fuente y si vino de la caché en memoria.
${SOURCE}`;

export function createAlicanteMcp(fetchImpl: Fetch = fetch) {
  const cliente = crearClienteCita(fetchImpl);

  return server(
    { name: 'reforma-digital-alicante', title: 'Ayuntamiento de Alicante' },
    INSTRUCCIONES,
    (s) => {
      s.registerTool(
        'servicios_cita',
        {
          title: 'Listar gestiones con cita previa',
          description:
            'Gestiones del Ayuntamiento con cita previa online: listado con su servicio, oficina, teléfono y horizonte de reserva.',
          inputSchema: z.object({
            area: z
              .string()
              .optional()
              .describe(
                'Solo las gestiones de esta área (la letra de la cita previa, por ejemplo R).',
              ),
            limite: z
              .number()
              .int()
              .default(0)
              .describe('Máximo de gestiones a devolver; 0 sin límite (0).'),
            refrescar: z
              .boolean()
              .default(false)
              .describe('Ignora la caché del proceso y vuelve a consultar la fuente.'),
          }),
          annotations: READ_ONLY_EXTERNAL,
        },
        ({ area, limite, refrescar }) =>
          run(SOURCE, () => cliente.servicios({ area, limite, refrescar })),
      );

      s.registerTool(
        'huecos_cita',
        {
          title: 'Horas libres de un día',
          description:
            'Horas libres de un día para una gestión con cita previa. El servicio se escribe ÁREA-COLA (por ejemplo R-A).',
          inputSchema: z.object({
            servicio: z.string().describe('La gestión, en la forma ÁREA-COLA (por ejemplo R-A).'),
            fecha: z.string().describe('El día de las horas libres, AAAA-MM-DD.'),
            limite: z
              .number()
              .int()
              .default(0)
              .describe('Máximo de horas a devolver; 0 sin límite (0).'),
            refrescar: z
              .boolean()
              .default(false)
              .describe('Ignora la caché del proceso y vuelve a consultar la fuente.'),
          }),
          annotations: READ_ONLY_EXTERNAL,
        },
        ({ servicio, fecha, limite, refrescar }) =>
          run(SOURCE, () => cliente.huecos({ servicio, fecha, limite, refrescar })),
      );

      s.registerTool(
        'proximo_hueco',
        {
          title: 'Primer hueco libre',
          description:
            'Primer hueco libre que encaja para una gestión con cita previa: el servicio se escribe ÁREA-COLA, y mañana son las horas anteriores a las 14:00.',
          inputSchema: z.object({
            servicio: z.string().describe('La gestión, en la forma ÁREA-COLA (por ejemplo R-A).'),
            antes_de: z.string().optional().describe('No buscar más allá de este día, AAAA-MM-DD.'),
            manana: z
              .boolean()
              .default(false)
              .describe('Solo horas de mañana (antes de las 14:00).'),
            tarde: z.boolean().default(false).describe('Solo horas de tarde (desde las 14:00).'),
            refrescar: z
              .boolean()
              .default(false)
              .describe('Ignora la caché del proceso y vuelve a consultar la fuente.'),
          }),
          annotations: READ_ONLY_EXTERNAL,
        },
        ({ servicio, antes_de, manana, tarde, refrescar }) =>
          run(SOURCE, () =>
            cliente.proximoHueco({
              servicio,
              antesDe: antes_de,
              manana,
              tarde,
              refrescar,
            }),
          ),
      );

      s.registerTool(
        'ver_cita',
        {
          title: 'Consultar una cita reservada',
          description:
            'Consulta una cita ya reservada con su código y el documento con el que se reservó. Solo consulta: no envía nada.',
          inputSchema: z.object({
            codigo: z.string().describe('El código de la cita (lo dio la reserva).'),
            documento: z
              .string()
              .describe('El documento con el que se reservó la cita (DNI, NIE, pasaporte o CIF).'),
            tipo_documento: z
              .enum(TIPOS_DOCUMENTO)
              .optional()
              .describe('El tipo de documento: NIF, NIE, PASAPORTE o CIF.'),
          }),
          annotations: READ_ONLY_EXTERNAL,
        },
        ({ codigo, documento, tipo_documento }) =>
          run(SOURCE, () => cliente.verCita({ codigo, documento, tipoDocumento: tipo_documento })),
      );
    },
  );
}
