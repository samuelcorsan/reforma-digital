# embalses-cli

[embalses-cli](https://github.com/AbrahamCete/embalses-cli), de AbrahamCete (MIT): consulta de la
reserva hídrica actual e histórica de los embalses peninsulares de España desde la terminal a partir
del Boletín Hidrológico Nacional del MITECO, con salida JSON y códigos de salida estables. Incluye
resumen peninsular o por cuenca (`summary`), las 16 cuencas hidrográficas peninsulares (`basins`),
filtrado y ordenación de los 375 embalses del boletín actual (`list`), ficha detallada con energía
hidroeléctrica almacenada en GWh siempre que el MITECO informe capacidad energética (`show`), serie
histórica semanal desde 1988 —incluyendo IDs numéricos solo históricos— (`history`), comparativa con
la misma semana de años anteriores excluyendo filas incoherentes de origen (`compare`) y servidor MCP
(`mcp`). Produce binarios autónomos de Go (`CGO_ENABLED=0`) sin dependencias externas de Go para
Linux, macOS y Windows (enlazado estático en Linux; bibliotecas estándar del SO en macOS/Windows);
para usarlo en local, sigue su README.

No necesita cuenta ni clave de API y no guarda sesiones, cookies ni ficheros en la máquina. Solo
lee: ninguna orden modifica nada. Tampoco instala servicios en segundo plano ni abre navegadores,
bloquea redirecciones cross-origin o downgrade HTTPS→HTTP, y nunca intenta saltarse CAPTCHAs ni
protecciones anti-bot.

`embalses mcp` sirve un servidor MCP por stdio con seis herramientas de solo lectura
(`readOnlyHint: true`, `destructiveHint: false`): `embalses_summary`, `embalses_list_basins`,
`embalses_list_reservoirs`, `embalses_show_reservoir`, `embalses_reservoir_history` y
`embalses_compare_years`. Un agente lo arranca en local con
`{"command": "embalses", "args": ["mcp"]}`.

## Límites y fuente de datos

- Usa los servicios públicos ArcGIS REST del Boletín Hidrológico del MITECO (`Embalses_Mapa` y
  `Embalses_Total` en `https://services-eu1.arcgis.com/RvnYk1PBUJ9rrAuT/arcgis/rest/services`).
  Cubre los 375 embalses y 16 ámbitos del boletín peninsular oficial (y permite consultar por ID
  numérico los embalses presentes solo en el archivo histórico `Embalses_Total`).
  `EMBALSES_BASE_URL` está restringido a hosts loopback (`localhost` e IPs loopback como
  `127.0.0.1` o `::1`) sin credenciales, query, fragmento ni puerto vacío, únicamente para pruebas
  locales.
- Los datos se actualizan semanalmente según la publicación oficial del boletín del MITECO; todas las
  fechas se muestran en UTC (`YYYY-MM-DD`) y los volúmenes en hm³ (energía almacenada en GWh).
- `Embalses_Total` contiene en ocasiones filas duplicadas para el mismo `(EMBALSE_ID, fecha)`: la
  CLI filtra primero la ventana solicitada, fusiona duplicados idénticos dentro de esa ventana
  (exponiendo `duplicates_merged`) y devuelve error explícito (código `1`) si dos filas del rango
  solicitado contradicen sus valores brutos.
- Nunca fabrica ceros ante campos nulos: emite la energía hidroeléctrica almacenada (`energy_*_gwh`)
  siempre que `energia_total > 0` (tanto en embalses `Hidroeléctrico` como en `Consuntivo` con
  capacidad energética, conservando los ceros reales), omite campos ausentes o centinelas con
  capacidad cero, conserva observaciones históricas con capacidad cero sin inventar porcentaje
  (`reserve_percent` omitido) y trata como error técnico (`upstream_error`, código `1`) cualquier
  `{"error": ...}` de ArcGIS con HTTP 200.
- Ante incoherencias conocidas en filas históricas de `Embalses_Total` (por ejemplo discrepancias
  volumen/porcentaje en la semana 50 de 2024), marca las filas afectadas con avisos explícitos
  (`inconsistent_source_row`, `data_quality_warnings`) y excluye los años incoherentes del cálculo
  de medias y anomalías en `compare` (`excluded_inconsistent_years`).
- Ante errores transitorios `5xx`/red reintenta como máximo una vez respetando `Retry-After` en 503
  cuando cabe en el presupuesto; ante `403` o `429` clasifica en cabeceras y se detiene sin
  reintentar.
- Los datos proceden del Ministerio para la Transición Ecológica y el Reto Demográfico (MITECO).

## Solapes

No hay otro servidor de embalses ni de reserva hídrica en `packages/`.

## Al mover `upstream/`

`upstream/` tiene embalses-cli en el último commit revisado. Lo que instala cada persona lo decide
su README, así que fusionar una PR que mueve `upstream/` no cambia nada para quien la usa. Al
revisar un bump de Dependabot, comprueba que `listTools()` y `handleToolCall()` en
`internal/mcp/server.go`, junto con los métodos y el host en `internal/embalses/client.go`,
mantienen solo consultas de solo lectura y que `go.mod` sigue sin dependencias inesperadas.
