# aena-cli

[aena-cli](https://github.com/AbrahamCete/aena-cli), de AbrahamCete (MIT): consulta en tiempo real
de los 50 aeropuertos de la red AENA en España y sus vuelos visibles desde la terminal a partir de
Infovuelos (`www.aena.es`), con salida JSON y códigos de salida estables. Incluye listado y búsqueda
de aeropuertos con zona horaria IANA oficial (`airports`), paneles de salidas (`departures`) y
llegadas (`arrivals`), búsqueda de vuelo con normalización de alias IATA/OACI, ceros a la izquierda
y sufijos (`flight`), instantánea operativa de la ventana móvil (`status`) y servidor MCP (`mcp`).
Produce binarios autónomos de Go (`CGO_ENABLED=0`) sin dependencias externas de Go para Linux, macOS
y Windows (enlazado estático en Linux; bibliotecas estándar del SO en macOS/Windows); para usarlo en
local, sigue su README.

No necesita cuenta ni clave de API y no guarda sesiones, cookies ni ficheros en la máquina. Solo lee
mediante peticiones HTTP `GET`: ninguna orden modifica nada. Tampoco instala servicios en segundo
plano ni abre navegadores, bloquea redirecciones que cambien de esquema, host o puerto, y nunca
intenta saltarse CAPTCHAs ni protecciones anti-bot.

`aena mcp` sirve un servidor MCP por stdio con cinco herramientas de solo lectura
(`readOnlyHint: true`, `destructiveHint: false`): `aena_list_airports`, `aena_departures`,
`aena_arrivals`, `aena_flight` y `aena_airport_status`. Un agente lo arranca en local con
`{"command": "aena", "args": ["mcp"]}`.

## Límites y fuente de datos

- Usa los endpoints públicos JSON sin autenticación de AENA Infovuelos en `https://www.aena.es`
  (`AENA_InfoAeropuertos` y `AENA_ConsultarVuelos`). `AENA_BASE_URL` está restringido a `localhost`
  ASCII o IPs loopback (`127.0.0.1`, `[::1]`) sin credenciales, query, fragmento ni puerto vacío,
  únicamente para pruebas locales.
- **Ventana móvil (no es un archivo diario completo)**: AENA Infovuelos publica una ventana móvil
  desde ~2 horas antes de la consulta hasta ~14 días vista. Las respuestas informan explícitamente
  `coverage: "rolling_window_snapshot"`, `counting_unit: "marketing_flight_codes"`, `retrieved_at` y
  un aviso de ventana móvil; las fechas fuera de horizonte sin vuelos devuelven código `3`
  (`not_found`) en lugar de un total diario vacío.
- Hoy y mañana consultan el panel compacto de dos días (`dosDias=si`); `--all-days` o fechas
  anteriores a hoy o posteriores a mañana consultan la programación completa (~14 días, con límite
  seguro de 64 MiB descomprimidos para cubrir Madrid-Barajas).
- AENA devuelve una fila por código comercial de vuelo (los códigos compartidos aparecen separados)
  y en ocasiones duplica una misma clave comercial: la CLI reconcilia esas filas duplicadas antes de
  filtrar o agregar (`duplicates_reconciled`), señalando estimaciones contradictorias
  (`conflicting_estimates`), y recupera de forma conservadora alias IATA de `codigosCompania` cuando
  coinciden con el OACI de la fila (`airline_iata_source`).
- Las fechas y horas se emiten en RFC 3339 en la zona horaria IANA oficial de cada aeropuerto:
  `Atlantic/Canary` para los 8 aeropuertos de Canarias (prefijo OACI `GC`) y `Europe/Madrid` para
  Península, Baleares, Ceuta y Melilla (`LE`/`GE`). Rechaza horas inexistentes de cambio de hora y
  omite `delay_minutes` en horas repetidas de cambio de otoño (`ambiguous_local_time`).
- Limpia centinelas `"null"`, omite `estimated_at`/`delay_minutes` cuando faltan, separa en `status`
  los vuelos activos con retraso medido `>= 15m` (`delayed_15m_count`, excluyendo cancelados y
  desviados) del estado `RET` (`reported_delayed_status_count`), y conserva `raw_status` con
  `status: "unknown"` (`known_status: false`) ante códigos no mapeados.
- Ante errores transitorios `5xx`/red reintenta como máximo una vez respetando `Retry-After` en 503
  cuando cabe en el presupuesto; ante `403` o `429` clasifica en cabeceras y se detiene sin
  reintentar.
- Los datos proceden de AENA (`www.aena.es`).

## Solapes

No se ha encontrado otro servidor ni CLI de AENA o información de vuelos en `packages/` ni en
`clis/`.

## Al mover `upstream/`

`upstream/` tiene aena-cli en el último commit revisado. Lo que instala cada persona lo decide su
README, así que fusionar una PR que mueve `upstream/` no cambia nada para quien la usa. Al revisar
un bump de Dependabot, comprueba que `listTools()` y `handleToolCall()` en `internal/mcp/server.go`,
junto con los métodos y el host en `internal/aena/client.go`, mantienen solo consultas de solo
lectura y que `go.mod` sigue sin dependencias inesperadas.
