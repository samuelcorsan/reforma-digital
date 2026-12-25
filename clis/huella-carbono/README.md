# huella-carbono-cli y la reutilización del Registro de huella de carbono

## Finalidad

`huella-carbono-cli` es una herramienta de línea de comandos y un servidor MCP de solo
lectura para consultar el Registro de huella de carbono, compensación y proyectos de
absorción de CO2, a partir de los tres libros Excel que publica el Ministerio.

## Condiciones de reutilización

- Fuente: Ministerio para la Transición Ecológica y el Reto Demográfico (MITECO — OECC)
- Aviso legal: <https://www.miteco.gob.es/es/atencion-al-ciudadano/aviso-legal.html>
- Se permite la reutilización sin autorización expresa si se cita la fuente, salvo los
  contenidos con propiedad intelectual de terceros.
- La salida JSON y el pie de `--human` incluyen la fuente y la fecha del fichero.

## Consultas disponibles

- `footprints`: huellas por organización, NIF, año, comunidad, sector, sello o tamaño.
- `company`: historial completo de una organización a partir de su NIF.
- `ranking`: mayores huellas registradas de un año.
- `projects` y `project`: proyectos de absorción inscritos, en revisión y de baja.
- `offsets`: compensaciones, cancelaciones, traspasos y anulaciones.
- `stats`: recuentos y totales publicados por el Ministerio.

## Advertencias sobre los datos

- **Cobertura**: el Registro solo contiene las organizaciones y los años inscritos. No es
  un inventario de emisiones.
- **Años parciales**: las huellas de los últimos dos o tres años siguen inscribiéndose, por
  lo que sus recuentos y clasificaciones aún aumentan. Un recuento menor no significa una
  caída.
- **Valores ausentes**: se devuelven como `null`, nunca como cero. Unas 1.700 huellas no
  tienen un total publicado.
- **Alcance 3**: las emisiones de distintas organizaciones se solapan y no deben sumarse.

## Datos personales

El libro de proyectos incluye una columna con nombres, teléfonos y correos electrónicos.
La herramienta no la lee ni ofrece ninguna opción para mostrarla.

## Uso responsable del servidor

Se respeta la pausa de 10 segundos entre peticiones que solicita el fichero `robots.txt`.
Los libros se conservan en memoria durante 30 minutos y después se revalidan sin volver a
descargarlos. No se escribe nada en disco.

La variable `HUELLA_BASE_URL` solo admite direcciones de bucle local para pruebas.

## Licencia del software

El código se distribuye bajo licencia MIT. Esta licencia no modifica las condiciones de
reutilización de los datos del MITECO.
