# bicis-cli

[bicis-cli](https://github.com/AbrahamCete/bicis-cli), de AbrahamCete (MIT): consulta en tiempo
real de la red de bicicleta compartida en España mediante feeds **GBFS v2.3 y v3.0** de 25 sistemas
del catálogo MobilityData (~2.650 estaciones en diciembre de 2026; el recuento varía por operador).
Emite JSON en las órdenes de datos y `version` (`--human` para texto saneado, `help` en texto plano
y `mcp` en JSON-RPC 2.0 por stdio) con códigos de salida estables (`0`, `1`, `2`, `3`). Incluye
catálogo local (`systems`), listado en vivo (`stations`), estado puntual (`status`), proximidad
Haversine (`nearby`), resumen agregado (`summary`) y servidor MCP (`mcp`). Genera binarios
autónomos Go (`CGO_ENABLED=0`) sin dependencias externas para Linux, macOS y Windows.

No necesita cuenta ni clave de API, no guarda cookies ni ficheros locales y solo realiza consultas
HTTP `GET` de solo lectura a feeds GBFS públicos: ninguna orden modifica datos ni inicia sesiones.
No instala servicios en segundo plano, no abre navegadores y valida las coordenadas de España con
aviso explícito si latitud y longitud parecen invertidas.

`bicis mcp` sirve un servidor MCP por stdio con cinco herramientas de solo lectura
(`readOnlyHint: true`, `destructiveHint: false`, `idempotentHint: true`, `openWorldHint: true`):
`bicis_list_systems`, `bicis_list_stations`, `bicis_station_status`, `bicis_nearby_stations` y
`bicis_system_summary`. Un agente lo arranca con `{"command": "bicis", "args": ["mcp"]}`.

## Límites y fuente de datos

- **Cobertura, clasificación y exclusión de Bicing**: embebe 25 sistemas españoles de MobilityData
  GBFS: 23 servicios públicos municipales/metropolitanos (`ambici`, `bibo`, `biciarteixo`,
  `bicicoruna`, `bicilog`, `bicimad`, `bicimislata`, `bicinrivas`, `bicipalma`, `biki`,
  `bilbaobizi`, `bizi`, `bizkaibizi`, `dbizi`, `ganxeta`, `moxsi`, `mugibike`, `nextbike-leon`,
  `roquebike`, `sevici`, `torrentbici`, `tuebici`, `valenbisi`), más `lovesharing` (red comercial
  en Canarias) y `bizkaibizi4` (feed piloto/demo excluido del `nearby` sin `--system`). **Bicing
  (Barcelona) queda excluido** por solape con la issue #267; sí se incluye AMBici. Quedan fuera
  flotas privadas de patinetes, motos o coches compartidos.
- **Disponibilidad utilizable y frescura por fuente**: normaliza GBFS v2.3 y v3.0 seleccionando
  campos según la versión declarada y sin fabricar `0` ni `false`. Los filtros `--min-bikes` y
  `--min-docks` excluyen estaciones cerradas (`is_renting`/`is_returning`/`is_installed` falsos),
  `summary` separa inventario físico y utilizable con cobertura de reporte, y `nearby` incluye
  frescura (`station_status`) por cada sistema con éxito sin mezclar TTL de descubrimiento.
- **Seguridad SSRF, aislamiento de ruta y pruebas locales**: los feeds seleccionados
  (`station_information` y `station_status`) de `gbfs.json` y cada redirección deben permanecer en
  el origen `https` verificado y en el prefijo de ruta del sistema en hosts compartidos; se
  rechazan definiciones duplicadas conflictivas. Respeta `HTTP_PROXY`/`HTTPS_PROXY` en producción.
  `BICIS_BASE_URL` admite solo hosts loopback sin credenciales, query ni fragmento; vacío falla en
  cerrado (código `2`) y desactiva proxies exigiendo conexión exclusiva a loopback.
- **Resiliencia y fuente**: tope de 16 MiB descomprimidos, límites streaming de arrays/textos,
  rechazo de UTF-8 inválido, claves duplicadas y sustitutos UTF-16 desemparejados, parada sin
  reintentos ante `403`/`429` (cancelando la petición paralela) y un reintento ante `503`/red con
  `Retry-After` acotado (<= 5 s; vacío falla en cerrado). Los datos proceden de los operadores
  PBSC, Nextbike, Cyclocity, Fifteen y Ganxeta.

## Solapes

No existe otro cliente multisistema de bicicleta compartida española en `packages/` ni `clis/`;
Bicing Barcelona se excluye por la issue #267.

## Al mover `upstream/`

`upstream/` apunta al último commit revisado de `bicis-cli`. Al actualizar, comprueba que
`listTools()`/`handleToolCall()` (`internal/mcp/server.go`), las consultas `GET` y el guardia de
origen/ruta (`internal/bicis/client.go`) siguen en solo lectura y `go.mod` sigue sin dependencias.
