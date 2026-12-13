# vinted-cli

[vinted-cli](https://github.com/Microck/vinted-cli), de Microck (MIT): Vinted desde la terminal, con salida JSON y
códigos de salida estables. Búsquedas con todos los filtros de la web, fichas de artículos y miembros, avisos
(«watches») de búsquedas, artículos y vendedores, chat y ofertas, y gestión de tus propios artículos. Es un cliente no
oficial: las condiciones de Vinted prohíben el acceso automatizado y el scraping, y la sanción prevista es restringir o
cerrar la cuenta. Para no provocar bloqueos, limita cada orden o llamada MCP a 60 peticiones y, tras un bloqueo, deja de
contactar con Vinted al menos 6 horas. Es un binario de Go para Linux, macOS y Windows; para usarla, instálala como
dice su README.

Buscar y ver artículos o miembros no pide cuenta. Favoritos, búsquedas guardadas, chat, ofertas, tus artículos y `me`
sí: `vinted auth login` importa las cookies de sesión que la persona exporta de su navegador. Con `--browser`, en
cambio, abre un Chrome aislado (necesita Chrome o Chromium y escritorio gráfico), lo controla por su puerto de
depuración, lee sus cookies cuando la persona inicia sesión y luego lo cierra. Las guarda en su máquina, en el motor de
sesión Galleton que trae el binario. Galleton las cifra, pero si no se define `GALLETON_MASTER_KEY` la clave está en
`master.key`, en la misma carpeta: quien pueda leer esa carpeta puede usar la sesión. Tras `auth login` en una
terminal, la CLI pregunta «keep this login alive in the background? [Y/n]», con el sí por defecto. El sí instala un
servicio que arranca al iniciar sesión en el sistema (launchd, systemd o schtasks) y renueva la sesión sin que la
persona lance ninguna orden; se quita con `vinted auth service disable`. Por eso, según
[`clis/README.md`](../README.md), se ejecuta solo en local.

`vinted mcp` sirve un servidor MCP por stdio con 14 herramientas de lectura: búsqueda y filtros, artículos, miembros,
categorías, marcas, tu perfil y favoritos, búsquedas guardadas, la lista y el contenido de los chats, y `watch_check`,
que además envía los avisos a los destinos configurados. Las órdenes que escriben un mensaje, hacen o responden una
oferta, reservan un artículo para un comprador o cambian tus artículos o favoritos no son herramientas; si se le piden,
el servidor responde que no las ofrece. `vinted mcp install claude-code|codex|cursor` añade la entrada a la
configuración del agente.

Estas órdenes cambian algo en la cuenta y no están en el MCP: en `chat`, `send`, `start`, `open`, `offer`,
`offer accept`, `offer decline` y `reserve`; en `item`, `favorite`, `unfavorite`, `create`, `edit`, `delete`, `hide`,
`unhide`, `draft-edit` y `draft-publish`. `item delete` e `item draft-publish` piden confirmación en una terminal; fuera
de ella solo actúan con `--yes`.

`upstream/` tiene vinted-cli en el último commit revisado, que puede ir por delante de la última versión publicada.
Lo que instala cada persona lo decide su README, así que fusionar una PR que mueve `upstream/` no cambia nada para
quien la usa. Al revisarla, comprueba que `listTools()` y `withheld` en `internal/mcp/tools.go` siguen coincidiendo con
lo que dice este README.
