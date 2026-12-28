# dir3-cli y la reutilización del Directorio Común DIR3

## Finalidad

`dir3-cli` es una herramienta de línea de comandos y un servidor MCP de solo lectura para
consultar las unidades orgánicas y las oficinas de registro de las administraciones
públicas españolas. Lee los libros XLSX oficiales que publica el Portal de Administración
Electrónica en <https://administracionelectronica.gob.es/ctt/dir3/descargas>.

## Condiciones de reutilización

- Fuente: Portal de Administración Electrónica (PAE) — Directorio Común DIR3.
- Aviso legal: <https://administracionelectronica.gob.es/aviso-legal>
- Se permite el uso comercial y no comercial. Es obligatorio citar la fuente y la fecha
  de la última actualización, y no desnaturalizar la información.
- Este proyecto no es un producto oficial ni cuenta con el respaldo de la Administración.

## Consultas disponibles

- `search`: unidades por nombre, unidad superior, provincia o tipo de entidad.
- `get`: ficha de una unidad, unidad de facturación u oficina.
- `tree`: unidades superiores y unidades orgánicas dependientes directas. Las cámaras de
  comercio y los grupos de acción local se consultan con `search --parent <código>`.
- `nif`: unidades que publican un NIF de entidad.
- `offices`: oficinas de registro, por defecto las integradas en SIR.
- `datasets`: libros publicados en este momento.

## Advertencias sobre los datos

- **Fecha**: el servidor no informa de la fecha de los ficheros. `dataset_date` procede
  de la fecha interna del libro; se avisa cuando supera los 90 días.
- **Direcciones y teléfonos**: los libros no los publican para las oficinas.
- **Facturación**: los listados UGEP no indican si una unidad es Oficina Contable, Órgano
  Gestor o Unidad Tramitadora. Conviene confirmar la combinación con el organismo.
- **Provincia**: solo consta en las unidades locales y en las oficinas integradas en SIR.
  Sin `--scope`, `search --province` solo consulta las entidades locales y lo avisa.
- **Unidades sin provincia**: el libro local deja la provincia en blanco en 231 de 26 606
  filas (libro del 29 de junio de 2026), incluidas las 122 comarcas. `search --province` no puede
  encontrarlas; el aviso `units_without_province` indica cuántas se han omitido.
- **Jerarquía incompleta**: algunas unidades de Justicia figuran como superiores de sí
  mismas y algunas unidades superiores no aparecen en el listado.
- **Estado en SIR**: si dos listados oficiales discrepan sobre una oficina, `get` lo avisa.
- **Fechas de creación**: se conservan como `DD/MM/AA`, porque no se publica el siglo.
  El valor `99/99/99` significa «sin fecha» y se devuelve como `null`.

## Límites

Cada consulta descarga solo los libros necesarios, los procesa en memoria con límites de
tamaño y no escribe en disco. Los enlaces se obtienen de la página oficial en cada sesión.

La variable `DIR3_BASE_URL` solo admite direcciones de bucle local para pruebas.

## Licencia del software

El código se distribuye bajo licencia MIT. Esta licencia no modifica las condiciones de
reutilización de los datos.
