# farmacias-cli

[farmacias-cli](https://github.com/adriaansaeez/farmacias-cli), de adriaansaeez (MIT): farmacias de guardia y
medicamentos de España desde la terminal, con salida JSON y códigos de salida estables. Es un cliente no oficial, sin
relación con el CGCOF, los colegios de farmacéuticos ni la AEMPS, y no da consejo médico. Necesita Python 3.12 o
posterior y uv; para usarla, instálala como dice su README.

- `guardia -m MUNICIPIO [-p PROVINCIA] [--fecha YYYY-MM-DD]`: farmacias de guardia, leídas de la web de cada colegio
  provincial, del motor del Consejo General o de datos abiertos (Madrid capital y, para hoy, Castellón). Lee turnos en
  47 de las 52 provincias, algunas solo en la capital o solo para hoy. En Valencia y Cáceres no son turnos: son las
  farmacias abiertas a las 23:00 y en este momento. La tabla de cobertura de su README lo detalla por provincia.
- `medicamento`: búsqueda y ficha de medicamentos en la API abierta de CIMA (AEMPS).
- `provincias`: las 52 provincias, su web oficial de guardias y si la CLI lee sus turnos.

Donde no lee los turnos, o la consulta queda fuera de lo que publica la fuente, `guardia` devuelve la web oficial con
`cobertura: "enlace_oficial"` y `farmacias: null`. Si la fuente responde sin ninguna farmacia, devuelve
`farmacias: []` con un aviso que remite a la web oficial.

No pide cuenta ni cambia nada: solo lee datos públicos. Entre dos peticiones a la misma web de un colegio espera al
menos un segundo (las de CIMA no esperan), se presenta con su propio User-Agent y guarda en `~/.cache/farmacias` lo que
cambia poco, como el CSV anual de Madrid o los PDF mensuales. Si al renovar uno de esos ficheros la web falla, usa la
copia caducada sin avisarlo. Donde un colegio rechaza las consultas automáticas (Barcelona) o pide un captcha (Lugo),
no lo salta: da el enlace.

`farmacias mcp` sirve por stdio las mismas funciones como cuatro herramientas de lectura: `medicamento_buscar`,
`medicamento_detalle`, `provincias` y `farmacias_guardia`. Como no pide cuenta, según
[`clis/README.md`](../README.md) podría servirse desde la web, pero no hay port a TypeScript en `packages/`, así que hoy
solo se usa en local.

`upstream/` tiene farmacias-cli en el último commit revisado. Su README la instala desde `main`, así que lo que instala
cada persona puede ir por delante de `upstream/`, y fusionar una PR que lo mueve no cambia nada para quien la usa. Las
webs de los colegios cambian a menudo: al revisar esa PR, mira si cambia la tabla de cobertura de su README.
