# sanidad-centros-cli

[sanidad-centros-cli](https://github.com/AbrahamCete/sanidad-centros-cli), de AbrahamCete (MIT):
consulta los catálogos nacionales oficiales de centros sanitarios del Ministerio de Sanidad
(`www.sanidad.gob.es`), con salida JSON por defecto, modo `--human` saneado y códigos de salida
estables (`0/1/2/3`). Cubre el Catálogo Nacional de Hospitales (`hospitals`, `hospital <codcnh>`),
Atención Primaria (`primary`), zonas básicas de salud (`zones`), dispositivos de urgencias
extrahospitalarias (`emergency`), inventario de conjuntos (`datasets`) y servidor MCP por stdio
(`mcp`). Genera binarios autónomos de Go (`CGO_ENABLED=0`) sin dependencias externas para Linux,
macOS y Windows; para uso local, consulta su README.

No requiere cuenta ni clave de API y es estrictamente de solo lectura: no escribe ficheros en disco
(no expone ninguna orden de descarga), no guarda cookies ni sesiones y no instala servicios en
segundo plano. Solo realiza peticiones HTTP `GET` con `User-Agent` honesto, bloquea redirecciones
fuera del mismo origen, ruta o consulta, y nunca intenta sortear controles anti-bot.

`sanidad-centros mcp` expone por stdio cinco herramientas de solo lectura (`readOnlyHint: true`,
`destructiveHint: false`, `idempotentHint: true`, `openWorldHint: true`):
`sanidad_search_hospitals`, `sanidad_get_hospital`, `sanidad_search_primary_care`,
`sanidad_list_health_zones` y `sanidad_search_emergency_care`. Un agente lo arranca en local con
`{"command": "sanidad-centros", "args": ["mcp"]}`.

## Límites y fuente de datos

- **Fuente y naturaleza anual**: microdatos públicos ZIP+TSV/CSV de `sanidad.gob.es`: **CNH 2024**
  (848 hospitales y estructura funcional), **SIAP Atención Primaria 2026** (13.053 centros, 2.769
  zonas básicas y 222 áreas de salud) y **DUE 2025** (2.101 dispositivos de urgencias). Son
  instantáneas anuales, no datos en tiempo real.
- **Aviso legal y codificación**: los archivos ZIP no incluyen licencia SPDX explícita; la
  reutilización queda sujeta al aviso legal del Ministerio de Sanidad
  (`https://www.sanidad.gob.es/avisoLegal/home.htm`). Los ficheros se decodifican desde ISO-8859-1
  (Latin-1) a UTF-8 sin dependencias externas, validando cabeceras y columnas exactas y omitiendo
  valores faltantes o `DC` sin fabricar ceros. En SIAP, Ceuta y Melilla comparten código CCAA `18`;
  `--ccaa Ceuta` o `--ccaa Melilla` las separa por provincia (`51`/`52`).
- **Filtros de lugar**: aceptan nombres completos en cualquier lengua oficial (`Bizkaia`, `Vizcaya`),
  el código INE de 5 dígitos (`28079`) o el del Ministerio de 6 (`280796`, INE más dígito de control),
  con sus ceros iniciales. Un lugar desconocido da error (código `2`) o, en `hospitals`, un aviso si
  el municipio no figura.
- **Seguridad, caché y red**: respeta `HTTPS_PROXY`/`HTTP_PROXY` en tráfico real;
  `SANIDAD_CENTROS_BASE_URL` solo admite orígenes loopback (`localhost`, `127.0.0.1`, `[::1]`) sin
  proxy y falla cerrado (código `2`) si está vacío. Caché ZIP en memoria (TTL 30 min, 8 entradas,
  16 MiB) con coalescencia. Protección anti-ZIP-bomb (<= 64 entradas, 16 MiB por fichero, 32 MiB
  totales, sin traversal ni duplicados), tope de 16 MiB comprimidos, tramas MCP de 2 MiB (cola de
  salida de 8 MiB y entrada de 1 MiB), cero reintentos en `403`/`429`/`404`/`500`/`502`/`504` y un
  reintento acotado en `503` (`Retry-After <= 5 s`) o fallo transitorio de red.

## Solapes y complementariedad

No existe otra CLI ni servidor MCP mantenido en `packages/` o `clis/` para los catálogos oficiales
de hospitales, atención primaria y urgencias extrahospitalarias del Ministerio de Sanidad.

## Qué obliga a actualizarla

- Publicación de nuevas anualidades ZIP (`CNH_2025.zip`, `2027_...`, `2026_...`) o cambios de ruta
  o columnas en `www.sanidad.gob.es/estadEstudios/estadisticas/microdatos/`.
- Al revisar actualizaciones de `upstream/`, verificar que `internal/mcp/server.go` y
  `internal/sanidad/client.go` siguen siendo de solo lectura sin escritura en disco y que `go.mod`
  mantiene cero dependencias externas.
