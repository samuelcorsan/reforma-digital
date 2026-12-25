# aesan-cli: registros alimentarios oficiales de España

`aesan-cli` es una herramienta de línea de comandos y un servidor MCP de solo
lectura para consultar los registros que publica la Agencia Española de Seguridad
Alimentaria y Nutrición (AESAN). No necesita clave ni guarda archivos en disco.

## Qué se puede consultar

- **Empresas alimentarias (RGSEAA)**: unas 142.000 inscripciones, con razón social,
  domicilio, provincia, comunidad autónoma y clave de actividad.
- **Productos notificados**: unos 59.000 complementos alimenticios, alimentos para
  usos médicos especiales y preparados para lactantes y de continuación.
- **Aguas minerales naturales**: unas 160 aguas reconocidas oficialmente, con su
  manantial y lugar de explotación.

La notificación de un producto no equivale a una autorización ni acredita su
seguridad o eficacia.

## Ejemplos

```bash
aesan businesses --province Teruel --category 10 --human
aesan business 26.017818/O
aesan supplements --name magnesio --type supplement
aesan waters --region Galicia --human
aesan datasets --inspect --human
```

La salida es JSON salvo que se indique `--human`. `aesan mcp` ofrece las mismas
búsquedas a asistentes compatibles con el Model Context Protocol.

## Datos y límites

- Los enlaces a los libros XLSX se localizan en cada consulta en las páginas del
  registro de AESAN, porque cambian con cada actualización.
- El RGSEAA incluye a personas autónomas. Por eso la búsqueda de empresas exige al
  menos un filtro (con dos caracteres o más si solo se busca por nombre o domicilio)
  y devuelve como máximo 200 filas por página.
- Los errores y duplicados del archivo original se señalan, no se corrigen. Solo se
  restaura la puntuación de Windows-1252 mal codificada, como el apóstrofo de `OTMAN’S`.
- Se excluye `BasedatosWeb.xlsx` (códigos EAN, 2022), que cita a Kantar Worldpanel
  como origen y puede estar sujeto a derechos de terceros.
- No se extraen las alertas alimentarias publicadas en HTML.

## Reutilización

El [aviso legal de AESAN](https://www.aesan.gob.es/aviso-legal) autoriza la
reutilización para usos comerciales y no comerciales. Obliga a citar la fuente y la
fecha de la última actualización, y prohíbe desnaturalizar la información. Cada
respuesta incluye ambos datos. Este proyecto es independiente de AESAN.

El código se distribuye con licencia MIT.
