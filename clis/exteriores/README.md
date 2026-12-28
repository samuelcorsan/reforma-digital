# exteriores-cli y la reutilización de la información del MAEC

## Finalidad

`exteriores-cli` es una herramienta de línea de comandos y un servidor MCP de solo
lectura para consultar las recomendaciones de viaje y el directorio de embajadas y
consulados que publica el Ministerio en <https://www.exteriores.gob.es>.

Es un proyecto independiente: el Ministerio no participa en él, ni lo patrocina ni lo
respalda.

## Condiciones de reutilización

- Fuente: Ministerio de Asuntos Exteriores, Unión Europea y Cooperación (MAEC).
- Condiciones: <https://www.exteriores.gob.es/es/Paginas/Datos-abiertos.aspx>
- Modalidad básica del artículo 8.1 del Real Decreto 1495/2011: se debe citar la fuente
  y la fecha de actualización, sin alterar el contenido ni desnaturalizar su sentido.
- La herramienta incluye la fuente en la salida JSON y en el pie de `--human`.

## Consultas disponibles

- `advice`: recomendación de viaje de un país, con su fecha de actualización.
- `countries`: países y territorios con recomendación de viaje.
- `embassies`: embajadas, consulados y representaciones permanentes.
- `nearby`: delegaciones cercanas a unas coordenadas, ordenadas por distancia.
- `contact`: dirección, teléfonos y correos de la página de una delegación. Solo está
  disponible en la línea de comandos: se omite del servidor MCP de forma intencionada,
  porque sus datos se extraen de texto libre y conviene comprobarlos en la página oficial.

## Advertencias sobre los datos

- **Sin nivel de riesgo**: el Ministerio no publica una puntuación numérica y la
  herramienta no la inventa. Los textos oficiales se muestran de forma literal.
- **Secciones vacías**: algunas páginas no contienen texto. Un aviso lo indica, porque
  la ausencia de texto no significa ausencia de riesgo.
- **Embajadas competentes**: el tipo «Embajada Residente» señala países atendidos desde
  otro país. Sus coordenadas no corresponden a una oficina y no son fiables: se
  mantienen como se publican, aunque algunas tienen la latitud y la longitud invertidas.
- **Valores no válidos**: las coordenadas y los enlaces erróneos se devuelven como
  `null`.
- **Teléfonos de emergencia**: se extraen de texto libre. Conviene comprobar el texto
  completo y la página oficial antes de utilizarlos.

## Límites

Solo se consultan páginas públicas permitidas por `robots.txt`, con un máximo de dos
peticiones simultáneas, caché en memoria y sin escribir en disco. Si cambia la
estructura de las páginas, la herramienta devuelve un error.

La variable `EXTERIORES_BASE_URL` solo admite direcciones de bucle local para pruebas.

## Licencia del software

El código se distribuye bajo licencia MIT. Esta licencia no modifica las condiciones
de reutilización de la información del Ministerio.
