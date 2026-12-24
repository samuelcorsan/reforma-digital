# alsa-cli

[alsa-cli](https://github.com/ahorrandocon20/alsa-cli), de ahorrandocon20 (MIT): paradas, horarios y precios de los
autobuses de ALSA desde la terminal, con salida JSON, y la posición y el retraso estimado de los autobuses de hoy desde
«Localiza tu bus». Los errores de `bus`, `stations` y `track` salen en JSON por stderr con código de salida 1. Es un
cliente no oficial de la API sin documentar de `www.alsa.es`. Para pasar la protección anti-bots de Imperva que hay
delante, se hace pasar por Chrome (`curl_cffi` con `impersonate="chrome"`); `packages/alsa` nunca intenta saltarla.
Necesita Python 3.12 o posterior y no pide cuenta. Para
usarla en local, sigue su README.

Tiene servidor MCP propio, `alsa-mcp` (se instala con el extra `mcp`), con tres herramientas de solo lectura:
`search_bus`, con el mismo JSON que `alsa bus --format json`, `track_bus`, con el mismo que `alsa track --format json`,
y `search_stations`, con el mismo que `alsa stations`. Un agente lo
arranca en local con `{"command": "alsa-mcp"}`. No es una orden `alsa mcp`, la vía de [`clis/README.md`](../README.md).

Ninguna orden paga ni reserva. Desde la TUI, la opción de comprar abre un Chrome con un perfil propio de alsa-cli y lo
controla: busca, elige en la sesión de alsa.es el bus y la tarifa escogidos y lo deja en la página de datos de
pasajeros. Los datos y el pago los completa la persona en esa web. Sin Chrome, abre los resultados en el navegador.

Ese Chrome queda abierto con el puerto de depuración remota (CDP) y su perfil en `~/.cache/alsa-cli/chrome`: mientras
siga abierto, cualquier programa de la máquina puede controlarlo, también donde se escriben los datos y la tarjeta.
Hay que cerrarlo después de pagar.

## Solape con `packages/alsa`

El servidor MCP de `https://reforma-digital.es/mcp/alsa` no sale de esta CLI: es un port a TypeScript de
[queguagua](https://github.com/joseluissaorin/queguagua), ver [`packages/alsa`](../../packages/alsa). Cubre la
búsqueda de paradas y de viajes, y deja fuera «Localiza tu bus». alsa-cli añade ese seguimiento en vivo
(`alsa track` y `track_bus`): no todos los autobuses devuelven posición, y el retraso es una estimación.

`upstream/` tiene alsa-cli en el último commit revisado. Fusionar una PR que lo mueve no cambia el servidor de la web
ni lo que instala quien usa alsa-cli, que lo decide su README.
