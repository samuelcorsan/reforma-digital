# prtr-cli

[prtr-cli](https://github.com/AbrahamCete/prtr-cli), de AbrahamCete (MIT): CLI y servidor MCP de solo
lectura para consultar las emisiones y los residuos industriales de PRTR-España, el registro que
publica el MITECO. Devuelve JSON por defecto y texto con `--human`.

## Qué datos ofrece

Lee los ficheros ZIP anuales de `https://prtr-es.miteco.gob.es/informes/descargas/`:

- **Complejos**: registro vigente de complejos industriales (unos 9.400).
- **Emisiones**, desde 2001: kg al año por complejo, contaminante y medio receptor.
- **Residuos**, desde 2007: toneladas al año transferidas fuera del complejo.

Sin `--year` usa el último fichero publicado y avisa si el año más reciente aún no existe. Con
`--year` nunca cambia de año: si el fichero no existe, termina con el código `3`.

## Límites que conviene conocer

- **Cambio de serie en 2017**: hasta 2016 se aplican los umbrales del Real Decreto 508/2007. En emisiones
  solo figuran los valores que superan los del anexo II. En residuos figuran los complejos que
  transfieren al año más de 2 t de peligrosos o 2.000 t de no peligrosos (art. 3.1.b), y una fila
  suelta puede ser menor, incluso 0. Desde 2017 figuran todos los valores validados mayores que
  cero. Los dos periodos no son comparables; los resultados hasta 2016 incluyen un aviso.
- **Sin coordenadas**: los ficheros solo contienen direcciones.
- **Provincia**: las emisiones no la incluyen, y los residuos de 2012 a 2015 tampoco. El filtro usa el
  registro vigente e indica cuántas filas quedan fuera porque su complejo ya no figura en él.
- **Residuos peligrosos**: la fuente solo marca los tratados dentro de España. El resto aparece como
  `named_recipient` o `unlabelled`; no debe interpretarse como «no peligroso». El citado art. 3.1.b
  exige el nombre y la dirección del destinatario en los movimientos transfronterizos de residuos
  peligrosos: para buscarlos todos, consulte `named_recipient` además de `hazardous_within_spain`.
- Los residuos de 2012 a 2015 no indican la unidad; se asumen toneladas, con un aviso.
- El MITECO puede republicar años anteriores; cada resultado muestra la fecha del fichero.

## Condiciones de reutilización

El [aviso legal](https://prtr-es.miteco.gob.es/pie/Aviso-Legal-637102007.html) permite usar la
información, en parte o en su integridad, siempre que se cite su origen. No nombra una licencia
estándar. Todos los resultados incluyen la fuente. El proyecto no está afiliado al MITECO.

## Uso

- Comandos: `facilities`, `facility <código>`, `emissions`, `waste`, `pollutants`, `datasets`, `mcp`,
  `version` y `help`. Códigos de salida: `0` correcto, `1` error, `2` uso incorrecto, `3` no encontrado.
- Ejemplo: `prtr emissions --pollutant CO2 --province Asturias --human`.
- `prtr mcp` ofrece cinco herramientas de solo lectura: `prtr_search_facilities`, `prtr_get_facility`,
  `prtr_query_emissions`, `prtr_query_waste` y `prtr_list_pollutants`.

## Seguridad y red

- No escribe en disco y no usa claves ni cookies. Solo hace peticiones `GET` a los ficheros ZIP.
- Guarda en memoria hasta 6 ficheros (32 MiB) durante 30 minutos y procesa el XML sin cargarlo entero.
- Solo reintenta una vez ante un `503`, con una espera máxima de 5 segundos.
- `PRTR_BASE_URL` solo admite direcciones del propio equipo, para pruebas.
