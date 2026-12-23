# naturgy-cli

[naturgy-cli](https://github.com/Jotis86/naturgy_cli), de Juan Duran (MIT): tu propia cuenta del Área Clientes de
Naturgy España desde la terminal, con salida JSON y códigos de salida estables. Titular, suministros y contratos (con su
CUPS y su tarifa), consumo de luz, gas y solar, lecturas, facturas y sus PDF, deuda pendiente, reclamaciones y batería
virtual. Es un cliente no oficial de una API sin documentar (`omegav2.naturgy.es`). Necesita Python 3.12 o posterior y
funciona en macOS y Linux; para usarla, instálala como dice su README.

Necesita la cuenta de la persona: `naturgy auth login` pide el NIF/NIE y la contraseña, usa la contraseña en una sola
petición sin guardarla y guarda la sesión en un fichero JSON con permisos `0600` en su máquina
(`~/.config/naturgy-cli/tokens.json` por defecto). La API no permite renovar la sesión, que dura alrededor de un día.
`naturgy auth import` acepta en su lugar la sesión copiada del navegador. Por eso, según
[`clis/README.md`](../README.md), se ejecuta solo en local y la web no tiene servidor MCP de Naturgy. Hoy naturgy-cli
no tiene orden `mcp`; trae una skill para agentes en `skills/naturgy/SKILL.md`.

Una orden cambia algo: `naturgy invoices claim` presenta una revisión de factura a Naturgy. En una terminal pide
confirmación; fuera de ella solo la envía con `--yes`, que es como la llamaría un agente. `--dry-run` no envía nada.
Antes de enviar comprueba que no haya ya una reclamación abierta, y nunca reintenta un envío. `--raw` añade a la salida
el objeto original de la API, con datos personales.

`upstream/` tiene naturgy-cli en el último commit revisado, que puede ir por delante de la última versión publicada. Lo
que instala cada persona lo decide su README, así que fusionar una PR que mueve `upstream/` no cambia nada para quien la
usa.
