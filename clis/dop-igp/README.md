# dop-igp-cli y la reutilización del registro eAmbrosia

## Finalidad

`dop-igp-cli` es una herramienta de línea de comandos y un servidor MCP de solo lectura
para consultar las denominaciones de origen protegidas (DOP), las indicaciones geográficas
protegidas (IGP) y las indicaciones geográficas de bebidas espirituosas (IG) de España en
eAmbrosia, el registro oficial de la Unión Europea.

## Condiciones de reutilización

- Fuente: European Commission — eAmbrosia EU Geographical Indications Register.
- Licencia: CC BY 4.0, según el aviso legal de la Comisión:
  <https://commission.europa.eu/legal-notice_en>
- Los pliegos de condiciones y otros PDF enlazados pueden tener derechos de terceros.
- La herramienta incluye la atribución en la salida JSON y en el pie de `--human`.
- El proyecto no está vinculado a la Comisión Europea.

## Consultas disponibles

- `search`: búsqueda por nombre, estado, tipo, producto y categoría.
- `recent`: expedientes ordenados por el último cambio de estado.
- `get`: expediente completo por número (`PDO-ES-A0117`) o identificador (`3061`).
- `categories`: categorías de producto del registro.
- `stats`: recuentos por estado, tipo, categoría y año de registro.

De forma predeterminada se consulta España, incluidos los expedientes compartidos con
Francia. Con `--country` o `--all-countries` se amplía el ámbito.

## Advertencias sobre los datos

- **Estado**: el registro contiene también solicitudes, publicaciones, rechazos y
  anulaciones. Solo `registered` indica un nombre registrado.
- **Modificaciones**: las solicitudes de modificación tienen expediente propio, por
  ejemplo `PDO-ES-A0045-AM09`; su estado no es el del nombre ya registrado.
- **Tipo**: el prefijo del número no siempre indica el tipo. Las bebidas espirituosas son
  IG aunque su número empiece por `PGI`.
- **Categoría**: algunos expedientes no la tienen y se devuelve `null`.
- **Fechas**: se ofrecen en formato ISO junto con el texto original.

## Límites

La API es pública, pero la Comisión no la documenta como servicio estable para terceros.
La herramienta solo realiza consultas de lectura, no escribe en disco y no reintenta las
peticiones bloqueadas. Las especialidades tradicionales garantizadas (ETG) no se incluyen.

## Licencia del software

El código se distribuye bajo licencia MIT. Esta licencia no modifica las condiciones de
reutilización de los datos.
