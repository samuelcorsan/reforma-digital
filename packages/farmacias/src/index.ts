// Servidor MCP de farmacias de guardia: un port a TypeScript de las herramientas `provincias` y `farmacias_guardia`
// de farmacias-cli (https://github.com/adriaansaeez/farmacias-cli, MIT, commit cd9d111), con los adaptadores de las
// webs que publican JSON o CSV. Cada herramienta devuelve el mismo JSON que la herramienta MCP equivalente de la CLI.

import { READ_ONLY_EXTERNAL, server } from '@reforma-digital/mcp/comun';
import { iso } from '@reforma-digital/renfe/time';
import { z } from 'zod';
import { FarmaciasError } from './errores';
import { guardia, provincias } from './guardia';

const INSTRUCTIONS = `Farmacias de guardia de España a partir de las webs oficiales de los colegios de farmacéuticos y de los datos abiertos de Madrid y Castellón.
- Nunca des consejo médico: remite al farmacéutico o al médico, y al 112 en una urgencia.
- Basta el municipio: la provincia se deduce. Si el nombre se repite en varias provincias, el error trae details.candidatas: pregunta cuál.
- Si farmacias_guardia devuelve cobertura «enlace_oficial» y farmacias null, no sabes qué farmacia está de guardia: da guardias_url y explica que es la web oficial. Si cobertura es «turnos» y la lista está vacía, la fuente sí se leyó y no publica ninguna.
- horario.inicio y horario.fin dicen cuándo está de guardia cada una; abierta_ahora lo dice directamente si la consulta es de hoy. Si nombre o telefono son null, la fuente no los publica: no los inventes.
- Muestra el aviso y los avisos de cada respuesta.`;

/** Un FarmaciasError se devuelve con su JSON, como en la CLI; cualquier otro error, sin detalles (podría llevar URLs). */
async function run<T>(produce: () => Promise<T>) {
  try {
    return { content: [{ type: 'text' as const, text: JSON.stringify(await produce(), null, 2) }] };
  } catch (error) {
    const body =
      error instanceof FarmaciasError
        ? error.toDict()
        : { error: 'error', message: 'Error interno al consultar la fuente.' };
    return { content: [{ type: 'text' as const, text: JSON.stringify(body) }], isError: true };
  }
}

export function createFarmaciasMcp(fetchImpl: typeof fetch = fetch) {
  return server({ name: 'farmacias', title: 'Farmacias de guardia' }, INSTRUCTIONS, (s) => {
    s.registerTool(
      'provincias',
      {
        title: 'Provincias',
        description:
          'Las 52 provincias de España con su código INE, la web oficial de farmacias de guardia y si este servidor lee sus turnos (lee_turnos).',
        inputSchema: z.object({}),
        annotations: READ_ONLY_EXTERNAL,
      },
      () => run(async () => provincias()),
    );
    s.registerTool(
      'farmacias_guardia',
      {
        title: 'Farmacias de guardia',
        description:
          'Farmacias de guardia de un municipio (basta el nombre: la provincia se deduce) o de una provincia (código INE o nombre), en una fecha AAAA-MM-DD (hoy si se omite), con dirección, teléfono, horario y si está abierta ahora.',
        inputSchema: z.object({
          municipio: z
            .string()
            .max(100)
            .optional()
            .describe('Nombre del municipio, p. ej. «Toledo».'),
          provincia: z.string().max(60).optional().describe('Código INE de dos cifras o nombre.'),
          fecha: z
            .string()
            .max(10)
            .optional()
            .describe('AAAA-MM-DD. Hoy si se omite (en Canarias, el de las islas).'),
        }),
        annotations: READ_ONLY_EXTERNAL,
      },
      (args) =>
        run(() => {
          // La hora de pared de Madrid, 'AAAA-MM-DDTHH:MM:SS'.
          const now = iso(Date.now()).slice(0, 19);
          return guardia(args, { fetch: fetchImpl, hoy: now.slice(0, 10), ahora: now });
        }),
    );
  });
}
