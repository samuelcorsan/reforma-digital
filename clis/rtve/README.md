# rtve-cli

[rtve-cli](https://github.com/AbrahamCete/rtve-cli), de AbrahamCete (MIT): consulta del catálogo público
de **RTVE** (`www.rtve.es/api`) desde la terminal o desde agentes MCP, con salida JSON estructurada en
las órdenes de datos y `version` (texto plano en `help` y JSON-RPC 2.0 por stdio en `mcp`) y códigos
de salida estables. Incluye listado y detalle de vídeos (`videos`, `video`), descarga y parseo de
subtítulos multilingües WebVTT en español, inglés, gallego, catalán y euskera (`subtitles`), catálogo
y ficha de programas (`programs`, `program`), noticias (`news`), listado de cadenas y medios
(`channels`) y servidor MCP (`mcp`). Produce binarios autónomos de Go (`CGO_ENABLED=0`) sin
dependencias externas de Go para Linux, macOS y Windows (enlazado estático en Linux; bibliotecas
estándar del SO en macOS y Windows) con `time/tzdata` embebida; para usarlo en local, sigue su README.

No necesita cuenta ni clave de API y no guarda sesiones, cookies ni ficheros en la máquina. Solo lee
mediante peticiones HTTP `GET`: ninguna orden modifica nada. Tampoco instala servicios en segundo
plano ni abre navegadores, bloquea redirecciones que cambien de esquema, host o puerto (y en
subtítulos reaplica en cada salto de redirección la política completa de origen y ruta
`/resources/vtt/*.vtt`), impide peticiones SSRF y nunca intenta saltarse CAPTCHAs ni protecciones
anti-bot.

`rtve mcp` sirve un servidor MCP por stdio con seis herramientas de solo lectura (`readOnlyHint: true`,
`destructiveHint: false`, `idempotentHint: true`, `openWorldHint: true`): `rtve_list_videos`,
`rtve_get_video`, `rtve_get_subtitles`, `rtve_list_programs`, `rtve_list_news` y `rtve_list_channels`.
Un agente lo arranca en local con `{"command": "rtve", "args": ["mcp"]}`.

## Límites y fuente de datos

- Usa los endpoints públicos JSON sin autenticación de RTVE en `https://www.rtve.es/api/`
  (`videos.json`, `videos/{id}.json`, `videos/{id}/subtitulos`, `programas.json`,
  `programas/{id}.json`, `programas/{id}/videos.json`, `noticias.json`, `cadenas.json` y
  `medios.json`) y la descarga en el mismo origen de pistas WebVTT bajo
  `https://www.rtve.es/resources/vtt/*.vtt`. `RTVE_BASE_URL` está restringido a `localhost` ASCII o
  IPs loopback (`127.0.0.1`, `[::1]`) sin credenciales, query, fragmento ni puerto vacío (y un valor
  explícitamente vacío falla con código `2`), únicamente para pruebas locales; cuando está activo
  deshabilita proxies de entorno y restringe el marcado de red exclusivamente a direcciones loopback
  en todos los saltos.
- **Paginación específica por endpoint**: `programas.json` ignora `offset` y avanza correctamente con
  `page=N&size=S`, mientras que `videos.json`, `noticias.json` y `programas/{id}/videos.json`
  limitan `page>=3` a la página 2 y avanzan con `offset=(page-1)*size&size=S`. La CLI utiliza
  `page=N&size=S` en `programs` y `offset` en vídeos y noticias para paginar con fiabilidad, reflejando
  fielmente el total devuelto por RTVE.
- **Filtrado transparente en cliente (`--filter`)**: los endpoints públicos de RTVE ignoran parámetros
  de búsqueda como `q` o `search` en servidor. `--filter` (máximo 200 caracteres, con al menos una
  letra o dígito) filtra de forma insensible a mayúsculas y tildes únicamente en cliente y lo indica
  explícitamente en JSON y en salida `--human` (`filtered_client_side: true`,
  `filter_scope: "fetched_page"` en listados paginados o `filter_scope: "fetched_catalog"` junto a
  `fetched_count` y `total` del servidor en `channels`, más un aviso explícito).
- **Subtítulos WebVTT con límites acotados y sin invenciones**: cuando un vídeo no dispone de pistas
  en `/subtitulos` o no incluye el idioma solicitado, la CLI devuelve código `3` (`not_found`) e
  informa los idiomas disponibles sin fabricar transcripciones. `--lang all` descarga hasta **20 pistas**
  con un presupuesto agregado máximo de **16 MiB** (8 MiB por pista) y **50.000 cues por pista**; en
  modo `--human --text`, cualquier aviso de truncado se emite por `stderr` saneado para mantener la
  transcripción limpia en `stdout`. Los ficheros WebVTT malformados fallan con código `1`.
- **Validación estricta de esquemas y cardinalidad**: la decodificación JSON en streaming acota la
  cardinalidad de `page.items` antes de crecer los slices (tamaño solicitado en listados, 1 en
  detalles, 500 en catálogos, 100 en metadatos de subtítulos), verifica el identificador devuelto en
  `video <id>` y `program <id>` y clasifica respuestas malformadas como `upstream_error` (código `1`).
- **Fechas en `Europe/Madrid`**: las fechas de RTVE (`dd-MM-yyyy HH:mm:ss`) se normalizan a RFC 3339
  en `Europe/Madrid` junto al valor bruto original, rechazando horas inexistentes de cambio de hora.
- **Protecciones de red**: todas las pistas seleccionadas (dentro del tope de 20) se validan antes de
  iniciar descargas VTT y en cada salto de redirección contra la tupla exacta `(esquema, host, puerto)`
  del origen permitido y la ruta canónica `/resources/vtt/*.vtt` (sin credenciales, query, fragmentos,
  barras invertidas ni escapes prohibidos `%2f`, `%5c`, `%2e`, `%00`). Ante `403` o `429` clasifica en
  cabeceras sin reintentar; ante `503` respeta `Retry-After` acotado (<= 5 s) y reintenta como máximo
  una vez ante fallos transitorios `5xx`/red, con límite de 16 MiB descomprimidos para JSON.
- Los datos proceden de RTVE (`www.rtve.es`).

## Solapes

No se ha encontrado otro servidor MCP ni CLI de RTVE en `packages/` ni en `clis/`.

## Al mover `upstream/`

`upstream/` tiene `rtve-cli` en el último commit revisado. Lo que instala cada persona lo decide su
README, así que fusionar una PR que mueve `upstream/` no cambia nada para quien la usa. Al revisar
un bump de Dependabot, comprueba que `listTools()` y `handleToolCall()` en `internal/mcp/server.go`,
junto con los métodos, el host y `ValidateSubtitleURL()` en `internal/rtve/`, mantienen únicamente
consultas de solo lectura y protección frente a SSRF, y que `go.mod` sigue sin dependencias externas.
