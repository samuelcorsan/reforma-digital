# qedu-cli

[qedu-cli](https://github.com/AbrahamCete/qedu-cli), de AbrahamCete (MIT): consulta del portal oficial
**QEDU** (_Qué Estudiar y Dónde en la Universidad_, Ministerio de Ciencia, Innovación y Universidades,
`www.ciencia.gob.es/qedu`) para grados y másteres universitarios en España, con salida JSON en las
órdenes de datos y versión (`--human` para texto legible, `help` en texto plano y `mcp` en JSON-RPC 2.0
por stdio) y códigos de salida estables. Incluye búsqueda con filtros por comunidad autónoma, provincia,
universidad, tipo de universidad (pública o privada) y nota de corte máxima (`search`), ficha completa
de titulación con plazas, créditos ECTS, precio por crédito y notas de corte (`detail`), indicadores de
inserción laboral en la Seguridad Social 4 años tras egresar (`insertion`), comparativa por ámbito de
estudio y sexo (`compare`) y servidor MCP (`mcp`). Produce binarios autónomos de Go (`CGO_ENABLED=0`)
sin dependencias externas de Go para Linux, macOS y Windows (enlazado estático en Linux; bibliotecas
estándar del SO en macOS/Windows); para usarlo en local, sigue su README.

No necesita cuenta ni clave de API y no guarda sesiones, cookies ni ficheros en la máquina. Solo lee
información pública mediante consultas HTTP `POST` de solo lectura al buscador oficial de QEDU: ninguna
orden modifica datos ni realiza trámites. Tampoco instala servicios en segundo plano ni abre
navegadores, bloquea redirecciones que cambien de esquema, host o puerto, y nunca intenta saltarse
CAPTCHAs ni protecciones anti-bot.

`qedu mcp` sirve un servidor MCP por stdio con cuatro herramientas de solo lectura
(`readOnlyHint: true`, `destructiveHint: false`, `idempotentHint: true`, `openWorldHint: true`):
`qedu_search`, `qedu_detail`, `qedu_insertion` y `qedu_compare_field`. Un agente lo arranca en local
con `{"command": "qedu", "args": ["mcp"]}`.

## Límites y fuente de datos

- El antiguo dominio `qedu.universidades.gob.es` ya no resuelve en DNS. La CLI consulta el endpoint
  JSON interno sin autenticación del buscador oficial actual en
  `https://www.ciencia.gob.es/home/qedu/main/zona02/0` (`action=tarjeta`, `detalle`, `detalleIn`,
  `detalleAmb`). Al tratarse de un endpoint AJAX interno del portal y no de una API versionada, el
  contrato de origen puede cambiar sin aviso previo.
- `QEDU_BASE_URL` está restringido a `localhost` ASCII o IPs loopback (`127.0.0.1`, `[::1]`) sin
  credenciales, query, fragmento ni puerto vacío, únicamente para pruebas locales; si se define vacío o
  con espacios falla en cerrado (código `2`, sin red), y su transporte desactiva proxies y exige
  conexión exclusiva a direcciones loopback en todos los saltos.
- **Verificación de identidad y granularidad en inserción laboral (`insertion`)**: el endpoint
  `action=detalleIn` devuelve métricas sin confirmar el nivel ni el ámbito y opera con granularidad de
  titulación-universidad (no independiente por centro). Por ello, `insertion` y `qedu_insertion`
  resuelven primero la tupla `(cod_tit, cod_centro, cod_univ)` mediante `action=detalle`, adoptan el
  nivel (`GRADO`/`MASTER`) y código de ámbito oficiales, rechazan contradicciones explícitas de
  `--nivel` o `--ambito` (código `2` / MCP `-32602`) e informan explícitamente de esta granularidad en
  `scope_note`.
- **Paginación en cliente (`pagination_mode: "client_side"`) y cobertura de niveles**: el servidor de
  QEDU ignora el parámetro `offset` y devuelve el conjunto completo de coincidencias de la consulta
  (una captura del catálogo `GRADO + MASTER` del curso 2025-2026 contenía ~9.316 filas). `--nivel ALL`
  consulta `GRADO + MASTER` (dobles grados, dobles másteres y doctorados son niveles separados del
  portal). La CLI aplica en local el filtrado sin distinción de tildes (NFC/NFD), la ordenación y
  `--offset`/`--limit` (`--limit 0` devuelve todas las filas coincidentes tras `offset`; el máximo
  positivo es `5000`), informando siempre `upstream_total` y `total_matching`.
- **Sin ceros inventados, horizonte de 4 años y terminología precisa**: los importes y porcentajes en
  formato español (`"13,34"`, `"12,62 €"`, `"41 826,33 €"`, `"94,92%"`, `"0%"`) se validan y convierten
  a campos numéricos conservando el texto original (`*_raw`). Cuando el dato no está disponible
  (`"N/D"`, `"N/A"`, `"NC"`, `"-"`, vacío) o llega mal formado, la clave numérica se omite del objeto
  JSON (no se emite como `null` ni se fabrica `0.0`) y se conserva el valor bruto no vacío en `*_raw`
  (con aviso en `warnings` si estaba mal formado), mientras que un `"0%"` real se mantiene como `0`.
  Las estadísticas de inserción laboral de QEDU corresponden a egresados **4 años tras egresar** y el
  campo `baseMedia` se presenta explícitamente como **base media de cotización** anual a la Seguridad
  Social (EUR/año), nunca como «salario medio».
- Cuando una titulación o ámbito carece de estadísticas de inserción laboral, QEDU devuelve JSON `""`
  (o `[]` en `compare`), que la CLI clasifica con código de salida `3` (`not_found`). Respuestas HTTP
  200 con forma incompatible (por ejemplo `[null]`, `[{}]`, `{"error":"maintenance"}` o claves
  duplicadas) se rechazan como error de origen (código `1`). Ante identificadores inexistentes en
  `action=detalle`, el servidor de QEDU devuelve HTTP `500` (código de salida `1`).
- Aplica límite de respuesta descomprimida de 16 MiB, decodificación en flujo acotada por número de
  filas (25.000 en búsqueda, 100 en comparativa), valida UTF-8 y JSON estricto sin sustitutos UTF-16
  desemparejados, reintenta como máximo una vez ante errores transitorios `5xx`/red respetando un
  único `Retry-After` válido y acotado en `503`, y se detiene sin reintentar ante `403` o `429`.
- Los datos proceden del Ministerio de Ciencia, Innovación y Universidades (`www.ciencia.gob.es/qedu`).

## Solapes

No se ha encontrado otro servidor ni CLI de QEDU, titulaciones universitarias o notas de corte en
`packages/` ni en `clis/`.

## Al mover `upstream/`

`upstream/` tiene qedu-cli en el último commit revisado. Lo que instala cada persona lo decide su
README, así que fusionar una PR que mueve `upstream/` no cambia nada para quien la usa. Al revisar un
bump de Dependabot, comprueba que `listTools()` y `handleToolCall()` en `internal/mcp/server.go`,
junto con los métodos y el host en `internal/qedu/client.go`, mantienen únicamente consultas de solo
lectura y que `go.mod` sigue sin dependencias inesperadas.
