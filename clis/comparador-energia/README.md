# comparador-energia-cli

[comparador-energia-cli](https://github.com/AbrahamCete/comparador-energia-cli), de AbrahamCete (MIT):
consulta del **Comparador de Ofertas de Energía de la CNMC** (`comparador.cnmc.gob.es`), con salida
JSON en las órdenes de datos y versión (`--human` para texto sanitizado, `help` en texto plano y `mcp`
en JSON-RPC 2.0 por stdio) y códigos de salida estables (`0`, `1`, `2`, `3`). Incluye comparativa de
tarifas de electricidad 2.0TD y PVPC (`electricity`), comparativa de gas natural RL.1–RL.3 y TUR
(`gas`, hasta 50 000 kWh/año), catálogo oficial de ofertas activas (`offers`), parámetros regulatorios
(`params`), última fecha de precios PVPC (`pvpc-date`), provincias (`provinces`) y servidor MCP (`mcp`).
Genera binarios autónomos de Go (`CGO_ENABLED=0`, sin dependencias externas) para Linux, macOS y
Windows; para instalarlo en local, sigue su README.

No necesita cuenta ni clave de API y no guarda sesiones, cookies ni ficheros locales. Solo realiza
peticiones HTTP `GET` de solo lectura: ninguna orden contrata, modifica datos ni realiza trámites.
Bloquea redirecciones que cambien de esquema, host o puerto, y nunca intenta eludir protecciones
anti-bot ni CAPTCHAs.

`comparador-energia mcp` ejecuta un servidor MCP por stdio con seis herramientas de solo lectura
(`readOnlyHint: true`, `destructiveHint: false`, `idempotentHint: true`, `openWorldHint: true`):
`energia_compare_electricity`, `energia_compare_gas`, `energia_list_offers`, `energia_list_params`,
`energia_pvpc_latest_date` y `energia_list_provinces`. Un agente lo arranca en local con
`{"command": "comparador-energia", "args": ["mcp"]}`.

## Límites y fuente de datos

- **Endpoints OpenAPI y web públicos**: `offers` (`/api/APIPublica/ofertas`) y `params`
  (`/api/APIPublica/parametros`) usan la API OpenAPI 3.0.1 (`/api/v3/api-docs`), donde la CNMC declara
  licencia **CC BY-SA 4.0**. `electricity`, `gas`, `pvpc-date` y `provinces` consultan endpoints JSON
  públicos sin autenticación bajo `/api/publico/*` del comparador web oficial (no versionados en OpenAPI;
  sujetos al aviso legal del portal de la CNMC y a posibles cambios sin aviso previo).
- **Sin datos inventados ni rankings mezclados**: `/api/APIPublica/ofertas` omite `company`/`brand`
  cuando llegan `null`. En `params`, `value_raw` conserva la cadena literal de origen y `value_numeric`
  solo se rellena si es un número válido (incluida coma española). En `electricity`, las referencias
  históricas de PVPC se separan de las ofertas prospectivas en `historical_references`, y el reparto
  2.0TD por defecto replica en enteros el formulario de la CNMC (P2=24,6%, P3=46,8%, P1=resto).
- **Red, proxy y pruebas locales**: respeta `HTTPS_PROXY`/`HTTP_PROXY` en consultas normales a la
  CNMC. `COMPARADOR_ENERGIA_BASE_URL` está restringido a `localhost` ASCII o IPs loopback
  (`127.0.0.1`, `[::1]`) sin credenciales, query ni fragmento; definido vacío falla en cerrado (código
  `2`), desactiva proxies, exige conexiones loopback y marca `source.transport` sin exponer la URL.
- **Límites de transporte y MCP**: tope de 16 MiB descomprimidos con límites de filas antes de decodificar,
  validación estricta de UTF-8/JSON sin alias de caja ni claves duplicadas, cero reintentos ante
  `403`/`429` o fallos TLS y como máximo un reintento acotado ante `500`/`502`/`503` (`Retry-After <= 5s`)
  /`504` o fallos transitorios de red. MCP acota entrada (10 MiB), salida (2 MiB), cola e IDs.
- **Atribución**: Comisión Nacional de los Mercados y la Competencia (CNMC), Comparador de Ofertas de
  Energía (`https://comparador.cnmc.gob.es`). CC BY-SA 4.0 documentada en `/api/v3/api-docs` para `/APIPublica/*`.

## Solapes

No se ha encontrado otro CLI ni servidor MCP del Comparador de Ofertas de Energía de la CNMC en
`packages/` ni en `clis/`.

## Al mover `upstream/`

Al revisar un bump en `upstream/`, comprueba que `listTools()` y `handleToolCall()` en
`internal/mcp/server.go`, junto con `DefaultBaseURL` y los métodos `GET` en `internal/cnmc/client.go`,
mantienen únicamente consultas de solo lectura y que `go.mod` sigue sin dependencias externas.
