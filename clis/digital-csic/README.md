# digital-csic-cli

[digital-csic-cli](https://github.com/AbrahamCete/digital-csic-cli), de AbrahamCete (MIT):
consulta la producción científica abierta del CSIC en el repositorio institucional Digital.CSIC
(`digital.csic.es`) mediante sus protocolos XML públicos, con salida JSON por defecto y códigos de
salida estables. Incluye búsqueda OpenSearch Atom (`search`), ficha bibliográfica y derechos de
acceso OAI-PMH (`record`), envíos recientes por RSS 2.0 (`recent`), comunidades y colecciones de
institutos (`sets`), recolección acotada por página (`harvest`) y servidor MCP (`mcp`). Produce
binarios autónomos de Go (`CGO_ENABLED=0`) sin dependencias externas para Linux, macOS y Windows;
para uso local, consulta su README.

No requiere cuenta ni clave de API y no guarda sesiones, cookies ni ficheros locales. Solo realiza
peticiones HTTP `GET` de solo lectura: ninguna orden modifica datos ni instala servicios en segundo
plano, bloquea redirecciones fuera del mismo origen o de la ruta de servicio permitida, y nunca
intenta sortear CAPTCHAs ni protecciones anti-bot.

`digital-csic mcp` expone por stdio cinco herramientas de solo lectura (`readOnlyHint: true`,
`destructiveHint: false`, `idempotentHint: true`, `openWorldHint: true`): `csic_search`,
`csic_get_record`, `csic_recent`, `csic_list_sets` y `csic_harvest_records`. Un agente lo arranca
en local con `{"command": "digital-csic", "args": ["mcp"]}`.

## Límites y fuente de datos

- Tres protocolos XML públicos de Digital.CSIC (`https://digital.csic.es`, CSIC):
  - **OpenSearch Atom** (`/open-search/?query=...&start=...&rpp=...&format=atom`): asigna `start=1`
    a `start=0` en red para no omitir el primer resultado y reenvía `start > 1` tal cual; el origen
    puede devolver páginas cortas o solapadas. Informa `start`, `wire_start`, `upstream_count`,
    `returned` y solo emite `total_results` si aparece en el XML.
  - **OAI-PMH 2.0** (`/dspace-oai/request`): soporta `GetRecord` (`oai_dc` y `datacite` por handle
    `10261/<id>`, URL o ID OAI), `ListSets` y `ListRecords` (hasta 100 registros por página) sin
    autopaginar. Dentro de un mismo proceso (`mcp` o cliente Go) espacia peticiones al mismo origen
    `>= 3 s` (`Crawl-delay: 3`); invocaciones CLI independientes deben espaciarse externamente.
    Nunca accede a `/discover`, `/dc/busqueda-avanzada/`, `/rest` ni `/server/api`.
  - **RSS 2.0 del sitio** (`/feed/rss_2.0/site`): últimos depósitos publicados en el repositorio.
- **Derechos y licencias**: conserva los valores y URIs normalizados de `dc:rights` / `rightsList`
  separados de `open_access`, que solo se emite ante etiquetas de acceso reconocidas o URIs COAR /
  `info:eu-repo` sin contradicción, nunca a partir de licencias sueltas. Separa DOIs de
  financiadores (`10.13039/...`) del DOI de la obra. Cada obra conserva su propia licencia.
- **Seguridad y red**: respeta `HTTPS_PROXY`/`HTTP_PROXY` en tráfico real; `DIGITAL_CSIC_BASE_URL`
  solo admite `localhost`, `127.0.0.1` o `[::1]` sin proxy y falla cerrado (código `2`) si está
  vacío. Limita respuestas a 16 MiB con presupuestos XML, mapea `idDoesNotExist`/`noRecordsMatch` a
  código `3`, reintenta como máximo una vez en `503` (con `Retry-After <= 5 s` no ambiguo) o error
  de red respetando la pausa de 3 s, y no reintenta en `403`, `429`, `500`, `502` ni `504`.

## Solapes

No se ha encontrado otro servidor MCP ni CLI mantenida de Digital.CSIC en `packages/` ni en `clis/`.

## Qué obliga a actualizarla

- Cambios en las rutas o esquemas XML de `/open-search/`, `/feed/rss_2.0/site` o
  `/dspace-oai/request` (`oai_dc` y `datacite`), o en la política de `robots.txt` de Digital.CSIC.
- Al revisar actualizaciones de `upstream/`, verificar que `internal/mcp/server.go` y
  `internal/csic/client.go` mantienen únicamente consultas `GET` de solo lectura y que `go.mod`
  sigue sin dependencias externas.
