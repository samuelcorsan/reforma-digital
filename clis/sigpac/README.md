# sigpac-cli

[sigpac-cli](https://github.com/AbrahamCete/sigpac-cli), de AbrahamCete (MIT): cliente en Go para
el servicio público **OGC API Features** del **SIGPAC** (_Sistema de Información Geográfica de
Parcelas Agrícolas_, FEGA / MAPA, `https://sigpac-hubcloud.es/ogcapi`, licencia **CC-BY 4.0**).
Consulta ~71,14 M de recintos agrícolas (`recintos`), ~17,79 M de cultivos declarados
(`cultivo_declarado`) y ~4,08 M de elementos del paisaje (`elementos_paisaje_area`,
`elementos_paisaje_linea`, `elementos_paisaje_punto`) con salida JSON por defecto (`--human`
sanitizado para terminal, `help` en texto plano y `mcp` por JSON-RPC 2.0 en stdio) y códigos de
salida estables (`0`, `1`, `2`, `3`). Compila binarios autónomos (`CGO_ENABLED=0`, Go 1.24, cero
dependencias externas) para Linux, macOS y Windows; sigue su `README.md` para instalación local.

No requiere clave de API, cuenta ni navegador, no guarda estado ni ficheros y solo ejecuta peticiones
HTTP `GET` públicas de solo lectura. Bloquea redirecciones fuera del mismo origen o que alteren
la ruta o los filtros de consulta, aplica tope de 16 MiB descomprimidos, no reintenta ante
`403`/`429`/`500`/`502`/`504` y limita los reintentos transitorios (`503`/red) a uno respetando `Retry-After <= 5 s`.

`sigpac mcp` expone un servidor MCP por stdio estrictamente de solo lectura (`readOnlyHint: true`,
`destructiveHint: false`, `idempotentHint: true`, `openWorldHint: true`) con cinco herramientas:
`sigpac_list_collections`, `sigpac_find_parcels`, `sigpac_find_crops`, `sigpac_find_landscape` y
`sigpac_count_features`. Un agente local lo inicia con `{"command": "sigpac", "args": ["mcp"]}`.

## Límites y fuente de datos

- **Fuente y licencia**: FEGA / MAPA (`https://sigpac-hubcloud.es/ogcapi/collections?f=json` y
  `/collections/{layer}/items?f=json`), datos bajo **CC-BY 4.0**. El servicio upstream publica
  actualmente la versión OpenAPI `0.21.0` y puede ajustar campos sin aviso.
- **Protecciones espaciales y de rendimiento**: nunca emite filtros CQL compuestos (`provincia AND
municipio`, que agotan tiempo de espera en origen). Valida coordenadas en España (`lat [26, 45]`,
  `lon [-20, 6]`, con aviso si lat/lon están invertidas), limita el radio a `1..1000 m` (por defecto
  `100 m`) y acota `--bbox` CRS84 a `0,05° × 0,05°`. El conteo por provincia (`--province 1..52`)
  es rápido en `recintos` y paisaje, pero en `cultivo_declarado` puede agotar tiempo en origen
  (se recomienda usar `--bbox` o `--lat/--lon`).
- **Normalización honesta**: omite por defecto las matrices crudas de polígonos (expone tipo,
  centroide ponderado con resta de huecos y caja envolvente; `--include-geometry` es solo JSON),
  conserva `number_matched`, `number_returned` y atributos nulos sin fabricar ceros y advierte ante truncado o muestreo.
- **Red y pruebas locales**: respeta `HTTP_PROXY`/`HTTPS_PROXY` hacia el origen oficial.
  `SIGPAC_BASE_URL` está restringido a hosts loopback (`localhost`, `127.0.0.1`, `[::1]`) sin proxy y
  con marcador exclusivo loopback; si se define vacío o con espacios falla en cerrado (código `2`).

## Solapes

No se ha encontrado otro cliente ni servidor MCP de SIGPAC OGC API Features en `packages/` ni `clis/`.

## Al mover `upstream/`

`upstream/` apunta al último commit revisado de `sigpac-cli`. Al revisar actualizaciones, verifica
que `listTools()` y `handleToolCall()` en `internal/mcp/server.go`, junto con los métodos HTTP `GET`
y el origen en `internal/sigpac/client.go`, sigan siendo exclusivamente de solo lectura y que
`go.mod` mantenga cero dependencias externas.
