# wallapop-cli

[wallapop-cli](https://github.com/Microck/wallapop-cli), de Microck (MIT): Wallapop desde la terminal, con salida JSON
y códigos de salida estables. Búsquedas con todos los filtros de la web, fichas de anuncios y vendedores, avisos
(«watches») de búsquedas, anuncios y vendedores, chat con vendedores y gestión de tus propios anuncios. Es un cliente no
oficial: las condiciones de Wallapop prohíben bots y scraping, y la sanción prevista es la suspensión de la cuenta. Es
un binario de Go para Linux, macOS y Windows; para usarla, instálala como dice su README.

Buscar y ver anuncios o vendedores no pide cuenta. Favoritos, búsquedas guardadas, chat, tus anuncios y `me` sí:
`wallapop auth login` importa la cookie de sesión que la persona exporta de su navegador y la guarda cifrada en su
máquina, en el motor de sesión Galleton que trae el binario. Por eso, según [`clis/README.md`](../README.md), se
ejecuta solo en local.

`wallapop mcp` sirve un servidor MCP por stdio con cuatro herramientas de lectura: `search`, `item_show`, `user_show` y
`watch_check`, que además envía los avisos a los destinos configurados. Las de chat están escritas pero desactivadas con
la constante `chatToolsEnabled` de `internal/mcp/tools.go`. Las de gestión de anuncios (`item reserve`, `reactivate`,
`sold`, `delete`, `create` y `edit`) no son herramientas: el servidor responde que las ejecute la persona.
`wallapop mcp install claude-code|codex|cursor` añade la entrada a la configuración del agente.

Estas órdenes cambian algo en la cuenta y no están en el MCP: en `chat`, `send`, `start`, `open`, `archive`, `offer` y
`offer decline`; en `item`, `favorite`, `unfavorite` y las de gestión de anuncios. `item sold` e `item delete` piden
confirmación en una terminal; fuera de ella solo actúan con `--yes`.

`upstream/` tiene wallapop-cli en el último commit revisado, que puede ir por delante de la última versión publicada.
Lo que instala cada persona lo decide su README, así que fusionar una PR que mueve `upstream/` no cambia nada para
quien la usa. Al revisarla, comprueba `chatToolsEnabled`: si pasa a `true`, el MCP ofrece `chat_send` y `chat_start`,
que envían mensajes a otras personas.
