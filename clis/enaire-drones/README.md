# enaire-drones-cli

[enaire-drones-cli](https://github.com/AbrahamCete/enaire-drones-cli), de AbrahamCete (MIT): consulta
en tiempo real de siete capas oficiales de **ENAIRE Drones** en España (`servais.enaire.es` /
`drones.enaire.es`) con salida JSON por defecto en órdenes de datos y versión, texto plano en ayuda y
códigos de salida estables (`0` éxito, `1` error upstream/red/stdout, `2` argumentos o configuración
inválidos, `3` reservado). Incluye comprobación espacial consolidada (`check`), listado de NOTAMs
publicados para UAS (`notams`), avisos operacionales (`avisos`), zonas restringidas (`zonas`), zonas
de infraestructuras (`infra`) y servidor MCP (`mcp`). Genera binarios autónomos de Go
(`CGO_ENABLED=0`) sin dependencias externas para Linux, macOS y Windows con `time/tzdata` incrustado;
para usarlo en local, sigue su README.

No requiere cuenta ni clave de API y no guarda sesiones, cookies ni ficheros. Solo ejecuta peticiones
HTTP `GET` de lectura, bloquea redirecciones que cambien de esquema, host o puerto y nunca intenta
evadir CAPTCHAs ni protecciones anti-bot. `enaire-drones mcp` expone por stdio cinco herramientas de
solo lectura (`enaire_check_location`, `enaire_list_notams`, `enaire_list_avisos`, `enaire_list_zones`
y `enaire_list_infra`) arrancables con `{"command": "enaire-drones", "args": ["mcp"]}`.

## Límites y fuente de datos

- **Aviso importante — estrictamente informativo, NUNCA garantiza que sea legal volar**: obtener
  `has_restrictions: null` o cero coincidencias en las siete capas consultadas **nunca** autoriza ni
  garantiza que sea legal volar (especialmente cerca de aeródromos, entornos urbanos, espacios
  naturales protegidos ENP, zonas de vuelo fotográfico RVF, aeromodelismo o restricciones locales).
  Mientras existan capas omitidas (`omitted_layers`: `aeromodelling`, `photographic_restriction_rvf`,
  `protected_natural_areas_enp`) o algún resultado truncado, `check` devuelve `has_restrictions: true`
  si hay coincidencia en una capa consultada o `has_restrictions: null` en caso contrario (nunca
  `false`), con `check_status` explícito (`no_matches_in_queried_layers_partial_coverage`,
  `notices_or_future_only_partial_coverage` o `incomplete`). Consulta siempre `drones.enaire.es` y AESA.
- **Revisa también `avisos`**: los avisos operacionales (que pueden incluir `PROHIBIDO VFR`, zonas
  peligrosas `D-Peligrosa`, COATS o fauna sensible) se devuelven por separado en `avisos` y **no**
  activan `has_restrictions` por sí solos; pilotos y agentes deben revisarlos siempre.
- **Siete capas ArcGIS REST consultadas** en `https://servais.enaire.es/insignias/rest/services`:
  `NOTAM/NOTAM_UAS_APP_V3/MapServer/1` (NOTAMs UAS con `temporal_status` y campo D sin evaluar),
  `NSF/Drones_ZG_Aero_V3/MapServer/1` (`ZG_EAC_FIZ`), `MapServer/2` (`avisos`), `MapServer/6`
  (`ZG_Aeródromos`), `MapServer/10` (`ZG_Restringidas`), `NSF/Drones_ZG_Infra_V0/MapServer/11`
  (infraestructuras, con paginación acotada a 6 páginas y marca `partial_scan` cuando se alcanza
  `exceededTransferLimit`) y `NSF/Drones_ZG_Urbano_V0/MapServer/11` (aviso general urbano por FIR).
- **Cobertura geográfica y validación**: las coordenadas se validan antes de realizar red contra la
  extensión FIR/UIR de España de ENAIRE (`lat [19, 45.5]`, `lon [-25, 6]`, incluyendo Península,
  Baleares, Canarias, Ceuta y Melilla). Las coordenadas fuera de cobertura o invertidas (p. ej.
  `-3.7038, 40.4168`) fallan con código `2` (y pista de intercambio) sin emitir nunca
  `has_restrictions: false`. No se interpola entrada de usuario en cláusulas SQL `where`, se valida
  estrictamente el contrato JSON de ArcGIS (límite 32 MiB) y `403`/`429` se clasifican sin reintento.
- **Variables de entorno**: `ENAIRE_DRONES_BASE_URL` solo acepta `localhost` o IPs loopback
  (`127.0.0.1`, `[::1]`) y falla cerrado si está vacía; `HTTPS_PROXY` / `HTTP_PROXY` / `NO_PROXY` se
  respetan en peticiones a `servais.enaire.es`, pero se ignoran cuando `ENAIRE_DRONES_BASE_URL` apunta
  a loopback. `ENAIRE_DRONES_LIVE=1` habilita pruebas optativas contra ENAIRE.

## Solapes

No se ha encontrado otro servidor ni CLI de ENAIRE Drones ni de zonas geográficas UAS en `packages/`
ni en `clis/`.

## Al mover `upstream/`

`upstream/` apunta a `enaire-drones-cli` en el último commit revisado; fusionar un bump no altera el
binario instalado localmente. Al revisar actualizaciones, comprueba que `listTools()` y
`handleToolCall()` en `internal/mcp/server.go`, junto con `internal/enaire/client.go`, mantienen solo
consultas de lectura y que `go.mod` sigue sin dependencias externas.
