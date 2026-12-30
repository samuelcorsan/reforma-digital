# rtve-cli

[rtve-cli](https://github.com/AbrahamCete/rtve-cli), de AbrahamCete (MIT): consulta del catálogo público
de **RTVE** (`www.rtve.es/api`) desde la terminal o desde agentes MCP, con salida JSON estructurada en
las órdenes de datos y `version` (texto plano en `help`, JSON-RPC 2.0 por stdio en `mcp`) y códigos de
salida estables. Incluye vídeos (`videos`, `video`), subtítulos multilingües WebVTT (`subtitles`:
`es`, `en`, `gl`, `ca`, `eu`), programas (`programs`, `program`), noticias (`news`), cadenas y medios
(`channels`) y servidor MCP (`mcp`). Genera binarios autónomos de Go (`CGO_ENABLED=0`) sin dependencias
externas para Linux, macOS y Windows con `time/tzdata` embebida; para usarlo en local, sigue su README.

No necesita cuenta ni clave de API ni guarda sesiones, cookies o ficheros. Solo ejecuta `GET` de solo
lectura: no modifica nada, no instala servicios ni abre navegadores, bloquea redirecciones entre
esquemas, hosts o puertos (reaplicando `/resources/vtt/*.vtt` en cada salto), impide SSRF y nunca
intenta sortear CAPTCHAs ni defensas anti-bot.

`rtve mcp` sirve seis herramientas de solo lectura (`readOnlyHint: true`, `destructiveHint: false`,
`idempotentHint: true`, `openWorldHint: true`): `rtve_list_videos`, `rtve_get_video`,
`rtve_get_subtitles`, `rtve_list_programs`, `rtve_list_news` y `rtve_list_channels`. Se arranca en local
con `{"command": "rtve", "args": ["mcp"]}`.

## Límites y fuente de datos

- **Fuente pública y pruebas locales**: consulta `https://www.rtve.es/api/` (`videos.json`,
  `videos/{id}.json`, `videos/{id}/subtitulos`, `programas.json`, `programas/{id}.json`,
  `programas/{id}/videos.json`, `noticias.json`, `cadenas.json`, `medios.json`) y WebVTT del mismo
  origen (`/resources/vtt/*.vtt`). `RTVE_BASE_URL` solo acepta `localhost` ASCII o loopback
  (`127.0.0.1`, `[::1]`) sin credenciales, query ni fragmento, desactiva proxies y marca solo loopback.
- **Paginación y totales honestos**: `programas.json` usa `page=N&size=S`; `videos.json`,
  `programas/{id}/videos.json` y `noticias.json` usan `offset=(page-1)*size&size=S`. En vídeos
  (`videos.json` y `programas/{id}/videos.json`), RTVE resta `offset` a `total` y `totalPages`
  (elementos/páginas restantes), mientras `noticias.json` mantiene `total` y `totalPages` globales sin
  desplazar. Con `offset > 0` en vídeos, la CLI omite `page.total`/`page.total_pages`, expone
  `upstream_remaining_total`/`upstream_remaining_pages` y emite un aviso. Valida `page.offset` y
  `page.number` devueltos (avisando si difieren) y nunca inventa totales ausentes o `null` (preserva `0`).
- **Catálogo multipágina en `channels` y `--filter`**: `channels` (`cadenas.json`, `medios.json`)
  pagina todas las páginas (`page=1..totalPages`, tope 20 páginas / 500 elementos), deduplica por ID y
  marca `partial_catalog: true` con aviso si se trunca, se estanca o falta `totalPages`. Como RTVE
  ignora búsqueda en servidor, `--filter` (<= 200 caracteres) filtra en cliente y lo marca en `warnings`.
- **Subtítulos WebVTT y red**: sin pistas o sin el `--lang` pedido devuelve código `3` (`not_found`).
  Si se omite `--lang` y falta `es`, cae a la primera pista con aviso; un VTT válido con 0 cues también
  emite aviso. Topes: 20 pistas, 16 MiB totales (8 MiB/pista) y 50.000 cues/pista (`stderr` en
  `--human --text`). Fechas `Europe/Madrid` a RFC 3339; 403/429 sin reintentos, 503 con `Retry-After <= 5 s`.

## Solapes

- `apps/ingestion/entrevistas`: ingesta entrevistas concretas de RTVE Play para el pipeline de datos del
  repositorio. En cambio, `rtve-cli` ofrece una CLI general y servidor MCP de solo lectura para consultar
  el catálogo público completo de RTVE (vídeos, programas, noticias, cadenas/medios y subtítulos WebVTT).
  No hay otra CLI general ni servidor MCP de RTVE en `packages/` ni en `clis/`.

## Al mover `upstream/`

`upstream/` tiene `rtve-cli` en el último commit revisado. Al revisar un bump de Dependabot, comprueba
que `listTools()` y `handleToolCall()` en `internal/mcp/server.go`, junto con los métodos, el host y
`ValidateSubtitleURL()` en `internal/rtve/`, mantienen únicamente consultas de solo lectura y protección
frente a SSRF, y que `go.mod` sigue sin dependencias externas.
