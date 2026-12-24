# reec-cli

[reec-cli](https://github.com/AbrahamCete/reec-cli), de AbrahamCete (MIT): consulta el Registro
Español de Estudios Clínicos (**REec**) de la Agencia Española de Medicamentos y Productos
Sanitarios (AEMPS, `reec.aemps.es`) mediante una CLI de solo lectura con salida JSON por defecto,
modo `--human` saneado, códigos de salida estables (`0/1/2/3`) y servidor MCP por stdio (`mcp`).
Genera binarios autónomos de Go (`CGO_ENABLED=0`) sin dependencias externas para Linux, macOS y
Windows; el uso completo figura en el README en inglés.

**REec no es CIMA.** REec recoge ensayos clínicos autorizados en España (identificador EUCT/EudraCT,
promotor, medicamentos en investigación, fases, centros y CEIm). CIMA (`cima.aemps.es`) es el
catálogo de medicamentos comercializados y sus fichas técnicas. Esta herramienta sirve datos de
ensayos clínicos y no debe usarse para consultar medicamentos comerciales.

## Órdenes

- `reec count` — recuento total de ensayos clínicos registrados en REec.
- `reec search <consulta> [--limit N] [--offset N] [--correct-query]` — búsqueda ARISE con paginación
  local. Busca el texto literal, con sus tildes: «cáncer de mama» da 8 ensayos y «breast cancer», 831.
  `--correct-query` permite a REec corregirlo o traducirlo e informa de `query_corrected`.
- `reec study <euct>` — detalle completo de un estudio (identificación, información, promotor,
  medicamentos, fases, centros y comités de ética), con fechas civiles de Madrid y estado por centro.
- `reec filters [--catalog NOMBRE]` — catálogos de CCAA, áreas terapéuticas, ATC y hospitales.
- `reec version`, `reec help [orden]` — versión y ayuda.
- `reec mcp` — servidor MCP JSON-RPC 2.0 de solo lectura por stdin/stdout.

## Servidor MCP

Expone cuatro herramientas de solo lectura con las cuatro anotaciones booleanas explícitas
(`readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`): `reec_count`,
`reec_search_trials`, `reec_get_study` y `reec_list_filters`. Exige el saludo en tres fases
(`initialize` y `notifications/initialized`), valida las tramas completas antes de procesarlas
(claves duplicadas, sustitutos UTF-16 sin pareja, profundidad máxima 64 y límites de tokens y
claves), aplica topes simétricos de 2 MiB por trama (sin contar el salto de línea final), cola de
salida de 8 MiB, cola de entrada de 1 MiB y cierre ordenado sin pánicos.

## Datos, atribución y límites

- **Fuente y atribución**: datos públicos de REec en `https://reec.aemps.es`. La reutilización se
  rige por el aviso legal de la AEMPS (`https://www.aemps.gob.es/aviso-legal/`), que autoriza la
  reproducción citando expresamente la fuente y la fecha de la última actualización. Cada
  respuesta incluye el objeto `source`, y `--human` añade un pie `Source:`.
- **Codificación**: `/reec/arise/search` se anuncia como `text/plain;charset=ISO-8859-1`; el cliente
  usa UTF-8 cuando los bytes son válidos (las respuestas reales son JSON ASCII con escapes `\u`) y
  aplica un decodificador ISO-8859-1, con aviso, si aparecen bytes Latin-1.
- **Sesión efímera**: `study` crea un tarro de cookies en memoria por llamada, lo limita al mismo
  origen, sigue solo la redirección permitida `/reec/estudio/<euct>` -> `/reec/public/detail.html`
  y nunca persiste ni comparte `JSESSIONID`.
- **Red y seguridad**: `User-Agent` honesto, `REEC_BASE_URL` restringida a loopback (`localhost`,
  `127.0.0.1`, `[::1]`) con fallo cerrado (código `2`) si está vacía, tope de 16 MiB por respuesta,
  cero reintentos en `403`/`429`/`404`/`500`/`502`/`504`/TLS/descompresión y un único reintento
  acotado en `503` (`Retry-After <= 5 s`) o fallo transitorio de red. Los errores sanean controles
  y BiDi antes de redactar URL, `JSESSIONID`, `Cookie`/`Set-Cookie` y `Bearer`.
- **Solo lectura**: no escribe ficheros, no descarga documentos, no guarda cookies en disco y no
  instala servicios en segundo plano. No requiere cuenta ni clave de API.

## Qué obliga a actualizarla

- Cambios en los esquemas JSON de `/reec/arise/search`, `/reec/detalle/*` o `/reec/buscador/*`.
- Cambios en la redirección de `/reec/estudio/<euct>` o en los nombres de endpoints.
- Nuevos campos o cambios de codificación en las respuestas de REec.
- Ante dudas, ejecutar las pruebas en vivo: `REEC_LIVE=1 go test -v -count=1 -run TestLive ./...`.
