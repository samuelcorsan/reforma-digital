# emt-madrid-cli

[emt-madrid-cli](https://github.com/Nleovidia1514/emt-madrid-cli), de Leonardo Baron (MIT): los autobuses de la EMT de
Madrid y las estaciones de BiciMAD desde la terminal, con salida JSON y códigos de salida estables. Llegadas en tiempo
real, búsqueda de paradas por nombre o cerca de un punto, paradas con su primer y último autobús y frecuencias, líneas
en servicio y sus paradas en orden, avisos del servicio, y estaciones de BiciMAD por nombre o distancia, con sus bicis y
anclajes libres. Los errores salen en JSON por stderr, con código 1 si falla EMT, BiciMAD o la red, 2 si la orden no es
válida, 3 si faltan las credenciales, no se pueden usar o EMT las rechaza y 4 si no existe la parada, la línea o la
estación. Está escrita en TypeScript y necesita Node.js 22.18 o posterior; para usarla, instálala como dice su README.

No es de EMT, pero tampoco usa una API sin documentar: los autobuses salen de la API oficial de
[EMT MobilityLabs](https://mobilitylabs.emtmadrid.es), documentada en https://apidocs.emtmadrid.es, y BiciMAD del feed
público [GBFS](https://gbfs.org) v3 de `madrid.publicbikesystem.net`, que no declara licencia. Las condiciones de uso
de MobilityLabs permiten reutilizar los datos si se citan como «Powered by EMT de Madrid», con enlace a
http://www.emtmadrid.es, y se conserva su fecha de actualización: cada respuesta de autobuses lleva esa cita en
`source`, y la hora de EMT en `updated_at` salvo en `emt lines` y `emt stops near`, que EMT no fecha y dan `null`.

Las órdenes de autobuses necesitan credenciales gratuitas de MobilityLabs, el portal de desarrolladores de EMT (no la
cuenta de cliente de EMT ni la de BiciMAD): `EMT_CLIENT_ID` y `EMT_PASS_KEY` de una aplicación registrada, o
`EMT_EMAIL` y `EMT_PASSWORD` de la cuenta del portal. Solo las lee del entorno. El token de sesión vive en memoria
mientras dura el proceso y, si EMT lo da por caducado, vuelve a iniciar sesión una vez; no escribe nada en disco. Las
condiciones de EMT hacen esas credenciales personales, así que, según [`clis/README.md`](../README.md), los autobuses
se ejecutan solo en local con las de cada persona. BiciMAD no pide cuenta. La web no tiene servidor MCP de EMT ni de
BiciMAD, y nada en `packages/` usa estas fuentes.

Tiene orden `emt mcp`, la vía de [`clis/README.md`](../README.md), con nueve herramientas de solo lectura, cada una con
el mismo JSON que su orden: `find_stops`, `find_stops_near`, `get_stop`, `get_arrivals`, `list_lines`,
`get_line_stops`, `get_service_alerts`, `find_bicimad_stations` y `get_bicimad_station`. Un agente lo arranca en local
con `{"command": "emt", "args": ["mcp"]}` y las credenciales en `env`; sin ellas, las herramientas de BiciMAD siguen
funcionando.

Ninguna orden cambia nada: todas solo leen.

`upstream/` tiene emt-madrid-cli en el último commit revisado. Lo que instala cada persona lo decide su README, así que
fusionar una PR que mueve `upstream/` no cambia nada para quien la usa.
