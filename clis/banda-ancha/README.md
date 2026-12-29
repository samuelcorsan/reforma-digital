# banda-ancha-cli y la reutilización de los datos de cobertura de banda ancha

## Finalidad

`banda-ancha-cli` es una herramienta de línea de comandos y un servidor MCP de solo lectura
para consultar la cobertura oficial de banda ancha fija y móvil en España, a partir del
libro Excel que publica cada año la Secretaría de Estado de Telecomunicaciones.

## Condiciones de reutilización

- Origen de los datos: Ministerio para la Transformación Digital y de la Función Pública
- Nota legal: <https://digital.gob.es/nota-legal>
- Se permite la reutilización con fines comerciales y no comerciales si se citan la fuente
  y la fecha de la última actualización.
- La salida JSON y el pie de `--human` incluyen la fuente y la fecha del fichero.

## Consultas disponibles

- `municipality`: cobertura de un municipio por código INE o nombre.
- `province`, `ccaa` y `national`: cobertura de los ámbitos superiores.
- `ranking`: municipios con mayor o menor cobertura de una tecnología o velocidad.
- `evolution`: todos los años publicados de un ámbito.
- `compare`: dos municipios en el mismo año y con la misma base.
- `methodology`: leyenda publicada, métricas y advertencias.

## Advertencias sobre los datos

- **Datos agregados**: proceden de la información facilitada por los operadores. No
  garantizan el servicio en una dirección concreta.
- **Cambio de metodología**: las velocidades de 2021 se determinan según la tecnología; desde
  2022 se miden en condiciones de máxima demanda. No son comparables.
- **Bases distintas**: los porcentajes sobre hogares (2023-2025) y sobre viviendas
  (2021-2025) no deben compararse ni encadenarse.
- **Fecha de las bases**: las viviendas son del Catastro de enero de 2024, los hogares del
  censo de 2021 y los habitantes del INE 2024. No corresponden al año de cada porcentaje.
- **Cobertura móvil**: las cifras de 4G y 5G son prácticamente iguales en ambas bases y la
  leyenda no aclara a qué se refieren.
- **Valores ausentes**: se devuelven como `null`, nunca como cero.

## Uso responsable del servidor

El libro se conserva en memoria durante 30 minutos y después se revalida sin volver a
descargarlo si no ha cambiado. No se escribe nada en disco. Solo se reintenta una vez, y
únicamente ante una respuesta HTTP 503.

La variable `BANDA_ANCHA_BASE_URL` solo admite direcciones de bucle local para pruebas.

## Licencia del software

El código se distribuye bajo licencia MIT. Esta licencia no modifica las condiciones de
reutilización de los datos del Ministerio. No es un producto oficial.
