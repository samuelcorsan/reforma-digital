# @reforma-digital/rodalies

Servidor MCP con el horario y los avisos en tiempo real de Rodalies de Catalunya, que la web sirve en
`/mcp/rodalies`. No es oficial ni está afiliado a Renfe ni a Rodalies de Catalunya: usa los
datos abiertos de Renfe, el horario GTFS (`fomento_transit.zip`) y los feeds GTFS-RT de avisos y actualizaciones de
viaje.

## De dónde viene

Las herramientas no están escritas aquí. Son las del bot de Telegram «Rodalies Radar»
([schecop/rodalies-radar](https://github.com/schecop/rodalies-radar)), y llegan
como el paquete de npm `@rodalies-radar/core`: lógica pura, sin base de datos ni Telegram, probada con feeds
grabados. Este paquete solo las registra por MCP y se ocupa de los datos. Un arreglo en el bot llega aquí al subir la
versión de `@rodalies-radar/core`.

| Herramienta    | Qué hace                                                                                                                                                          |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `find_station` | Estaciones por nombre (castellano, catalán o parcial), con sus líneas                                                                                             |
| `departures`   | Salidas de una estación un día: próximos, primero, último o todos, con retrasos y avisos en directo                                                               |
| `plan_journey` | Viajes con un transbordo como máximo, por hora de llegada, con retrasos en directo y si el enlace sigue valiendo                                                  |
| `line_status`  | Estado de una línea ahora: trenes con retraso o cancelados y sus avisos                                                                                           |
| `line_alerts`  | Avisos de una línea, de un tramo (dos estaciones) o de toda la red, separados en «en directo» (`live`) y «programados» (`planned`: obras y avisos de más de 12 h) |

Los nombres, los esquemas de entrada y la lógica son los de core, tal cual; las descripciones y la ayuda de los
parámetros, en castellano, también vienen de core (`MCP_TOOLS_ES`), y los títulos se ponen aquí. `find_station`,
`departures`, `plan_journey` y `line_status` son las mismas que usa el bot; `line_alerts` se añadió para este servidor.

## Los datos

- **Horario:** se baja y se lee la primera vez que se llama a una herramienta, en memoria, una sola vez aunque lleguen
  varias llamadas a la vez. Se renueva en la primera llamada después de las 05:15 (hora de Madrid), la misma hora a la
  que lo renueva el bot. Si la renovación falla se sigue con la copia anterior, cada resultado lo dice en
  `timetable_warning`, y se reintenta 5 minutos después del fallo. Si falla la primera carga, la herramienta devuelve un error
  `timetable_unavailable`, nunca un horario vacío.
- **Tiempo real:** avisos y actualizaciones de viaje (Renfe los actualiza cada 20 s), una petición a cada feed, a
  demanda y guardadas 30 s; `find_station` no los pide. Si fallan, no traen su hora o llevan más de 3 minutos sin
  actualizarse, el resultado dice `live_data: unavailable` con la hora desde la que no hay datos. Nunca se responde
  «sin incidencias» por no tener datos. Si Renfe responde 403 o 429, no se le vuelve a pedir en 10 minutos.
- Las herramientas no guardan nada de nadie: no hay cuentas ni viajes guardados (`my_trips` del bot no está). Como en
  el resto de servidores, la web cuenta las llamadas de forma anónima, sin sus argumentos, si PostHog está configurado.
- **Fuente:** cada respuesta acaba con la atribución a Renfe y su licencia (CC BY 4.0), como hacen los demás servidores.

Los errores son JSON, como en Renfe y ALSA, con dos formas: `{ error, ... }` cuando la pregunta no se puede responder
(entrada no válida, día fuera del horario, estación desconocida o ambigua, con sus candidatas) y `{ type, message }`
cuando falla el servidor (`timetable_unavailable`, o `internal` sin el mensaje del error original).

## Despliegue

Va dentro de la web, como Renfe y ALSA. Cosas a tener en cuenta en Vercel:

Medido en local (Node 24, Windows, conexión doméstica, `@rodalies-radar/core` 0.1.2), tres ejecuciones; no se ha
medido en una vista previa de Vercel:

- **Memoria:** el proceso pasa de ~95 MB a ~335–350 MB residentes con el horario cargado, con un pico de 466–480 MB
  (`maxRSS`) mientras se lee el zip. Durante una renovación conviven un momento la copia vieja y la nueva.
- **Arranque en frío:** la primera llamada de cada instancia tardó 5,3–6,6 s (bajar el zip y leerlo); las siguientes,
  entre 4 y 220 ms. Con varias instancias, cada una baja el zip una vez al día.
- **Cortafuegos:** desde #239 no hay desafío de bots en el dominio, así que los clientes MCP llegan sin una regla propia;
  si `/mcp/rodalies` necesita un límite por IP, lo decide quien gestiona el firewall.
  Renfe sirve sus ficheros abiertos sin clave: si rechaza la petición, el resultado es el error de datos no
  disponibles y no se intenta saltar nada.

## Mantenerlo al día

La dependencia `@rodalies-radar/core` (MIT, publicada por el autor de este servidor) se sube como cualquier otra,
respetando `minimumReleaseAge`. Un cambio de
herramientas se hace en el repositorio del bot, no aquí. `index.test.ts` comprueba, sin red y con un horario
sintético, el registro de las herramientas y lo que añade este paquete: la carga única del horario, la caché del
tiempo real y los errores de cada fuente.
