# indexa-cli

[indexa-cli](https://github.com/dumenac/indexa-cli), de Domenec Mele (MIT): tu propia cuenta de Indexa Capital desde la
terminal. Cartera, rentabilidad, movimientos, resultados fiscales, facturas y documentos, además de carteras modelo y
estadísticas de Indexa. Es un cliente no oficial de la API REST v1, que Indexa documenta en su web. Funciona en Linux,
macOS y Windows, con Python 3.11 o posterior o con el binario de cada versión; para usarla, instálala como dice su
README.

La salida es JSON (con `--json` en las órdenes que dibujan tablas), salvo en `auth login`, `auth logout`,
`config set-account` y `config set-base-url`, que solo escriben texto. Los errores salen como texto por stderr, con
código 1 si falla la API, la red o la configuración, o si falta el token, y 2 si los argumentos o la entrada no son
válidos.

Necesita la cuenta de la persona: `indexa auth login` pide un token de API, que se genera en la web de Indexa, y lo
guarda en texto plano en `~/.config/indexa/config.toml`. En Linux y macOS el fichero tiene permisos `0600`, pero
cualquier programa que ejecute la persona puede leerlo. Con la variable `INDEXA_API_TOKEN` no hace falta guardarlo.
`auth login` también admite usuario, documento y contraseña, pero solo junto a un token de plataforma. `auth status` y
`config show` enseñan solo el principio y el final del token; `auth refresh --json` imprime entero el nuevo, y
`auth refresh` lo guarda si el anterior venía del fichero. Por eso, según [`clis/README.md`](../README.md), se ejecuta
solo en local y la web no tiene servidor MCP de Indexa. Hoy indexa-cli no tiene orden `mcp`.

El token se envía a la URL base configurada, que puede ser cualquier servidor HTTPS: un agente no debería cambiarla con
`config set-base-url`, `--base-url` ni `INDEXA_BASE_URL`.

Estas órdenes cambian algo: en `account`, `request-cash` (retira dinero), `add-contribution` (programa aportaciones),
`add-transfer` (pide un traspaso), `add-bank-account`, `add-holder`, `upload-document` y `upload-bank-document`; en
`profiles`, `create`, `update` y `open-account`; `users create`; y `api`, que envía cualquier método a cualquier ruta.
Ninguna pide confirmación ni tiene `--dry-run`. Si no se indica la cuenta, las de `account` usan `INDEXA_ACCOUNT`, la
predeterminada o, si la persona solo tiene una, esa. Según el README de indexa-cli, los tokens que se generan en la web
de Indexa son de solo lectura y con ellos estas órdenes reciben un 403. Con un token que permita escribir, un agente
podría mover dinero sin que nadie lo apruebe: dale solo uno de lectura.

`upstream/` tiene indexa-cli en el último commit revisado, que puede ir por delante de la última versión publicada. Lo
que instala cada persona lo decide su README, así que fusionar una PR que mueve `upstream/` no cambia nada para quien la
usa.
