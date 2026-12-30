# inundabilidad-cli

[inundabilidad-cli](https://github.com/AbrahamCete/inundabilidad-cli), de AbrahamCete (MIT):
consulta las capas oficiales del MITECO de zonas inundables del SNCZI (fluviales T50, T100, T500 y
Zona de Flujo Preferente; áreas de riesgo potencial ARPSI de origen fluvial, marino o mixto; y
marinas T100/T500), Dominio Público Marítimo-Terrestre (DPMT y Servidumbre de Protección) y Censo
de Aguas de Baño 2025 vía OGC GeoServer WFS 2.0.0 (`gis.miteco.gob.es`, **CC-BY 4.0**). Ofrece
JSON por defecto para datos y versión (uso/ayuda en texto plano), `--human` saneado y códigos de
salida estables (`0` éxito, `1` red/upstream/404, `2` validación, `3` reservado sin comando activo).
Incluye `check` (7 capas), `flood` (`--hits-only`), `dpmt`, `bathing-waters` (distancia Haversine),
`layers` y servidor `mcp`. Genera binarios Go autónomos (`CGO_ENABLED=0`) sin dependencias externas
para Linux, macOS y Windows; para usarlo en local, sigue su README.

No necesita cuenta ni clave de API y no guarda sesiones, cookies ni ficheros en la máquina. Solo
lee con HTTP `GET`: ninguna orden modifica nada. Tampoco instala servicios ni abre navegadores,
exige mismo origen y parámetros WFS intactos en redirecciones, y nunca desactiva la verificación TLS
(`InsecureSkipVerify`) ni intenta saltarse protecciones anti-bot.

`inundabilidad mcp` sirve un servidor MCP por stdio con cinco herramientas de solo lectura
(`readOnlyHint: true`, `destructiveHint: false`): `inundabilidad_check_point`,
`inundabilidad_flood_layer`, `inundabilidad_check_dpmt`, `inundabilidad_nearby_bathing_waters` e
`inundabilidad_list_layers`. Un agente lo arranca en local con
`{"command": "inundabilidad", "args": ["mcp"]}`.

## Límites y fuente de datos

- Usa únicamente el servicio público OGC GeoServer WFS 2.0.0 del MITECO en
  `https://gis.miteco.gob.es/geoserver/ows` sobre 11 capas verificadas (`agua:Zi_laminas_q50`,
  `agua:Zi_laminas_q100`, `agua:Zi_laminas_q500`, `agua:ZI_Laminas_ZFP`, `agua:Zi_arpsi`,
  `costas:zim_laminas_q100`, `costas:zim_laminas_q500`, `costas:dominio_publico_maritimo_terrestre`,
  `costas:dpmt_terrenos_incluidos`, `costas:Servidumbre_Proteccion` y `agua:AguasBanio25`),
  solicitando `propertyName` sin geometrías para evitar descargas de 5–18 MB. Excluye embalses,
  calidad del aire y AEMET. Respeta `HTTP_PROXY`/`HTTPS_PROXY` hacia el MITECO;
  `INUNDABILIDAD_BASE_URL` se limita a `localhost` ASCII o IPs loopback sin proxy, marca
  `local_test_override` y falla en cerrado si está vacío.
- **Cribado informativo, no certificado legal**: las consultas WFS `bbox` (`CRS:84`) evalúan
  solapamiento por envolvente dentro de `tolerance_m` y no sustituyen el visor SNCZI, la
  Confederación Hidrográfica ni Costas. En DPMT, `dpmt_line` distingue subtipos RM, DPMT y SP
  (`line_type`) y `protection_easement` aporta polígonos complementarios (sobre todo islotes): cero
  polígonos no implica ausencia de servidumbre. `has_flood_matches` y `has_dpmt_matches` devuelven
  `null` si alguna capa está truncada o sin `numberMatched` (conservando aciertos en las listas);
  `in_*_bbox_matches` en raíz cuenta capas.
- **Censo de aguas de baño 2025**: `agua:AguasBanio25` aporta solo ubicaciones y metadatos del censo
  2025 sin calificaciones sanitarias en vivo (consúltese Náyade / Ministerio de Sanidad).
- Valida límites exactos de España (`lat [26, 45]`, `lon [-20, 6]`) antes de red, rechaza banderas
  repetidas, limpia `[B@...`, acota a 16 MiB, redacta URLs en `ExceptionReport` y reintenta a lo
  sumo una vez solo en `503` (`Retry-After` único <= 5 s) o error transitorio de red.

## Solapes

No existe otro CLI ni MCP para zonas inundables SNCZI, DPMT y aguas de baño del MITECO en
`packages/` ni en `clis/`.

## Al mover `upstream/`

`upstream/` fija el último commit revisado de inundabilidad-cli. En cada bump, verifica que
`listTools()`, `handleToolCall()` (`internal/mcp/server.go`) e `internal/miteco/client.go` son de
solo lectura y que `go.mod` sigue sin dependencias externas.
