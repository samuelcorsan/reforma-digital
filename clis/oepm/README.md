# oepm-cli y la reutilización de datos públicos de la OEPM

## Finalidad

`oepm-cli` es una herramienta de línea de comandos y servidor MCP de solo lectura
para consultar la API REST oficial de la Oficina Española de Patentes y Marcas
(OEPM) sobre el Boletín Oficial de la Propiedad Industrial (BOPI).

## Condiciones de reutilización

Los datos se obtienen de `https://sede.oepm.gob.es/apibopiweb` y su reutilización
se ampara en el aviso legal publicado por la OEPM:

- `https://sede.oepm.gob.es/eSede/datos/es/aviso-legal/`
- El aviso permite la reutilización de los documentos para fines comerciales y
  no comerciales, conforme a la Ley 37/2007 y al Real Decreto 1495/2011.
- Debe citarse la fuente con la fórmula: «Origen de los datos: Oficina Española
  de Patentes y Marcas».
- `oepm-cli` incluye esa atribución en la salida JSON y en el pie de `--human`.

## Alcance de los tomos

- **Tomo 1**: marcas, nombres comerciales, rótulos de establecimiento y
  publicaciones conexas de signos distintivos.
- **Tomo 2**: patentes, modelos de utilidad, certificados complementarios de
  protección y solicitudes europeas o PCT con efecto en España.
- **Tomo 3**: dibujos y diseños industriales, incluidas las anotaciones
  reguladas por la Ley 20/2003 y el Arreglo de La Haya.

La CLI permite consultar la última publicación por tomo, la publicación de una
fecha concreta (entrada ISO `YYYY-MM-DD`, convertida a `DD-MM-YYYY`), búsquedas
estructuradas con el cuerpo completo `BusquedaAnotacionBody`, catálogos de
capítulos, leyes y modalidades, y la verificación de identificadores CVE.

En las búsquedas, `--inicio` es el desplazamiento y `--fin` el tamaño de página
(1 a 200); `--orden 0` muestra primero lo más reciente y `--orden 1` lo más antiguo.
Los filtros que la OEPM ignora en un tomo se rechazan antes de consultar la API.

## Límite de acceso sin clave

La API pública sin autenticación expone únicamente metadatos, referencias y
sumarios. `oepm-cli` no descarga PDF ni documentos completos al disco y no usa
los puntos de descarga autenticados `/descargarDocumento*`, que devuelven 403 sin
sesión. La herramienta es estrictamente de solo lectura y no guarda estado.

## Seguridad y entorno local

La variable `OEPM_BASE_URL` solo acepta direcciones de bucle local para pruebas
y falla de forma cerrada si está vacía o no es local. El servidor MCP expone
cinco herramientas de consulta sin efectos secundarios.

## Licencia del software

El código de `oepm-cli` se distribuye bajo licencia MIT. La licencia del
software no altera las condiciones de reutilización de los datos de la OEPM.
