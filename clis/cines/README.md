# CINES

[CINES](https://github.com/mugar123/cines), de Nicolás Muñoz García (MIT), consulta la cartelera de España sin
necesidad de cuenta. Busca cines, sesiones y precios orientativos en CarteleraCines.es, Tu Cine y las webs de los
exhibidores. Permite filtrar por versión y formato y calcular qué pases encajan entre la hora de salida y la de
vuelta, incluidos los trayectos y los tráileres. Las consultas devuelven JSON por defecto y usan códigos de salida
estables.

Instala la CLI con `uv tool install git+https://github.com/mugar123/cines` (Python 3.12 o posterior) y prueba
`cines search Madrid -d tomorrow --vose --text`. `cines open` puede abrir la taquilla en el navegador. Algunos enlaces
son de afiliación. La compra se completa en la web del vendedor.

Para calcular los trayectos con Google Routes, configura tu propia clave en `CINES_MAPS_KEY`. Google recibe el
origen y el destino en una petición por trayecto. Cada petición puede tener un coste. Sin clave, puedes indicar
los minutos de viaje a mano, por ejemplo, con `--ida 15 --vuelta 20`.

Si conectas Google Calendar, CINES solo consulta tu disponibilidad en el calendario principal
(`calendar.freebusy`). Las credenciales se guardan en el llavero de macOS o cifradas con DPAPI en Windows.
En Linux se usa `CINES_GOOGLE_TOKEN`.

`cines mcp` sirve 11 herramientas locales por stdio. Configura el agente con `{"command": "cines", "args": ["mcp"]}`.
`get_watchlist` lee la exportación local de Letterboxd sin iniciar sesión. `create_alert` muestra una vista previa
y solo con `confirmar: true` puede programar un aviso diario en macOS o Windows. Para detenerlo, usa
`cines avisos pausar`.

El [MCP público de CINES](https://github.com/mugar123/cines/blob/main/docs/remoto.md) ofrece las otras nueve
herramientas de solo lectura por HTTP, sin acceso al perfil local. `cines mcp --url` muestra su dirección en Cloudflare.
Lo mantiene el autor de CINES. Reforma Digital no aloja este servidor.

Al actualizar `upstream/`, comprueba si cambian las herramientas o los permisos que necesitan. Mover el submódulo
no actualiza la CLI instalada ni despliega el servidor público.
