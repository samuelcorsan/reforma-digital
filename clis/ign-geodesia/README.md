# ign-geodesia-cli

[ign-geodesia-cli](https://github.com/AbrahamCete/ign-geodesia-cli), de AbrahamCete (MIT): cliente
en Go para las redes geodésicas del **Instituto Geográfico Nacional (IGN España)** y el **Nomenclátor
Geográfico Básico de España (NGBE)** sobre **OGC API Features** (`https://api-features.ign.es`) y el
buscador oficial del visor NGBE (`POST https://visualizadores.ign.es/api/NGBE`), bajo licencia
**CC-BY 4.0 ign.es**. Consulta `red_ergnss` (~125 estaciones GNSS permanentes), `red_regente` (~1.115
vértices), `red_roi` (~9.994 vértices), `red_nap` (~30.334 señales de nivelación), `red_mareografos`
(10 mareógrafos) y `namedplace` (~1,19 M de topónimos NGBE) con salida JSON por defecto (`--human`
sanitizado para terminal, `help` en texto plano y `mcp` por JSON-RPC 2.0 en stdio) y códigos de salida
estables (`0`, `1`, `2`, `3`). Compila binarios autónomos (`CGO_ENABLED=0`, Go 1.24, cero dependencias
externas) para Linux, macOS y Windows; consulta su `README.md` para la instalación local.

No requiere clave de API, cuenta ni navegador, no guarda estado ni ficheros y solo ejecuta consultas
públicas de solo lectura (`GET` en OGC API Features y `POST` de búsqueda de solo lectura en el visor
NGBE). Bloquea redirecciones fuera del mismo origen/ruta/consulta en `GET` y toda redirección en el
`POST` de NGBE, aplica tope de 16 MiB, no reintenta ante `403`/`429`/`500`/`502`/`504` ni fallos
permanentes de TLS/descompresión, y limita a uno los reintentos transitorios (`503`/red) con `Retry-After <= 5 s`.

`ign-geodesia mcp` expone un servidor MCP por stdio estrictamente de solo lectura (`readOnlyHint: true`,
`destructiveHint: false`, `idempotentHint: true`, `openWorldHint: true`) con cinco herramientas:
`ign_list_networks`, `ign_geodetic_stations`, `ign_tide_gauges`, `ign_search_toponyms` e
`ign_nearby_toponyms`. Un agente local lo inicia con `{"command": "ign-geodesia", "args": ["mcp"]}`.

## Límites y fuente de datos

- **Fuentes y licencia**: IGN España (`https://api-features.ign.es` y `https://visualizadores.ign.es/api/NGBE`),
  datos **CC-BY 4.0 ign.es**. El endpoint `visualizadores.ign.es/api/NGBE` es el buscador oficial del
  visor NGBE (necesario porque `api-features.ign.es` ignora el parámetro textual `q`); el cliente nunca
  acepta predicados SQL del usuario y escapa únicamente texto validado en una plantilla fija segura.
- **Protecciones espaciales y paginación**: limita `limit` OGC a `1..200`, pagina de forma lógica y
  continua sobre bloques de 800 filas del visor NGBE, valida coordenadas con aritmética racional en
  España/FIR (`lat [26, 45.5]`, `lon [-20, 6]`; `red_ergnss` incluye estaciones RAEGE en Azores),
  aplica distancias esféricas Haversine (`R = 6.371.008,8 m`) tras recopilar candidatos acotados y
  acota el radio máximo efectivo según latitud (tope de `5°`/`0,5°`, con recorte en bordes FIR).
- **Normalización honesta**: valida `Content-Crs` (CRS84), distingue origen de coordenadas (geometría
  CRS84 frente a propiedades nativas ETRS89/REGCAN95 sin transformar), conserva recuentos y nulos sin
  fabricar ceros, advierte ante registros sin coordenadas o fuera de `bbox` y falla si son inutilizables.
- **Red y pruebas locales**: respeta `HTTP_PROXY`/`HTTPS_PROXY` hacia los orígenes oficiales.
  `IGN_GEODESIA_BASE_URL` e `IGN_NGBE_SEARCH_BASE_URL` admiten únicamente hosts loopback (`localhost`,
  `127.0.0.1`, `[::1]`) sin proxy y con marcador exclusivo loopback; si se definen vacíos fallan en
  cerrado (código `2`).

## Solapes

Excluye explícitamente las colecciones `administrativeunit`, `administrativeboundary` y `nuc` de
`api-features.ign.es` para evitar solapamientos con `municipios`, `ine` y `cartociudad`. No existe otro
cliente ni servidor MCP de redes geodésicas IGN o toponimia NGBE en `packages/` ni `clis/`.

## Al mover `upstream/`

`upstream/` apunta al último commit revisado de `ign-geodesia-cli`. Al revisar actualizaciones, verifica
que `listTools()` y `handleToolCall()` en `internal/mcp/server.go`, junto con los orígenes y la plantilla
fija de búsqueda en `internal/geodesia/client.go`, sigan siendo exclusivamente de solo lectura y que
`go.mod` mantenga cero dependencias externas.
