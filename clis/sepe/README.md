# sepe-cli

[sepe-cli](https://github.com/AbrahamCete/sepe-cli), de AbrahamCete (MIT): CLI autónoma y servidor
MCP de solo lectura por stdio para los datos abiertos estadísticos del Servicio Público de Empleo
Estatal (SEPE), publicados en `https://sede.sepe.gob.es/es/portaltrabaja/resources/sede/datos_abiertos/datos/`.
Ofrece salida JSON por defecto, modo `--human` saneado y códigos de salida estables (`0/1/2/3`).

## Alcance: estadísticas de datos abiertos, no cita previa

Esta herramienta consulta únicamente ficheros CSV anuales de estadísticas de empleo:
`Paro_por_municipios_<año>_csv.csv` (paro registrado por municipio), `Contratos_por_municipios_<año>_csv.csv`
(contratos por municipio) y `Gastos_Prestaciones_<año>_csv.csv` (gastos en prestaciones por provincia,
en miles de euros). No gestiona ni consulta la **cita previa** del SEPE, trámites personales,
prestaciones individuales ni la sede electrónica; para esos fines debe usarse el portal oficial del
SEPE. `sepe-cli` no está afiliado al SEPE.

## Fuente, licencia y honestidad de los datos

- **Licencia CC-BY 4.0** (`http://publications.europa.eu/resource/authority/licence/CC_BY_4_0`),
  con atribución obligatoria: **Servicio Público de Empleo Estatal - SEPE**.
- Los ficheros se publican en **Latin-1/Windows-1252** aunque el servidor declare
  `text/csv;charset=UTF-8`; la CLI los decodifica a UTF-8 sin dependencias externas, omite la
  línea 1 de banner, valida estrictamente las cabeceras de la línea 2 y separa por `;`.
- **Supresión estadística `<5`**: el SEPE enmascara los recuentos menores que 5 con el texto literal
  `<5`. Nunca se convierten en `0`: se devuelven con `raw: "<5"`, `value: null` y
  `suppressed_lt5: true`, con aviso explícito y `aggregate_totals_exact: false`.
- En `prestaciones`, los valores usan coma decimal en años recientes (`38821,05`) y la fila
  `TOTAL` mensual (publicada desde 2019) se conserva marcada con `is_total: true`.
- Filtros de municipio, provincia, comunidad autónoma y mes sin distinguir mayúsculas ni tildes;
  `A Coruña` encuentra `Coruña, A`. Los años incompletos (como 2013 y 2020) incluyen un aviso.
- Admite nombres habituales (`Vizcaya`, `Euskadi`, `Villarreal`). Una provincia o comunidad desconocida
  es un error (código `2`); un municipio desconocido o que coincide con varios genera un aviso.

## CLI y servidor MCP

- Comandos: `paro`, `contratos`, `prestaciones`, `catalog`, `mcp`, `version`, `help`.
- `sepe mcp` expone cuatro herramientas de solo lectura (`readOnlyHint: true`,
  `destructiveHint: false`, `idempotentHint: true`; `openWorldHint` verdadero en las tres de datos
  y falso en `sepe_catalog`): `sepe_paro_municipios`, `sepe_contratos_municipios`,
  `sepe_gastos_prestaciones` y `sepe_catalog`. Se arranca con `{"command": "sepe", "args": ["mcp"]}`.
- Es estrictamente de solo lectura: **cero escrituras en disco**, sin claves de API ni cookies;
  solo peticiones HTTP `GET` con `User-Agent` honesto.

## Red, caché y límites

- `SEPE_BASE_URL` solo admite orígenes loopback (`localhost`, `127.0.0.1`, `[::1]`) sin proxy y
  falla cerrado (código `2`) si está vacío o no es loopback.
- `fetched_at` indica cuándo se descargó el fichero. Caché CSV en memoria: TTL de 30 minutos, máximo 6 entradas y 48 MiB, con coalescencia de
  peticiones simultáneas; no cachea errores ni peticiones canceladas.
- Tope de 32 MiB por respuesta, redirecciones solo al mismo origen y ruta exacta, sin reintentos
  en `403`/`429`/`404`/`500`/`502`/`504`, TLS o descompresión, y como máximo un reintento acotado
  en `503` (`Retry-After <= 5 s`) o fallo transitorio de red.
- Tramas MCP simétricas de 2 MiB, cola de salida de 8 MiB y cola de entrada contabilizada de 1 MiB.

## Qué obliga a actualizarla

- Publicación de nuevas anualidades o cambios de ruta, banner o columnas en los CSV del SEPE.
- Cambios en la licencia o en la política de supresión estadística del SEPE.
