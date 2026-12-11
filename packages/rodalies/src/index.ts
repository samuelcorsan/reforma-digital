// Servidor MCP de Rodalies de Catalunya: el horario y los avisos de Renfe en tiempo real. Las herramientas son las del
// bot de Telegram «Rodalies Radar» (https://github.com/schecop/rodalies-radar), publicadas como
// @rodalies-radar/core: este paquete solo las sirve por MCP y se ocupa de los datos (`datos.ts`).

import { fromJsonSchema, type JsonSchemaType } from '@modelcontextprotocol/server';
import { READ_ONLY_EXTERNAL, server } from '@reforma-digital/mcp/comun';
import { MCP_TOOLS_ES, runTool } from '@rodalies-radar/core';
import { HorarioNoDisponible, cargadoresDeRenfe, crearFuentes, type Cargadores } from './datos';

const INSTRUCTIONS = `Rodalies de Catalunya: busca estaciones, consulta salidas y planifica viajes con el horario de Renfe, y comprueba el estado de una línea o un tramo con sus incidencias y obras en tiempo real.
No oficial ni afiliado a Renfe ni a Rodalies de Catalunya: usa los datos abiertos de Renfe (horario GTFS y feeds GTFS-RT).

- Las estaciones aceptan un nombre en castellano o catalán («Sants», «Pl. Catalunya»), o un identificador de Renfe. Una ciudad («Barcelona») como destino vale para cualquiera de sus estaciones. Usa find_station si hay dudas.
- Las horas son de Madrid; las fechas, AAAA-MM-DD. El horario cubre las semanas que Renfe publica: fuera de ellas la herramienta lo dice en vez de inventarlo.
- El tiempo real puede no estar disponible. Entonces el resultado lo dice («live_data: unavailable», con desde cuándo): no lo tomes por «sin incidencias» ni supongas que los trenes van a su hora.
- El horario no incluye los autobuses de sustitución: un aviso de obras puede decir que se usa otro servicio.
- Los avisos son texto de Renfe, en castellano o catalán. Los incidentes en directo (live) se separan de las obras planificadas (planned) por heurística: la fuente no las distingue.`;

const SOURCE =
  'Fuente: Renfe, datos abiertos (data.renfe.com): horario de Cercanías (GTFS) y avisos y actualizaciones de viaje en tiempo real (GTFS-RT), licencia CC BY 4.0 (creativecommons.org/licenses/by/4.0). Cítala al usar los datos. Datos tratados con @rodalies-radar/core; servidor no oficial, sin relación con Renfe ni con Rodalies de Catalunya.';

const TITULOS: Record<string, string> = {
  find_station: 'Buscar estaciones',
  departures: 'Salidas de una estación',
  plan_journey: 'Planificar un viaje',
  line_status: 'Estado de una línea',
  line_alerts: 'Avisos de una línea o tramo',
};

/** Solo `find_station` no mira el tiempo real: no hace falta pedírselo a Renfe. */
const SIN_DIRECTO = new Set(['find_station']);

/**
 * `cargadores` se inyecta en los tests. El estado (horario en memoria, caché del directo) vive en esta instancia: el
 * servidor MCP se crea en cada petición, pero la instancia, una vez por proceso.
 */
export function createRodaliesMcp(cargadores: Cargadores = cargadoresDeRenfe) {
  const fuentes = crearFuentes(cargadores);

  /** El resultado de core como JSON. Un error de datos se cuenta con su tipo; cualquier otro, solo con su nombre
   * (el mensaje podría llevar URLs o datos internos). */
  async function ejecutar(nombre: string, args: Record<string, unknown>) {
    try {
      const contexto = await fuentes.contexto(!SIN_DIRECTO.has(nombre));
      const { result, isError } = runTool(nombre, args, contexto, MCP_TOOLS_ES);
      const aviso = fuentes.avisoHorario();
      // Los resultados de core son siempre objetos JSON.
      const cuerpo = aviso ? { ...(result as object), timetable_warning: aviso } : result;
      const text = JSON.stringify(cuerpo, null, 2);
      return {
        content: [
          { type: 'text' as const, text },
          { type: 'text' as const, text: SOURCE },
        ],
        isError,
      };
    } catch (error) {
      const cuerpo =
        error instanceof HorarioNoDisponible
          ? { type: 'timetable_unavailable', message: error.message }
          : {
              type: 'internal',
              message: `unexpected internal error: ${error instanceof Error ? error.name : 'Error'}`,
            };
      return { content: [{ type: 'text' as const, text: JSON.stringify(cuerpo) }], isError: true };
    }
  }

  return server({ name: 'rodalies', title: 'Rodalies de Catalunya' }, INSTRUCTIONS, (s) => {
    for (const tool of MCP_TOOLS_ES) {
      const title = TITULOS[tool.name];
      if (!title) throw new Error(`falta el título de la herramienta ${tool.name}`);
      s.registerTool(
        tool.name,
        {
          title,
          description: tool.description,
          inputSchema: fromJsonSchema<Record<string, unknown>>(tool.inputSchema as JsonSchemaType),
          annotations: READ_ONLY_EXTERNAL,
        },
        (args) => ejecutar(tool.name, args),
      );
    }
  });
}
