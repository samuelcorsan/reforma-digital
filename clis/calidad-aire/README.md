# calidad-aire-cli

[calidad-aire-cli](https://github.com/AbrahamCete/calidad-aire-cli), de AbrahamCete (MIT): consulta
de la red nacional de calidad del aire del MITECO en España (estaciones de medición y últimas
lecturas horarias publicadas de `NO2`, `O3`, `PM10`, `PM2.5` y `SO2`) a partir del servicio oficial
OGC GeoServer WFS 2.0.0 (`gis.miteco.gob.es`), con salida JSON por defecto para los comandos de
datos y versión, y códigos de salida estables (`0/1/2/3`). Incluye listado y filtrado de estaciones
(`stations`), detalle de estación con sus últimas lecturas horarias publicadas (`station`), últimas
lecturas horarias por contaminante (`readings`), búsqueda de estaciones más cercanas por coordenadas
WGS84 con distancia Haversine en precisión completa (`nearest`), catálogo de contaminantes
(`pollutants`) y servidor MCP (`mcp`). Produce binarios autónomos de Go (`CGO_ENABLED=0`) sin
dependencias externas para Linux, macOS y Windows; para usarlo en local, sigue su README.

No necesita cuenta ni clave de API y no guarda sesiones, cookies ni ficheros en la máquina. Solo lee
mediante peticiones HTTP `GET`: ninguna orden modifica nada. Tampoco instala servicios en segundo
plano ni abre navegadores, bloquea redirecciones con cambio de esquema, host o puerto, y nunca
desactiva la verificación TLS (`InsecureSkipVerify`) ni intenta saltarse protecciones anti-bot.

`calidad-aire mcp` sirve un servidor MCP por stdio con cinco herramientas de solo lectura
(`readOnlyHint: true`, `destructiveHint: false`): `aire_list_stations`, `aire_station_detail`,
`aire_latest_readings`, `aire_nearest_stations` y `aire_list_pollutants`. Un agente lo arranca en
local con `{"command": "calidad-aire", "args": ["mcp"]}`.

## Límites y fuente de datos

- Usa únicamente el servicio público OGC GeoServer WFS 2.0.0 del MITECO en
  `https://gis.miteco.gob.es/geoserver/evaluacionambiental/ows` (`ca_red_estaciones` y
  `ca_vestacion_lecturas_horarias_{NO2,O3,PM10,PM25,SO2}`) con verificación TLS estándar. No consulta
  el backend web no documentado `backend.ica.miteco.es` ni inventa bandas ICA; devuelve los campos
  `wfs_legend` y `wfs_situation_code` de GeoServer y los omite con aviso explícito cuando `dato` es
  `null`. `CALIDAD_AIRE_BASE_URL` está restringido a `localhost` ASCII o IPs loopback sin proxy ni
  credenciales.
- **Validación estricta de marcas horarias y frescura**: cada lectura exige `fecha_date` con
  desplazamiento RFC 3339 explícito (`Z` o `±HH:MM` válido); si `fecha_date` falta o carece de
  desplazamiento devuelve error sin asumir UTC ni usar `fecha` como respaldo, y comprueba la
  coherencia con `fecha` cuando está presente. Cada lectura incluye `age_hours` y `stale` (`true` si
  supera 6 horas), con aviso explícito en `station` y `readings` cuando las últimas lecturas están
  desactualizadas.
- **Higiene de datos y zona horaria INE**: descarta concentraciones negativas (`dato < 0`) con aviso
  (o error si todas las filas son inválidas), elimina artefactos `[B@...` de GeoServer, completa
  `cod_nacional` a 8 dígitos y avisa si las coordenadas divergen más de 500 m. Provincia, comunidad
  autónoma y zona horaria IANA (`Atlantic/Canary` para INE `35`/`38`; `Europe/Madrid` para el resto
  de códigos INE válidos `01`–`52`) se derivan del prefijo INE de 2 dígitos de `cod_nacional`; si
  falta o no se reconoce, omite `timezone` y `measured_at_local` con aviso explícito en lugar de
  asumir `Europe/Madrid`.
- Los filtros `CQL_FILTER` usan lista blanca estricta, las respuestas se acotan a 16 MiB, los XML
  `ExceptionReport` se acotan al parsearlos y los códigos `403`/`429` fallan sin reintentos.

## Solapes

No se ha encontrado otro servidor ni CLI nacional de calidad del aire del MITECO en `packages/` ni
en `clis/`.

## Al mover `upstream/`

`upstream/` tiene calidad-aire-cli en el último commit revisado. Lo que instala cada persona lo
decide su README, así que fusionar una PR que mueve `upstream/` no cambia nada para quien la usa.
Al revisar un bump de Dependabot, comprueba que `listTools()` y `handleToolCall()` en
`internal/mcp/server.go`, junto con `internal/aire/client.go`, mantienen solo consultas de solo
lectura y que `go.mod` sigue sin dependencias externas.
