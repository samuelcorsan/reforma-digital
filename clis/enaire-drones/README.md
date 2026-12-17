# enaire-drones-cli

[enaire-drones-cli](https://github.com/AbrahamCete/enaire-drones-cli), de AbrahamCete (MIT): consulta
en tiempo real de cinco capas oficiales de **ENAIRE Drones** en España (`servais.enaire.es` /
`drones.enaire.es`) con salida JSON por defecto en órdenes de datos y versión, texto plano en ayuda y
códigos de salida estables. Incluye comprobación espacial consolidada por coordenadas WGS84 y radio
en metros (`check`), listado y filtrado de NOTAMs publicados para UAS con estado temporal y horario
(`notams`), avisos operacionales (`avisos`), zonas geográficas restringidas (`zonas`), zonas de
protección de infraestructuras (`infra`) y servidor MCP (`mcp`). Produce binarios autónomos de Go
(`CGO_ENABLED=0`) sin dependencias externas de Go para Linux, macOS y Windows (enlazado estático en
Linux; bibliotecas estándar del SO en macOS/Windows) con `time/tzdata` incrustado; para usarlo en
local, sigue su README.

No necesita cuenta ni clave de API y no guarda sesiones, cookies ni ficheros en la máquina. Solo lee
mediante peticiones HTTP `GET`: ninguna orden modifica nada. Tampoco instala servicios en segundo
plano ni abre navegadores, bloquea redirecciones que cambien de esquema, host o puerto, y nunca
intenta saltarse CAPTCHAs ni protecciones anti-bot.

`enaire-drones mcp` sirve un servidor MCP por stdio con cinco herramientas de solo lectura
(`readOnlyHint: true`, `destructiveHint: false`, `idempotentHint: true`, `openWorldHint: true`):
`enaire_check_location`, `enaire_list_notams`, `enaire_list_avisos`, `enaire_list_zones` y
`enaire_list_infra`. Un agente lo arranca en local con
`{"command": "enaire-drones", "args": ["mcp"]}`.

## Límites y fuente de datos

- Usa cinco servicios públicos ArcGIS REST sin autenticación de ENAIRE en
  `https://servais.enaire.es/insignias/rest/services`:
  - `NOTAM/NOTAM_UAS_APP_V3/MapServer/1/query` (NOTAMs publicados de UAS, incluyendo futuros y con horario en el campo D)
  - `NSF/Drones_ZG_Aero_V3/MapServer/2/query` (Avisos operacionales: COATS, zonas peligrosas, fauna)
  - `NSF/Drones_ZG_Aero_V3/MapServer/10/query` (Zonas Geográficas de UAS restringidas)
  - `NSF/Drones_ZG_Infra_V0/MapServer/11/query` (Zonas Geográficas de protección de infraestructuras)
  - `NSF/Drones_ZG_Urbano_V0/MapServer/11/query` (Aviso general por FIR/ATZ sobre entorno urbano)
- **Carácter estrictamente informativo y cobertura explícita (no autoriza vuelos)**: `check` informa
  de las intersecciones en las cinco capas consultadas e indica explícitamente `omitted_layers`
  (CTR/ATZ de aeródromos, aeromodelismo, vuelo fotográfico RVF y espacios naturales protegidos ENP).
  Nunca afirma que un vuelo esté legalmente autorizado ni emite `has_restrictions: false` si alguna
  capa de restricciones devolvió un resultado incompleto (en ese caso emite `null` y
  `check_status: "incomplete"`). Antes de operar debe verificarse siempre el visor oficial
  `drones.enaire.es` y la normativa vigente de AESA.
- **NOTAMs publicados frente a restricciones en vigor**: los NOTAMs incluyen `temporal_status`
  (`in_window`, `in_window_schedule_unevaluated`, `future`, `expired`, `validity_unknown`), inicio y
  fin en RFC 3339 (UTC y `Europe/Madrid`, conservando milisegundos no nulos) y el horario `item_d`
  sin evaluar automáticamente. Un NOTAM futuro o un aviso informativo no equivale a una restricción
  activa en el momento actual.
- **Paginación acotada y límites de transferencia de ArcGIS (`exceededTransferLimit`)**: la capa de
  infraestructuras supera los 14.000 registros frente a un `maxRecordCount` de 4.000. Las búsquedas
  filtradas paginan determinísticamente por `OBJECTID ASC` + `resultOffset` dentro de un tope seguro
  (6 páginas). Cuando un barrido sigue siendo parcial, se informa `partial_scan: true`,
  `observed_matching` (cota inferior observada) y `exceeded_transfer_limit: true`, se omite
  `total_matching` y se evita afirmar que no existen coincidencias globales.
- **Seguridad y validación**: `ENAIRE_DRONES_BASE_URL` está restringido a `localhost` ASCII o IPs
  loopback (`127.0.0.1`, `[::1]`) sin credenciales, query, fragmento ni puerto vacío, y falla cerrado
  si la variable está definida vacía. Las coordenadas y radios se validan con gramática decimal
  exacta en base 10 (rechazando hexadecimales, guiones bajos, desbordamientos sutiles y subdesbordes
  a cero), los límites en base 10 explícita y los códigos FIR como exactamente 4 letras ASCII
  `[A-Za-z]{4}` antes de realizar E/S de red, sin interpolar nunca entrada de usuario en cláusulas
  SQL `where`.
- Valida estrictamente el contrato de respuesta ArcGIS (rechazando ausencia o `null` en `features`,
  claves ambiguas/duplicadas, filas sin `attributes` u `OBJECTID` y errores ArcGIS dentro de HTTP
  `200`), aplica un límite seguro de 32 MiB descomprimidos con validación UTF-8/JSON, preserva la
  causa original en consultas concurrentes, limpia HTML preservando comparaciones literales (`<`, `>`)
  y clasifica `403`/`429` en cabeceras sin reintentar.
- Los códigos de salida documentados son `0` (éxito, incluidas búsquedas válidas sin resultados),
  `1` (error upstream, red, cuota, respuesta malformada o error de escritura en stdout incluido
  `EPIPE`) y `2` (argumentos o configuración inválidos); el código `3` queda reservado para futuras
  búsquedas por recurso.
- Los datos proceden de ENAIRE (`servais.enaire.es` / `drones.enaire.es`). Los nombres de servicio
  versionados (`V3`, `V0`) dependen del despliegue de ENAIRE; los tests en vivo optativos
  (`ENAIRE_DRONES_LIVE=1`) permiten detectar cambios de contrato o versión de capa.

## Solapes

No se ha encontrado otro servidor ni CLI de ENAIRE Drones ni de zonas geográficas UAS en `packages/`
ni en `clis/`.

## Al mover `upstream/`

`upstream/` tiene enaire-drones-cli en el último commit revisado. Lo que instala cada persona lo
decide su README, así que fusionar una PR que mueve `upstream/` no cambia nada para quien la usa. Al
revisar un bump de Dependabot, comprueba que `listTools()` y `handleToolCall()` en
`internal/mcp/server.go`, junto con los métodos y el host en `internal/enaire/client.go`, mantienen
únicamente consultas de solo lectura y que `go.mod` sigue sin dependencias externas.
