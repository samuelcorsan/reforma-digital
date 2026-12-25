# movilidad-cli y la reutilización de los datos abiertos de movilidad del MITMA

## Finalidad

`movilidad-cli` es una herramienta de línea de comandos y un servidor MCP de solo
lectura para consultar los datos abiertos de movilidad del Ministerio de Transportes
(`https://movilidad-opendata.mitma.es`), elaborados a partir de telefonía móvil.

## Condiciones de reutilización

- Fuente obligatoria, con enlace a la página oficial del MITMA o a la de descarga
  (apartado 2.2): «Datos abiertos MITMA» para los datos en bruto y «Basado en datos
  abiertos MITMA» para los datos tratados o derivados, como `personas_sum`.
- No se debe sugerir que el MITMA respalda el producto o el uso de los datos (apartado
  2.4). Este proyecto es independiente y no cuenta con ese respaldo.
- Licencia: <https://movilidad-opendata.mitma.es/LICENCIA%20de%20datos%20abiertos%20del%20MITMA%2020201203.pdf>
- Se permite el uso comercial y no comercial. Los datos en bruto se comparten con la
  misma licencia, y los datos que se muestren deben mantenerse actualizados.
- La herramienta incluye la atribución en la salida JSON y en el pie de `--human`.

## Consultas disponibles

- `dates`: días que el Ministerio publica realmente.
- `monthly`: viajes y viajes-kilómetro mensuales por tipo y distancia.
- `zones`: zonas del MITMA y su correspondencia con los códigos del INE.
- `overnight`: pernoctaciones diarias por zona de residencia y de pernoctación.
- `people`: personas por zona, edad, sexo y número de viajes en un día.

## Advertencias sobre los datos

Las respuestas incluyen avisos estructurados en estos casos:

- **Fechas discontinuas**: después de junio de 2025 solo hay unos pocos días de
  agosto, octubre y diciembre de 2025. Los datos de personas terminan en 2024.
- **Cambio metodológico**: el 1 de julio de 2025 cambió el filtrado de dispositivos;
  los volúmenes anteriores y posteriores no son directamente comparables.
- **Meses parciales**: desde julio de 2025, los totales mensuales suman solo los días
  publicados. La caída aparente no significa que haya menos movilidad.
- **Sin datos**: faltan octubre y noviembre de 2023 en los agregados mensuales.
- **Zonas**: los códigos del MITMA (`01009_AM`) no son códigos del INE. En las
  pernoctaciones se mezclan distritos (residencia) y municipios (pernoctación).
- **Valores ausentes**: `NA` y los valores ilegibles se devuelven como `null`, nunca
  como cero.

## Límites

Los ficheros diarios de viajes ocupan entre 70 y 180 MB comprimidos cada uno y
quedan excluidos de la CLI y del servidor MCP. Los demás ficheros diarios se leen en
flujo, con límites de tamaño y sin escribir en disco.

La variable `MOVILIDAD_BASE_URL` solo admite direcciones de bucle local para pruebas.

## Licencia del software

El código se distribuye bajo licencia MIT. Esta licencia no modifica las condiciones
de reutilización de los datos del MITMA.
