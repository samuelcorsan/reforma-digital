# aena-cli

[aena-cli](https://github.com/AbrahamCete/aena-cli), de AbrahamCete (MIT): consulta en tiempo real
de los 50 aeropuertos de la red AENA en España y sus vuelos visibles en `www.aena.es`, con salida
JSON y códigos de salida estables. Incluye listado y búsqueda de aeropuertos (`airports`), paneles
de salidas (`departures`) y llegadas (`arrivals`), búsqueda de vuelo (`flight`), instantánea de la
ventana móvil (`status`) y servidor MCP (`mcp`). Genera binarios autónomos de Go (`CGO_ENABLED=0`)
sin dependencias externas; para instalarlo o usarlo en local, sigue su README.

No necesita cuenta ni clave de API y no guarda sesiones, cookies ni ficheros. Solo lee mediante
peticiones HTTP `GET`, bloquea redirecciones cross-origin/cross-scheme, no abre navegadores ni
instala servicios en segundo plano, y no intenta saltarse CAPTCHAs ni protecciones anti-bot.

`aena mcp` expone por stdio cinco herramientas de solo lectura (`readOnlyHint: true`,
`destructiveHint: false`): `aena_list_airports`, `aena_departures`, `aena_arrivals`, `aena_flight`
y `aena_airport_status`. Configuración local: `{"command": "aena", "args": ["mcp"]}`.

## Límites y fuente de datos

- Usa **endpoints internos y sin documentar** de la web de AENA (`https://www.aena.es/sites/Satellite`
  con `pagename=AENA_InfoAeropuertos` y `pagename=AENA_ConsultarVuelos`); pueden cambiar o dejar de
  responder sin aviso. `AENA_BASE_URL` solo acepta direcciones loopback para pruebas locales.
- **Ventana móvil**: Infovuelos cubre desde ~2 horas antes hasta ~14 días vista (no es un archivo
  diario completo). Las respuestas declaran `coverage: "rolling_window_snapshot"`,
  `counting_unit: "marketing_flight_codes"` y aviso de ventana móvil; las fechas fuera de horizonte
  sin vuelos devuelven código `3` (`not_found`), y si el origen devuelve `[]` se emite aviso explícito.
- **Estados y duplicados**: `estado` vacío se normaliza como `unspecified` (`known_status: false`,
  nunca como `scheduled`) y si ninguna fila incluye la clave `estado` falla con error de origen.
  Al reconciliar filas duplicadas de una misma clave comercial, los choques de estado o estimada se
  marcan explícitamente (`conflicting_statuses`, `conflicting_estimates`) y `CAN` nunca queda
  oculto tras una fila más poblada.
- **Zona horaria**: usa `Atlantic/Canary` (`GC*`) y `Europe/Madrid` (`LE*`/`GE*`) con respaldo
  explícito por IATA si falta `oaci`, rechazando aeropuertos desconocidos en lugar de asumir Madrid.
- Reintenta `5xx`/red como máximo una vez (respetando `Retry-After` acotado en `503`) y se detiene
  sin reintentar ante `403`/`429`.

## Solapes

No hay otro servidor ni CLI de AENA o información de vuelos en `packages/` ni en `clis/`.

## Al mover `upstream/`

Al revisar un bump de `upstream/`, comprueba que `listTools()` y `handleToolCall()` en
`internal/mcp/server.go`, junto con los métodos y el host en `internal/aena/client.go`, mantienen
solo consultas de solo lectura y que `go.mod` sigue sin dependencias externas.
