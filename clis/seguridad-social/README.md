# seguridad-social-cli y la reutilización de las estadísticas de la Seguridad Social

## Finalidad

`seguridad-social-cli` es una herramienta de línea de comandos y un servidor MCP de solo
lectura para consultar los afiliados por municipio, los sectores de actividad y las
pensiones contributivas en vigor, a partir de los libros Excel que publica la Seguridad Social.

## Condiciones de reutilización

- Fuente: Tesorería General de la Seguridad Social / Instituto Nacional de la Seguridad Social
- Aviso legal: <https://www.seg-social.es/wps/portal/wss/internet/AvisoLegal>
- Se autoriza la reutilización para usos comerciales y no comerciales si se cita la fuente
  y la fecha de la última actualización, y si no se desnaturaliza la información.
- La salida JSON y el pie de `--human` incluyen la fuente y las fechas disponibles.

## Consultas disponibles

- `affiliates`: afiliados de un municipio por régimen, por código INE o por nombre.
- `evolution`: serie mensual de afiliados de un municipio.
- `sectors`: cuentas de cotización y trabajadores de un municipio por división de la CNAE.
- `ranking`: municipios con más afiliados, por provincia, comunidad o régimen.
- `pensions`: pensiones en vigor por territorio, régimen y clase, o por edad y sexo.
- `summary`: cifras nacionales y meses disponibles.

## Advertencias sobre los datos

- **Secreto estadístico**: los valores `<5` y `>=808` se conservan como límites, con
  `exact: null`. Nunca se convierten en 0, en 5 ni en otra cifra exacta.
- **Fecha de referencia**: se toma del interior del libro, no del texto del enlace. Si no
  coinciden, la respuesta incluye un aviso.
- **Cambio de CNAE**: desde enero de 2026 se usa la CNAE-2025 y antes la CNAE-2009. Los
  sectores de ambos periodos no deben unirse en una misma serie.
- **Último día del mes**: los afiliados corresponden al último día del mes, no a la media
  mensual que suelen citar las notas de prensa.
- **Personas**: una misma persona puede tener varias afiliaciones o varias pensiones.

## Uso responsable del servidor

Solo se realizan peticiones `GET` a rutas permitidas por `robots.txt`; las rutas con `/!ut/`
se rechazan siempre. Los ficheros se conservan en memoria durante 30 minutos y no se
escribe nada en disco. El libro de 25 MB solo se descarga para la consulta de sectores.

La variable `SEGURIDAD_SOCIAL_BASE_URL` solo admite direcciones de bucle local para pruebas.

## Al mover upstream

Al actualizar el submódulo se debe comprobar, según `clis/README.md`, que el cliente y el
servidor MCP siguen siendo de solo lectura y que `go.mod` no tiene dependencias externas.
Configuración MCP: `{"command": "seguridad-social", "args": ["mcp"]}`.

## Licencia del software

El código se distribuye bajo licencia MIT. Esta licencia no modifica las condiciones de
reutilización de los datos de la Seguridad Social.
