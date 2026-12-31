# portus-cli

[portus-cli](https://github.com/AbrahamCete/portus-cli), de AbrahamCete (MIT): consulta del estado
del mar, mareas, predicción horaria de oleaje y boyas oceanográficas de España desde la terminal a
partir de Puertos del Estado (Portus y SIMO), con salida JSON y códigos de salida estables. Incluye
catálogo de 48 puertos, 241 localidades y 627 playas (`places`), estado actual (`status`), previsión
diaria UTC con pleamares y bajamares (`forecast`), oleaje y viento horario futuro (`hourly`, con
`--all` para incluir horas pasadas/análisis), catálogo histórico de boyas y mareógrafos
(`stations`), observaciones en vivo (`station`) y servidor MCP (`mcp`). Es un binario de Go sin
dependencias externas para Linux, macOS y Windows; para usarlo en local, sigue su README.

No necesita cuenta ni clave de API y no guarda sesiones, cookies ni ficheros en la máquina. Solo
lee: ninguna orden modifica ni reserva nada. Tampoco instala servicios en segundo plano ni abre
navegadores, bloquea redirecciones cross-origin, downgrade HTTPS→HTTP o cambios de método en POST, y
nunca intenta saltarse CAPTCHAs ni protecciones anti-bot.

`portus mcp` sirve un servidor MCP por stdio con seis herramientas de solo lectura
(`readOnlyHint: true`, `destructiveHint: false`): `portus_search_places`, `portus_sea_state`,
`portus_daily_forecast`, `portus_hourly_waves`, `portus_list_stations` y
`portus_station_observation`. Un agente lo arranca en local con
`{"command": "portus", "args": ["mcp"]}`.

## Límites y fuente de datos

- Usa los endpoints públicos JSON de Puertos del Estado (`https://portus.puertos.es/portussvr/api` y
  `https://movil.puertos.es/simo`), que no cuentan con un contrato de API versionada estable y
  pueden cambiar sin aviso. `PORTUS_BASE_URL` y `PORTUS_SIMO_BASE_URL` están restringidos a hosts
  loopback (`localhost`, `127.0.0.1`, `::1`) sin credenciales, únicamente para pruebas locales.
- **Convenciones de viento y nivel del mar**: la dirección del viento en SIMO (`wind_dir_convention`)
  se etiqueta explícitamente como cruda de SIMO (en vivo difiere 180° respecto a la dirección de
  procedencia de las estaciones Portus) sin rotar ángulos silenciosamente. El nivel del mar de SIMO
  y el de mareógrafos (`station`) usan referencias verticales distintas y se marcan como no
  comparables directamente.
- **Horas UTC y predicción futura**: las previsiones diarias, mareas y series horarias se emiten en
  UTC explícito para no mezclar días UTC con husos peninsulares/canarios ni invertir la hora
  repetida de cambio horario. `hourly` filtra horas pasadas y análisis por defecto (`--all` /
  `include_past: true` para ver toda la corrida).
- **Datos ausentes y códigos de salida**: nunca fabrica ceros ante `"None"`, `null` o vacío ni
  trata un `estado` ausente o `null` como `0` (activa); solo omite segundas mareas ausentes con el
  marcador esperado (`date: "0"` o vacío sin nivel) y falla con salida `1` ante mareas o marcas
  temporales ilegibles, `modelo` vacío o inválido en previsión horaria, catálogos vacíos (`[]`) o
  `GENERAL_ERROR` de SIMO. Descarta lecturas con `averia: true` o `factor <= 0`, separa coordenadas
  de estación de las lecturas reales y devuelve salida `3` estrictamente ante ausencia afirmativa o
  ambigüedad (catálogo cargado sin coincidencia, estación inactiva con `datos: []` o sin lecturas
  útiles, o corrida horaria sin horas futuras; un HTTP `404` o `500` de Portus/SIMO se mantiene en
  salida `1`).
- Ante errores transitorios `5xx`/red reintenta como máximo una vez respetando `Retry-After` en 503
  cuando cabe en el presupuesto; ante `403` o `429` clasifica en cabeceras y se detiene sin
  reintentar.
- Los datos proceden de Puertos del Estado (Ministerio de Transportes y Movilidad Sostenible).

## Solapes

No hay otro servidor de Puertos del Estado, estado del mar, mareas ni boyas oceanográficas en
`packages/`.

## Al mover `upstream/`

`upstream/` tiene portus-cli en el último commit revisado. Lo que instala cada persona lo decide su
README, así que fusionar una PR que mueve `upstream/` no cambia nada para quien la usa. Al revisar
un bump de Dependabot, comprueba que `listTools()` y `handleToolCall()` en `internal/mcp/server.go`,
junto con los métodos y hosts en `internal/portus/client.go`, mantienen solo consultas de solo
lectura y que `go.mod` sigue sin dependencias inesperadas.
