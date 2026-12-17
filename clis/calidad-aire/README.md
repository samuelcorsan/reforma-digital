# calidad-aire-cli

[calidad-aire-cli](https://github.com/AbrahamCete/calidad-aire-cli), de AbrahamCete (MIT): consulta
en tiempo real de la red nacional de calidad del aire del MITECO en España (estaciones de medición y
lecturas horarias de `NO2`, `O3`, `PM10`, `PM2.5` y `SO2`) a partir del servicio oficial OGC
GeoServer WFS 2.0.0 (`gis.miteco.gob.es`), con salida JSON para los comandos de datos y versión, y
códigos de salida estables (`0/1/2/3`). Incluye listado y filtrado de estaciones por texto, municipio
o comunidad autónoma (`stations`), detalle de estación con sus últimas lecturas horarias disponibles
(`station`), consulta de últimas lecturas horarias por contaminante (`readings`), búsqueda de
estaciones más cercanas por coordenadas WGS84 mediante distancia Haversine en precisión completa
(`nearest`), catálogo de contaminantes soportados (`pollutants`) y servidor MCP (`mcp`). Produce
binarios autónomos de Go (`CGO_ENABLED=0`) sin dependencias externas de Go para Linux, macOS y
Windows (enlazado estático en Linux; bibliotecas estándar del SO en macOS/Windows); para usarlo en
local, sigue su README.

No necesita cuenta ni clave de API y no guarda sesiones, cookies ni ficheros en la máquina. Solo lee
mediante peticiones HTTP `GET`: ninguna orden modifica nada. Tampoco instala servicios en segundo
plano ni abre navegadores, bloquea redirecciones que cambien de esquema, host o puerto, y nunca
desactiva la verificación TLS (`InsecureSkipVerify`) ni intenta saltarse protecciones anti-bot.

`calidad-aire mcp` sirve un servidor MCP por stdio con cinco herramientas de solo lectura
(`readOnlyHint: true`, `destructiveHint: false`): `aire_list_stations`, `aire_station_detail`,
`aire_latest_readings`, `aire_nearest_stations` y `aire_list_pollutants`. Un agente lo arranca en
local con `{"command": "calidad-aire", "args": ["mcp"]}`.

## Límites y fuente de datos

- Usa únicamente el servicio público OGC GeoServer WFS 2.0.0 sin autenticación del MITECO en
  `https://gis.miteco.gob.es/geoserver/evaluacionambiental/ows` (`ca_red_estaciones` y
  `ca_vestacion_lecturas_horarias_{NO2,O3,PM10,PM25,SO2}` con `outputFormat=application/json`,
  `srsName=EPSG:4326` y `sortBy=fecha D`) mediante verificación TLS estándar. `CALIDAD_AIRE_BASE_URL`
  está restringido a `localhost` ASCII o IPs loopback (`127.0.0.0/8`, `[::1]`, `[::ffff:127.0.0.1]`)
  sin credenciales, query, fragmento ni puerto vacío, desactiva proxies en cada salto y exige destino
  de marcado loopback; si la variable existe vacía falla con código `2` sin red.
- **Solo WFS documentado y sin bandas ICA fabricadas**: la herramienta no llama al backend web
  separado y no documentado `backend.ica.miteco.es` (que en pruebas locales el 2026-12-17 presentó un
  fallo de validación de cadena de certificado) ni inventa clasificaciones ICA; devuelve de forma
  transparente los campos `wfs_legend` y `wfs_situation_code` emitidos por GeoServer.
- **Higiene de datos, procedencia y verificación de respuestas**: elimina artefactos binarios de
  GeoServer (`gdb_geomattr_data: "[B@..."`), completa con ceros a la izquierda los códigos nacionales
  numéricos (`1022001` a `01022001`), valida que las filas devueltas en consultas filtradas coincidan
  con el contaminante y la estación solicitados, avisa cuando las coordenadas de lectura difieren en
  más de 500 m respecto a sus atributos o al catálogo, y deriva provincia, comunidad autónoma y zona
  horaria IANA (`Atlantic/Canary` para provincias INE `35` y `38`; `Europe/Madrid` para el resto) a
  partir del prefijo oficial INE de 2 dígitos de `cod_nacional`.
- Para códigos exactos de estación (europeo o nacional de 8 dígitos) que existan en lecturas pero no
  figuren en `ca_red_estaciones`, `readings --station` realiza una consulta directa acotada y segura
  mediante CQL indicando la ausencia de metadatos del catálogo.
- Las fechas de lectura validan estrictamente el desplazamiento RFC 3339 (`00..23` h, `00..59` min),
  preservan fracciones de segundo no nulas, usan `fecha` (`YYYY/MM/DD HH:MM:SS` UTC) como respaldo y
  se emiten en UTC (`measured_at_utc`) y en la zona horaria IANA de la estación (`measured_at_local`).
- Los filtros `CQL_FILTER` enviados a GeoServer solo aceptan códigos de estación validados mediante
  lista blanca estricta (`[A-Za-z0-9_-]`) o enteros positivos y comillas escapadas sin caracteres de
  control Unicode, impidiendo inyección CQL. Los informes XML `ExceptionReport` de GeoServer se
  analizan y acotan en tamaño sin volcar XML crudo.
- Limita las respuestas descomprimidas a 16 MiB, reintenta como máximo una vez ante errores
  transitorios `5xx`/red respetando `Retry-After` en 503 dentro del presupuesto, y se detiene sin
  reintentar ante `403` o `429` (cancelando consultas hermanas en `station`).
- Los datos proceden del Ministerio para la Transición Ecológica y el Reto Demográfico — MITECO
  (`gis.miteco.gob.es`).

## Solapes

No se ha encontrado otro servidor ni CLI nacional de calidad del aire del MITECO en `packages/` ni
en `clis/`.

## Al mover `upstream/`

`upstream/` tiene calidad-aire-cli en el último commit revisado. Lo que instala cada persona lo
decide su README, así que fusionar una PR que mueve `upstream/` no cambia nada para quien la usa.
Al revisar un bump de Dependabot, comprueba que `listTools()` y `handleToolCall()` en
`internal/mcp/server.go`, junto con los métodos y el host en `internal/aire/client.go`, mantienen
solo consultas de solo lectura y que `go.mod` sigue sin dependencias externas.
