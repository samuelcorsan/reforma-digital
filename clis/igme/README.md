# igme-cli

[igme-cli](https://github.com/AbrahamCete/igme-cli), de AbrahamCete (código MIT): consulta las bases
geológicas y mineras públicas del **IGME-CSIC** vía ArcGIS MapServer REST en `mapas.igme.es`. Los
datos se rigen por la [Licencia Genérica de Uso del IGME](https://info.igme.es/media/ayuda/LicUsoIGME_GENERICA.pdf)
(reutilización comercial/no comercial con atribución `©CN Instituto Geológico y Minero de España (IGME)`,
sin desnaturalizar el sentido, manteniendo créditos de autor/compilador o actualización si constan y
excepciones por conjunto; `retrieved_at` es fecha de consulta). Ofrece JSON por defecto para datos y
versión (ayuda en texto plano), `--human` saneado y códigos estables (`0` éxito, `1` red/TLS/upstream,
`2` validación, `3` reservado). Incluye `lig`, `mines`, `waters`, `faults`, `thermal`, `boreholes`,
`layers` y `mcp`, en binarios Go (`CGO_ENABLED=0`) sin dependencias externas.

No requiere cuenta ni clave de API y no guarda sesiones, cookies ni ficheros locales. Solo lee con
HTTP `GET`: ninguna orden modifica nada. No instala servicios ni abre navegadores, exige mismo
origen, ruta escapada exacta y parámetros en redirecciones, nunca desactiva TLS (`InsecureSkipVerify`)
ni reintenta fallos permanentes de certificado.

`igme mcp` sirve un servidor MCP por stdio con seis herramientas de solo lectura (`readOnlyHint: true`,
`destructiveHint: false`): `igme_nearby_lig`, `igme_search_mines`, `igme_nearby_waters`,
`igme_nearby_faults`, `igme_search_thermal_waters` e `igme_nearby_boreholes`, lanzable con
`{"command": "igme", "args": ["mcp"]}`.

## Límites y fuente de datos

- Consulta únicamente `https://mapas.igme.es/gis/rest/services` sobre 7 capas verificadas con
  `f=json` y `outSR=4326` para esquema homogéneo y detección explícita de errores/límites ArcGIS:
  `BasesDatos/IGME_IELIG/MapServer/0` y `/1` (4.597 registros; sanea HTML y marca sitios
  confidenciales/restringidos como `location_precision: "approximate"` sin coordenadas exactas),
  `BasesDatos/IGME_BDMIN_Explotaciones/MapServer/0` (18.829 filas, deduplicadas por `Codigo_roca`),
  `BasesDatos/IGME_PuntosAgua/MapServer/0` (139.699 puntos de agua), `BasesDatos/IGME_QAFI_v4/MapServer/0`
  (201 fallas activas, preservando compilador), `BasesDatos/IGME_SondeosIRYDA/MapServer/0` (2.436
  sondeos) y `Cartografia_Tematica/IGME_AguasMinerales/MapServer/0` (252 balnearios/aguas minerales).
- **Límite de transferencia y conteo**: no envía `resultRecordCount` (varias capas lo rechazan).
  Ante páginas limitadas (`exceededTransferLimit: true`) o ambiguas de 1.000 filas, consulta
  `returnCountOnly=true`, marca `complete: false` y `ranking_provisional: true` y separa el recuento
  bruto (`server_candidate_count`) del total filtrado. Omite enlaces heredados `http://info.igme.es`.
- **Red y pruebas locales**: respeta `HTTP_PROXY`/`HTTPS_PROXY` hacia `mapas.igme.es`.
  `IGME_BASE_URL` se limita a `localhost` ASCII o IPs loopback sin proxy (`Proxy: nil`), marca
  `local_test_override` en JSON y aviso visible en `--human` para comandos de datos (`layers` es un
  catálogo estático sin red) y falla en cerrado (salida 2) si se define vacío o inválido.
- Valida límites exactos de España (`lat [26, 45]`, `lon [-20, 6]`) antes de red, construye filtros
  SQL de BDMIN con listas blancas y alias verificados de provincia, nunca fabrica `(0,0)` ni ceros,
  transmite en una pasada con tope de 16 MiB, detecta errores ArcGIS en HTTP 200 y reintenta a lo
  sumo una vez solo en `503` (`Retry-After` único <= 5 s) o error transitorio de red.

## Solapes

Comprobar en `packages/` y `clis/` antes de abrir PR; en la revisión previa no constaba otro CLI ni
MCP para estas bases geológicas, mineras, hidrogeológicas o de fallas del IGME-CSIC.

## Al mover `upstream/`

`upstream/` fija el último commit revisado de igme-cli. En cada bump, verifica que `listTools()`,
`handleToolCall()` (`internal/mcp/server.go`) e `internal/igme/client.go` son de solo lectura y que
`go.mod` sigue sin dependencias externas.
