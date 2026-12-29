# indicadores-sns-cli y la reutilización de los indicadores del SNS

## Finalidad

`indicadores-sns-cli` es una herramienta de línea de comandos y un servidor MCP de solo
lectura para consultar las listas de espera y los 186 indicadores clave del Sistema Nacional
de Salud, por comunidad autónoma.

## Condiciones de reutilización

- Cita: Ministerio de Sanidad. S.G. Información Sanitaria. Indicadores Clave del Sistema
  Nacional de Salud (INCLASNS)
- Términos de uso: <https://inclasns.sanidad.gob.es/terms>
- Se permite el uso comercial y no comercial, con modificaciones, siempre que se cite la
  fuente y la fecha de actualización y no se desnaturalice la información.
- La exportación de datos no incluye la fecha de actualización. INCLASNS publica sus
  actualizaciones trimestrales, por fuente, en <https://inclasns.sanidad.gob.es/main>: esa es
  la fecha de actualización que se debe citar.

## Consultas disponibles

- `waiting-lists`: listas de espera quirúrgicas y de consultas de especialista.
- `indicators`: búsqueda de indicadores por texto y por dominio.
- `indicator`: serie anual de un indicador, por comunidad y por sexo.
- `compare` y `ranking`: comparación de dos comunidades y orden de todas ellas.
- `sheet`: ficha técnica con definición, fórmula, observaciones y fuente.

## Advertencias sobre los datos

- **Ámbito**: solo hay datos de España y de sus comunidades y ciudades autónomas. No hay
  datos por hospital ni por provincia.
- **Valores ausentes**: se devuelven como `null`, nunca como cero.
- **Último año**: en las listas de espera puede reflejar la situación a 30 de junio hasta que
  se publica la de 31 de diciembre. El panel de novedades de
  <https://inclasns.sanidad.gob.es/main> indica la fecha de corte.
- **Rotura de serie**: Andalucía cambió su forma de cómputo en diciembre de 2018. Otras
  roturas se avisan en `indicator` y se explican en `sheet`.
- **Especialidades**: el desglose solo existe en un PDF del Ministerio, que la herramienta
  enlaza pero no interpreta.
- **Orden**: la primera posición corresponde al valor más alto, no al mejor resultado.

## Uso responsable del servidor

Cada consulta realiza como máximo dos peticiones, y las respuestas se conservan en la memoria
del proceso para no repetirlas. No se escribe nada en disco. La variable
`INDICADORES_SNS_BASE_URL` solo admite direcciones de bucle local para pruebas.

## Licencia del software

El código se distribuye bajo licencia MIT, que no modifica las condiciones de reutilización
de los datos. Este proyecto no es un producto oficial del Ministerio de Sanidad.
