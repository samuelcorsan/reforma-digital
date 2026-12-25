# bibliotecas-cli y la reutilización del Directorio de Bibliotecas Españolas

## Finalidad

`bibliotecas-cli` es una herramienta de línea de comandos y un servidor MCP de solo
lectura para consultar el directorio nacional de bibliotecas del Ministerio de Cultura
(`https://directoriobibliotecas.mcu.es`), con unas 7.500 bibliotecas.

No es un producto oficial, y el Ministerio no lo patrocina ni lo respalda.

## Condiciones de reutilización

- Fuente: «Ministerio de Cultura — Directorio de Bibliotecas Españolas».
- Aviso legal: <https://directoriobibliotecas.mcu.es/dimbe.cmd?apartado=enlaces&accion=aviso_legal>
- Se aplican las condiciones generales del Real Decreto 1495/2011, que permiten el uso
  comercial y no comercial.
- Es obligatorio citar la fuente y no desnaturalizar el sentido de la información.
- La herramienta incluye la atribución en la salida JSON y en el pie de `--human`.

## Consultas disponibles

- `search`: búsqueda por nombre, lugar, tipología, titularidad o código postal.
- `get`: ficha de una biblioteca por su identificador (`NIDEN`).
- `nearby`: bibliotecas cercanas a un punto WGS84, ordenadas por distancia.
- `types`: tipologías, clases y titularidades publicadas, con su recuento.
- `stats`: recuentos por territorio, tipología y titularidad.

## Advertencias sobre los datos

- **Horarios y fechas**: el directorio no publica horarios de apertura ni la fecha de
  actualización de cada ficha. La herramienta no los estima.
- **Coordenadas**: los valores no válidos se devuelven como `null`. Las posiciones fuera
  de España de bibliotecas españolas se conservan y se marcan como dudosas.
- **Distancias**: se calculan en línea recta, no por carretera.
- **Códigos del INE**: el código municipal de cinco dígitos une los códigos publicados
  de provincia y municipio. En el extranjero es `null`.
- **Códigos postales**: los que no tienen cinco dígitos en España se conservan tal como
  se publican y se marcan como no válidos.
- **Nombres**: se aceptan formas invertidas (`Coruña, A`) y bilingües
  (`Alicante/Alacant`), pero la salida conserva la denominación publicada.

## Error detectado en la descarga JSON

El fichero JSON oficial contiene saltos de línea y un tabulador sin escapar dentro de
las cadenas (2.488 casos en diciembre de 2026), por lo que no es JSON válido. La
herramienta utiliza el fichero XML, que contiene los mismos campos y es correcto.

## Licencia del software

El código se distribuye bajo licencia MIT. Esta licencia no modifica las condiciones
de reutilización de los datos del Ministerio de Cultura.
