# cnmcdata-cli

[cnmcdata-cli](https://github.com/AbrahamCete/cnmcdata-cli), de AbrahamCete (MIT):
consulta del catálogo de datos abiertos **CNMCData** de la Comisión Nacional de los Mercados y la
Competencia (`catalogodatos.cnmc.es`) mediante su API oficial CKAN v3, con salida JSON en órdenes de
datos y versión (`--human` para texto sanitizado, `help` en texto plano y `mcp` en JSON-RPC 2.0 por
stdio) y códigos de salida estables (`0`, `1`, `2`, `3`). Permite buscar conjuntos de datos
(`datasets`), consultar metadatos y recursos activos en DataStore (`dataset`), consultar filas
tabulares con filtros, ordenación y paginación (`query`), listar sectores temáticos (`groups`) y
ejecutar un servidor MCP (`mcp`). Genera binarios autónomos de Go (`CGO_ENABLED=0`, sin dependencias
externas) para Linux, macOS y Windows; para compilarlo o instalarlo en local, sigue su README.

No requiere cuenta ni clave de API y no guarda sesiones, cookies ni ficheros locales. Solo realiza
peticiones HTTP `GET` de solo lectura: ninguna orden modifica ni publica datos. Bloquea redirecciones
que cambien de origen, ruta o parámetros de consulta, y nunca elude bloqueos anti-bot ni CAPTCHAs.

`cnmcdata mcp` ejecuta un servidor MCP por stdio con cuatro herramientas de solo lectura
(`readOnlyHint: true`, `destructiveHint: false`, `idempotentHint: true`, `openWorldHint: true`):
`cnmcdata_search_datasets`, `cnmcdata_get_dataset`, `cnmcdata_query_resource` y
`cnmcdata_list_groups`. Un agente lo arranca en local con `{"command": "cnmcdata", "args": ["mcp"]}`.

## Límites y fuente de datos

- **Endpoints oficiales CKAN v3**: consulta `package_search`, `package_show`, `datastore_search`,
  `group_list?all_fields=true` y `package_list` en `https://catalogodatos.cnmc.es/api/3/action/`
  (~208 conjuntos de datos de telecomunicaciones, electricidad, gas, petróleo, ferroviario, postal y
  comercio electrónico).
- **Requisito de `User-Agent` descriptivo**: CNMCData devuelve HTTP `403` al `User-Agent` por defecto
  de Go (`Go-http-client/1.1`). El cliente envía siempre `cnmcdata-cli/0.1 (+https://github.com/AbrahamCete/cnmcdata-cli)`,
  siguiendo las indicaciones públicas de la CNMC.
- **Honestidad de fechas, orden y metadatos**: `metadata_modified` refleja la última actualización de
  metadatos en CKAN y puede ser posterior al último dato cargado en el recurso; conviene revisar
  `coverage_period`, `update_note` o consultar DataStore. `--sort` añade un desempate interno por `_id`
  (`effective_sort`) para paginar filas empatadas (aunque actualizaciones en vivo pueden mover páginas).
  Los conteos o booleanos ausentes se omiten en JSON y se muestran como desconocidos en `--human`.
- **Red, proxy y pruebas locales**: respeta `HTTPS_PROXY`/`HTTP_PROXY` en consultas normales a la
  CNMC. `CNMCDATA_BASE_URL` está restringido a `localhost` ASCII o IPs loopback (`127.0.0.1`, `[::1]`)
  sin credenciales, query ni fragmento; definido vacío falla en cerrado (código `2`), desactiva
  proxies, exige conexiones loopback y marca el origen local en JSON y `--human` sin exponer la URL.
- **Límites de transporte y MCP**: tope de 16 MiB descomprimidos, validación JSON en una pasada con
  presupuestos estructurales sin claves duplicadas ni alias de caja, presupuesto único de intentos de red
  (sin reintentos ante `403`/`429`/`500`/`502`/`504`, TLS o compresión corrupta; a lo sumo un reintento
  acotado ante `503` con `Retry-After <= 5s` o error transitorio). MCP exige `notifications/initialized`
  y aplica límites simétricos de 2 MiB por trama, cola de 8 MiB e IDs activos en todas las peticiones.
- **Licencia y atribución**: Comisión Nacional de los Mercados y la Competencia (CNMC), CNMCData
  (`https://catalogodatos.cnmc.es`), licencia **CC BY-SA 4.0**.

## Solapes

No se ha encontrado otro CLI ni servidor MCP para el portal CKAN CNMCData en `packages/` ni en `clis/`
(`comparador-energia-cli` consulta el Comparador de Ofertas de Energía en `comparador.cnmc.gob.es`, un
servicio distinto).

## Al mover `upstream/`

Al revisar un bump en `upstream/`, comprueba que `listTools()` y `handleToolCall()` en
`internal/mcp/server.go`, junto con `DefaultBaseURL` y los métodos `GET` en `internal/ckan/client.go`,
mantienen únicamente consultas de solo lectura y que `go.mod` sigue sin dependencias externas.
