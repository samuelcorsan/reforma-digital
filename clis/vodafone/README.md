# vodafone-cli

[vodafone-cli](https://github.com/luisgonzaleznf/vodafone-cli), de Luis González (MIT): tu propia cuenta de Mi
Vodafone (Vodafone España) desde la terminal, con salida JSON y códigos de salida estables. Líneas y tarifas, consumo,
facturas y sus PDF, y revisiones de factura. Es un cliente no oficial de una API sin documentar. Funciona en macOS y
Linux; para usarla, instálala como dice su README.

Necesita la cuenta de la persona: `vodafone auth login` pide usuario, contraseña y un código por SMS, y guarda los
tokens en un fichero JSON en su máquina (el llavero del sistema está previsto). Por eso, según
[`clis/README.md`](../README.md), se ejecuta solo en local y la web no tiene servidor MCP de Vodafone. Hoy
vodafone-cli no tiene orden `mcp`.

Una orden cambia algo: `vodafone invoices claim` presenta una revisión de factura a Vodafone. En una terminal pide
confirmación; fuera de ella solo la envía con `--yes`, que es como la llamaría un agente. `--dry-run` no envía nada.

`upstream/` tiene vodafone-cli en el último commit revisado, que puede ir por delante de la última versión publicada.
Lo que instala cada persona lo decide su README, así que fusionar una PR que mueve `upstream/` no cambia nada para
quien la usa.
