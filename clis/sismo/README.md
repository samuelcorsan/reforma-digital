# sismo-cli

[sismo-cli](https://github.com/AbrahamCete/sismo-cli), de AbrahamCete (MIT): consulta terremotos
recientes y vigilancia sísmica en España a partir de las fuentes públicas de IGN Sismología
(`www.ign.es`), con salida JSON por defecto y códigos de salida estables. Incluye terremotos
recientes en España y alrededores, Canarias, Antártida y destacados mundiales (`recent`), búsqueda
geográfica por radio Haversine de precisión completa (`near`), vigilancia sísmica de Canarias con
enlaces a señales sísmicas (`canarias`), lectura del feed oficial GeoRSS XML de los últimos 10 días
(`feed`), consulta de detalle por identificador de evento `evid` (`event`) y servidor MCP (`mcp`).
Produce binarios autónomos de Go (`CGO_ENABLED=0`) sin dependencias externas de Go para Linux,
macOS y Windows (enlazado estático en Linux; bibliotecas estándar del SO en macOS/Windows); para
usarlo en local, sigue su README.

No necesita cuenta ni clave de API y no guarda sesiones, cookies ni ficheros en la máquina. Solo lee
mediante peticiones HTTP `GET`: ninguna orden modifica nada. Tampoco instala servicios en segundo
plano ni abre navegadores, bloquea redirecciones que cambien de esquema, host o puerto, y nunca
intenta saltarse CAPTCHAs ni protecciones anti-bot.

`sismo mcp` sirve un servidor MCP por stdio con cinco herramientas de solo lectura
(`readOnlyHint: true`, `destructiveHint: false`, `idempotentHint: true`, `openWorldHint: true`):
`sismo_recent`, `sismo_near`, `sismo_canarias`, `sismo_feed` y `sismo_event`. Un agente lo arranca
en local con `{"command": "sismo", "args": ["mcp"]}`.

## Límites y fuente de datos

- Usa dos fuentes públicas sin autenticación del Instituto Geográfico Nacional en
  `https://www.ign.es`:
  - El feed oficial GeoRSS XML de los últimos 10 días (`/ign/RssTools/sismologia.xml`).
  - El paquete público del visor sísmico (`/web/resources/sismologia/tproximos/todos_visualizadores.js`),
    que expone los conjuntos `tproximos` (España y entorno, ~30 días), `tproximos_canarias`
    (Canarias, ~90 días), `tproximos_antartida` (Antártida, ~1 año, solo UTC) y `tmundiales`
    (eventos mundiales destacados, solo UTC).
- `SISMO_BASE_URL` está restringido a `localhost` ASCII o IPs loopback (`127.0.0.1`, `[::1]`) sin
  credenciales, query, fragmento ni puerto vacío, únicamente para pruebas locales; definirla vacía
  falla en modo seguro (código `2`) y cualquier origen loopback usa transporte dedicado sin proxy y
  con marcado exclusivamente loopback.
- **Alcance honesto de la vigilancia volcánica y cobertura de Canarias**: el conjunto
  `tproximos_canarias` se conserva tal como lo publica el visor del IGN (incluye algunos eventos
  atlánticos próximos a la Península fuera del archipiélago) y refleja sismicidad registrada por la
  Red Sísmica Nacional y enlaces a señales sísmicas (`onda`); estos endpoints no publican ningún
  nivel oficial de alerta volcánica (semáforo volcánico).
- **Caché CDN y caché en proceso**: el visor JS (`todos_visualizadores.js`) está sujeto a caché CDN
  del IGN y no es una API REST versionada (el feed GeoRSS XML `feed` es el contrato más estable).
  De forma independiente a la CDN, el cliente mantiene en proceso una caché de hasta 60 segundos
  únicamente para instantáneas ya validadas (nunca cachea respuestas erróneas) y emite en
  `retrieved_at` la hora real de descarga HTTP mientras los filtros `--days` se evalúan con el reloj
  de consulta en la ventana inclusiva `[ahora - N*24h, ahora]`.
- **Procedencia en `event`**: la búsqueda por `evid` consulta primero los cuatro conjuntos del
  visor y recurre al feed GeoRSS XML de 10 días solo como respaldo cuando el evento no aparece en
  el visor; solo devuelve código `3` (`not_found`) tras una ausencia concluyente en todas las
  fuentes.
- La normalización extrae las declaraciones JS de nivel superior con un analizador léxico completo
  (comentarios, cadenas, plantillas anidadas, expresiones regulares, terminadores ECMAScript y fin
  de sentencia), decodifica GeoJSON y GeoRSS en flujo con límite de registros, rechaza coordenadas
  nulas o no numéricas, deduplica IDs repetidos por fuente, fusiona metadatos correlacionados de
  forma atómica entre conjuntos, recorta `intensidad`/`tipoint` en blanco, valida URLs `http`/`https`
  sin credenciales ni controles, emite fechas RFC 3339 UTC (`time_utc`) y hora local oficial IANA
  (`Europe/Madrid` o `Atlantic/Canary`) con una única política geográfica coherente (manteniendo
  Antártida y mundiales solo en UTC), y distingue los marcadores centinela (`1999-01-01 00:00:00`)
  de horas locales inválidas o conflictivas en `quality_notes`.
- Ante errores transitorios `5xx`/red reintenta como máximo una vez respetando `Retry-After` en
  `503` con límite acotado y metadatos normalizados; ante `403` o `429` clasifica en cabeceras y se
  detiene sin reintentar.
- Los datos proceden del Instituto Geográfico Nacional (`www.ign.es`) y están sujetos a revisión
  continua del análisis sísmico.

## Solapes

No se ha encontrado otro servidor MCP ni CLI mantenida de IGN Sismología en `packages/` ni en
`clis/`.

## Qué obliga a actualizarla

- Cambios en la URL o estructura de variables del paquete `todos_visualizadores.js` del visor del
  IGN (`tproximos`, `tproximos_canarias`, `tproximos_antartida`, `tmundiales`).
- Cambios en el esquema o formato de fecha/descripción del feed GeoRSS XML
  `/ign/RssTools/sismologia.xml`.
- Al revisar actualizaciones de `upstream/`, comprueba que `listTools()` y `handleToolCall()` en
  `internal/mcp/server.go`, junto con los métodos y el host en `internal/sismo/client.go`, mantienen
  únicamente consultas `GET` de solo lectura y que `go.mod` sigue sin dependencias externas.
