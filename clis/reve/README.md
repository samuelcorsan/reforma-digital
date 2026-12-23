# reve-cli

[reve-cli](https://github.com/AbrahamCete/reve-cli), de AbrahamCete (MIT): consulta de los puntos de recarga de
vehículos eléctricos en España desde la terminal a partir del Mapa REVE (MITECO / RIPREE), con salida JSON y códigos de
salida estables. Incluye estadísticas nacionales (`stats`), búsqueda por cercanía o caja (`near`, `box`), detalle con
conectores, disponibilidad OCPI y tarifas (`show`), planificador de rutas con paradas de carga (`route`), operadores
(`cpos`), catálogos (`catalog`) y servidor MCP (`mcp`). Es un binario de Go sin dependencias externas para Linux, macOS
y Windows; para usarla en local, sigue su README.

No necesita cuenta ni clave de API y no guarda sesiones, cookies ni ficheros en la máquina. Solo lee: ninguna orden
paga, reserva ni modifica nada. Tampoco instala servicios en segundo plano ni abre navegadores, bloquea redirecciones
cross-origin o downgrade HTTPS→HTTP, y nunca intenta saltarse CAPTCHAs o protecciones anti-bot.

`reve mcp` sirve un servidor MCP por stdio con seis herramientas de solo lectura (`readOnlyHint: true`,
`destructiveHint: false`): `reve_stats`, `reve_search_locations`, `reve_location_detail`, `reve_plan_route`,
`reve_list_operators` y `reve_catalogs`. Un agente lo arranca en local con `{"command": "reve", "args": ["mcp"]}`.

## Límites y fuente de datos

- Usa el endpoint público del frontend `https://www.mapareve.es/api/public/v1`, que no está documentado como API pública
  estable y puede cambiar sin aviso. `REVE_BASE_URL` está restringido a hosts loopback (`localhost`, `127.0.0.1`, `::1`)
  solo para pruebas locales con servidor mock.
- La disponibilidad en vivo (`AVAILABLE`, `CHARGING`, `OUTOFORDER`) y las tarifas dependen de cada operador OCPI; la CLI
  muestra `status_updated_at`, señala tarifas condicionadas (`conditional_price`) como cota inferior sin inventar IVA
  cuando falta, y nunca presenta disponibilidad como garantizada.
- En `stats`, si falta cualquiera de las cuatro métricas esperadas (`Operadores`, `Emplazamientos`, `Puntos de recarga`,
  `Conectores`), devuelve `upstream_error` (código `1`) en lugar de fabricar ceros. En `route`, los costes y coordenadas
  nulos se omiten en vez de convertirse en `0` o `{0, 0}`.
- En búsquedas (`near`, `box`), REVE pagina en origen antes del filtrado local por radio exacto y `--available` (sobre
  el mismo EVSE compatible); la respuesta expone `returned_count`, `page_local_filter` y `has_more_pages`.
- En `route`, las rutas entre puntos distintos (> 50 m) vacías o inviables (0 tramos, duración ≤ 0 o SoC de llegada
  negativo/por debajo del mínimo) devuelven error explícito (`no_route`, código de salida `3`) en lugar de éxito vacío.
- Ante errores transitorios `5xx`/red reintenta como máximo una vez dentro del presupuesto de tiempo; ante `403` o `429`
  clasifica en cabeceras y se detiene inmediatamente sin reintentar.
- Los datos proceden de REVE / MITECO (RIPREE) y de los operadores de recarga (CPO).

## Solapes

No hay otro servidor de REVE ni de puntos de recarga de vehículos eléctricos en `packages/`.

## Al mover `upstream/`

`upstream/` tiene reve-cli en el último commit revisado. Lo que instala cada persona lo decide su README, así que
fusionar una PR que mueve `upstream/` no cambia nada para quien la usa. Al revisar un bump de Dependabot, comprueba
que `listTools()` y `handleToolCall()` en `internal/mcp/server.go`, junto con los métodos y el host en
`internal/reve/client.go`, mantienen solo consultas de solo lectura y que `go.mod` sigue sin dependencias inesperadas.
