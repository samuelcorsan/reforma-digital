# @reforma-digital/farmacias

Servidor MCP con las farmacias de guardia de España, publicado por la web en `https://reforma-digital.es/mcp/farmacias`.
Lee las webs oficiales de los colegios de farmacéuticos y los datos abiertos del Ayuntamiento de Madrid y de la
Diputación de Castellón, como las leen sus propias páginas.

Es un port a TypeScript de las herramientas `provincias` y `farmacias_guardia` de
[farmacias-cli](https://github.com/adriaansaeez/farmacias-cli) (MIT, ver `data/LICENSE-farmacias-cli`), a partir del
commit `cd9d111`. Cada herramienta devuelve el mismo JSON que la herramienta MCP equivalente de la CLI:

| Herramienta         | Qué hace                                                                                    |
| ------------------- | ------------------------------------------------------------------------------------------- |
| `provincias`        | Las 52 provincias con su código INE, la web oficial de guardias y si se leen sus turnos     |
| `farmacias_guardia` | Las de guardia de un municipio o provincia en una fecha, con horario y si están abiertas ya |

Lee los turnos de 25 provincias, con los adaptadores de la CLI que no necesitan leer PDF ni formularios HTML
complejos. Cada fichero de `src/guardias/` dice de qué módulo de la CLI viene:

| Adaptador    | Provincias                                                             |
| ------------ | ---------------------------------------------------------------------- |
| `cgcof`      | Badajoz, Burgos, La Rioja, Málaga, Salamanca, Zaragoza, Ceuta, Melilla |
| `cofcam`     | Albacete, Ciudad Real, Cuenca, Guadalajara, Toledo                     |
| `vcomm`      | Almería, Cádiz, Las Palmas, Ourense, Sevilla                           |
| `madrid`     | Madrid (la capital, todo el año; el resto de la Comunidad, solo hoy)   |
| `castellon`  | Castellón                                                              |
| `alava`      | Álava                                                                  |
| `alicante`   | Alicante                                                               |
| `cantabria`  | Cantabria                                                              |
| `murcia`     | Murcia                                                                 |
| `pontevedra` | Pontevedra                                                             |

En las demás, la respuesta lleva `cobertura: "enlace_oficial"`, `farmacias: null` y la web oficial del colegio, para
que un asistente nunca confunda «no lo sé» con «no hay ninguna de guardia». Lo mismo pasa si la web de un colegio
responde algo que no se sabe leer. Si la web no responde, es un error, nunca una lista vacía.

Diferencias deliberadas con la CLI:

- Un municipio que no aparece en la fuente da `cobertura: "enlace_oficial"` y dónde sí hay guardias, no una lista
  vacía: puede que no tenga guardia propia o que la fuente escriba su nombre de otra manera.
- Castilla-La Mancha se pide entera y se filtra aquí: su API busca `localidad` por subcadena literal y «El Acebrón»
  no encuentra «ACEBRON, EL».
- En Canarias, «hoy» y `abierta_ahora` van con la hora de las islas.
- Castelló de la Plana, Ares del Maestrat y Fuente Álamo de Murcia se relacionan con los nombres que usa su fuente
  («Castellón», «Ares del Maestre», «Fuente Alamo»).
- Pasada la medianoche, los datos abiertos de Castellón todavía traen las guardias de ayer: se pregunta entonces al
  Colegio, en vez de darlas como de hoy.
- En la Comunidad de Madrid, fuera de la capital, salen también las guardias que empezaron ayer y siguen abiertas.
- Las listas que cambian poco (el CSV anual de Madrid, el calendario de Álava, los formularios) se guardan en
  memoria, no en disco. Si renovarlas falla, se devuelve el error en vez de la copia caducada.
- Un 404 de la API de Castilla-La Mancha es un error `upstream`, como en las demás fuentes, y no `not_found`.
- Los mensajes no nombran las opciones de la línea de órdenes (`--municipio`) sino los parámetros.
- Se mantiene una petición por segundo como mucho a cada web, con un User-Agent propio.

Se queda fuera todo lo que no es una guardia: la búsqueda de medicamentos de la CLI (CIMA) va en otro servidor.

## Mantenerlo al día

Para traer un cambio de farmacias-cli, compara su diff con el módulo equivalente de `src/` y actualiza el commit de
arriba. `data/municipios.json` es la relación de municipios del INE de la CLI. `port.test.ts` comprueba con respuestas
reales capturadas (`testdata/`) y valores obtenidos de la CLI las partes donde es fácil divergir: el HTML en Latin-1
del Consejo General, los turnos de la noche anterior, la hora de Canarias y que una página ilegible no acabe como lista
vacía.

## Despliegue

Va dentro de la web, como Renfe y ALSA. Las webs de los colegios son servidores pequeños, algunos con protección
anti-bots: si una rechaza la petición, la herramienta devuelve el error y nunca intenta saltarse la protección.
