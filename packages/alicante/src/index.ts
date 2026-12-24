// Servidor MCP de la cita previa del Ayuntamiento de Alicante: un port a TypeScript de la parte
// de lectura de alicante-cli (https://github.com/aam9063/alicante-cli, MIT, v0.2.0, commit
// d94f25c). Porta la fila de cita previa (servicios, huecos y próximo hueco) y reutiliza sus
// capturas anonimizadas en testdata/.
import { READ_ONLY_EXTERNAL, run, server, type Fetch } from '@reforma-digital/mcp/comun';
import { z } from 'zod';
import { crearClienteCita, SOURCE } from './cita';
import type {
  Atribucion,
  HuecoCita,
  Meta,
  RespuestaHuecos,
  RespuestaServicios,
  ServicioCita,
} from './cita-tipos';

export type { Atribucion, HuecoCita, Meta, RespuestaHuecos, RespuestaServicios, ServicioCita };

const INSTRUCCIONES = `Cita previa online del Ayuntamiento de Alicante: gestiones con reserva, horas libres de un día y primer hueco disponible.
- servicios_cita lista las gestiones con su área, cola, oficina y horizonte de reserva. El servicio se escribe ÁREA-COLA, por ejemplo R-A.
- huecos_cita da las horas libres de un día de una gestión; un día sin huecos es una lista vacía, no un error. Valida que la gestión exista y rechaza fechas pasadas; si la fecha supera el horizonte de la gestión, lo avisa en meta.aviso.
- proximo_hueco recorre día a día el horizonte de la gestión y devuelve el primer hueco que encaja: manana son las horas anteriores a las 14:00 y tarde las de las 14:00 en adelante; antes_de incluye ese día. Mira como máximo 31 días por llamada; si no encuentra hueco, el aviso dice hasta qué fecha ha mirado y con qué «desde» seguir. Si la gestión es solo por teléfono, el aviso lo indica.
- Este servidor no reserva ni anula citas ni envía documentos a la fuente. Para reservar o anular, usa la web oficial de cita previa.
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
          inputSchema: z.strictObject({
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
          inputSchema: z.strictObject({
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
          inputSchema: z.strictObject({
            servicio: z.string().describe('La gestión, en la forma ÁREA-COLA (por ejemplo R-A).'),
            antes_de: z.string().optional().describe('No buscar más allá de este día, AAAA-MM-DD.'),
            desde: z
              .string()
              .optional()
              .describe('Día en que empezar la búsqueda, AAAA-MM-DD (por defecto, mañana).'),
            manana: z
              .boolean()
              .default(false)
              .describe('Solo horas de mañana (antes de las 14:00).'),
            tarde: z.boolean().default(false).describe('Solo horas de tarde (desde las 14:00).'),
          }),
          annotations: READ_ONLY_EXTERNAL,
        },
        ({ servicio, antes_de, desde, manana, tarde }) =>
          run(SOURCE, () =>
            cliente.proximoHueco({
              servicio,
              antesDe: antes_de,
              desde,
              manana,
              tarde,
            }),
          ),
      );
    },
  );
}
