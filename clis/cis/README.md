# cis-cli

[cis-cli](https://github.com/AbrahamCete/cis-cli), de AbrahamCete (MIT): consulta el catálogo de
datos abiertos del **Centro de Investigaciones Sociológicas** (CIS) con una CLI de solo lectura y un
servidor MCP. Es un binario autónomo de Go, sin dependencias, para Linux, macOS y Windows.

**Solo es un catálogo.** Localiza unos 2.600 estudios, 176.000 preguntas y 3.900 series, pero la API
no publica porcentajes, resultados ni microdatos. Estos dependen de `/ws/*`, ruta que `robots.txt`
veda a los clientes automáticos: la herramienta nunca la llama ni descarga documentos.

## Órdenes

- `cis surveys`: busca estudios por texto, fecha y categoría; sin filtros, muestra los más recientes.
- `cis survey <código>`: ficha de un estudio, con enlaces a sus documentos y series.
- `cis questions`: busca preguntas; con `--survey 3544`, lista las de un estudio.
- `cis question <código>`: una pregunta y su estudio (por ejemplo, `2135/0/0055`).
- `cis series` y `cis series-get <código>`: busca series temporales y muestra una.
- `cis taxonomies [vocabulario]`: vocabularios y códigos de categoría para `--category`.
- `cis mcp`, `cis version` y `cis help [orden]`.

La salida es JSON; `--human` la muestra como texto. Códigos de salida: `0` correcto, `1` error del
servicio o de red, `2` argumentos no válidos y `3` código inexistente.

## Servidor MCP

`cis mcp` ofrece cinco herramientas de solo lectura por stdio: `cis_search_surveys`,
`cis_get_survey`, `cis_search_questions`, `cis_search_series` y `cis_list_taxonomies`.

## Qué conviene saber

- **Búsqueda**: el CIS une las palabras con «o». Para exigirlas todas, `+vivienda +alquiler`; para
  una frase exacta, `"intención de voto"`.
- **Fechas de los estudios**: `cis surveys` filtra por fecha de publicación. Unos 1.200 estudios
  figuran con fecha de 1900: se devuelven con fecha nula y esos filtros los excluyen.
- **Fechas de las preguntas**: `cis questions` filtra y ordena por la fecha de creación del estudio
  en el CIS, no por la de publicación, que puede ser meses posterior.
- **Alcance**: solo se puede paginar hasta la coincidencia 10.000; si hay más, el resultado lo avisa.
- **Límite de uso**: el CIS admite 60 peticiones por minuto. Si se supera, la herramienta informa
  del error 429 y no reintenta.

## Atribución y reutilización

El [aviso legal del CIS](https://www.cis.es/en/legal-notice) permite la reutilización comercial y no
comercial conforme a la Ley 37/2007 y al Real Decreto 1495/2011. Hay que citar «Origen de los datos:
Centro de Investigaciones Sociológicas» y la fecha de la última actualización. Como la API no publica
una fecha general, se citan las de cada registro y la de consulta (`retrieved_at`).

## Qué obliga a actualizarla

- Cambios en `https://www.cis.es/o/opendata/openapi.json`, en los vocabularios o en el aviso legal.
- Para comprobarlo: `CIS_LIVE=1 go test -v -count=1 -run TestLive ./...`.
