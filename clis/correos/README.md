# correos-cli

[correos-cli](https://github.com/AbrahamCete/correos-cli), de AbrahamCete (MIT): seguimiento público de envíos de Correos y
Correos Express desde la terminal, con salida JSON y códigos de salida estables. Incluye `track`, `status`, `watch`
(NDJSON cuando cambia el estado, con intervalo mínimo de 30 s) y `mcp`. Es un cliente no oficial del endpoint público
sin clave `localizador.correos.es` (el mismo que consulta el localizador web de Correos). Es un binario de Go sin
dependencias externas para Linux, macOS y Windows; para usarla en local, sigue su README.

No necesita cuenta ni clave de API y no guarda sesiones, cookies ni ficheros en la máquina. Solo lee: ninguna orden
paga, reserva, envía ni modifica nada. Tampoco instala servicios en segundo plano ni abre navegadores, ni intenta
saltarse CAPTCHAs o protecciones anti-bot.

`correos mcp` sirve un servidor MCP por stdio con dos herramientas de solo lectura (`readOnlyHint: true`,
`destructiveHint: false`): `correos_track` (un envío) y `correos_track_batch` (hasta 25 envíos por llamada, con pausa
de 250 ms entre peticiones). Un agente lo arranca en local con `{"command": "correos", "args": ["mcp"]}`.

## Límites y privacidad

- El endpoint `localizador.correos.es` no está documentado como API pública estable y puede cambiar sin aviso.
  `CORREOS_BASE_URL` está restringido a hosts loopback (`localhost`, `127.0.0.1`, `::1`) solo para pruebas locales con
  servidor mock.
- Correos devuelve HTTP 200 incluso cuando el código no existe o aún no se ha escaneado (`error.codError == "3"`): la
  CLI lo separa devolviendo código de salida `3` (`not_found`) y, en MCP, `{"found": false}` sin fallar como error
  técnico. Otros `codError` distintos de `"0"` o eventos con fecha ilegible se devuelven como `upstream_error` (código
  `1`) sin descartar eventos silenciosamente.
- Los códigos de evento (`codEvento`) no reconocidos nunca se adivinan: se devuelven como `status: "unknown"` con
  `known_status: false`, conservando `raw_status_code` y `raw_status`.
- Ante errores transitorios `5xx`/red reintenta como máximo una vez; ante `403` o `429` se detiene inmediatamente sin
  reintentar. `watch` exige un intervalo mínimo de 30 s y nunca corre en segundo plano como servicio del sistema.
- La comprobación en vivo contra `localizador.correos.es` verifica el contrato real y la respuesta `codError: "3"`; los
  casos de éxito (entregado, oficina `nom_codired`, Correos Express `X*`) se prueban con fixtures anonimizadas basadas
  en capturas reales de `ha-parcel-integrations/ha-correos` (MIT).
- La traza pública de Correos no incluye ventana estimada de entrega (ETA).
- Aunque el acceso no requiere cuenta, un código de seguimiento puede considerarse dato personal; además `--raw` /
  `include_raw` devuelve el sobre original de Correos, que puede incluir `nombre_cliente`. Se recomienda usarlo en local
  y no registrar códigos de terceros en servidores compartidos sin política de retención.

## Solapes

No hay otro servidor de Correos ni Correos Express en `packages/`.

## Al mover `upstream/`

`upstream/` tiene correos-cli en el último commit revisado. Lo que instala cada persona lo decide su README, así que
fusionar una PR que mueve `upstream/` no cambia nada para quien la usa. Al revisar un bump de Dependabot, comprueba
que `listTools()` y `handleToolCall()` en `internal/mcp/server.go`, junto con los métodos y el host en
`internal/correos/client.go`, mantienen solo consultas de solo lectura y que `go.mod` sigue sin dependencias
inesperadas.
