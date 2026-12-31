# aeat-cli

[aeat-cli](https://github.com/uesteibar/aeat-cli), de Unai Esteibar (MIT): la Agencia Tributaria desde la terminal,
con el certificado digital de la persona, salida JSON (`--json`) y códigos de salida estables (`aeat help errors`).
Notificaciones y sus plazos, declaraciones presentadas y sus justificantes, certificados tributarios y comprobación de
un NIF en el censo. Es un cliente no oficial. Funciona en Linux con systemd y en macOS 14 o posterior; para usarla,
instálala como dice su README.

Necesita el certificado digital de la persona. `sudo aeat setup` lo entrega a un broker, un servicio del sistema que
guarda la clave y habla con la AEAT, y después borra el `.p12` que recibió, así que hay que guardar antes una copia
fuera de la máquina. En Linux la clave va al TPM; sin TPM el setup se para, salvo con `--no-tpm`, y entonces una copia
del disco es una copia de la clave. En macOS va al llavero. La orden `aeat` y los agentes solo le piden acciones y
nunca reciben el certificado. El broker puede estar en la misma máquina o en otro dispositivo Linux. Según
[`clis/README.md`](../README.md), se ejecuta solo en local: la web no usa su certificado ni da acceso a notificaciones,
declaraciones o certificados. La web sí tiene un servidor MCP de la AEAT ([`packages/mcp/src/aeat.ts`](../../packages/mcp/src/aeat.ts)),
pero solo lee el calendario público del contribuyente. Hoy aeat-cli no tiene orden `mcp`; `aeat agent-guide` imprime la
guía para agentes.

Dos órdenes actúan en nombre de la persona. Las dos están desactivadas por defecto, y solo root las activa, en el setup
o después:

- `aeat notifications comparecer` abre una notificación. Es un acto legal: cuenta como notificada y empiezan sus
  plazos. Se activa con `sudo aeat config set notifications.comparecer on`.
- `aeat certificates request` pide a la AEAT un certificado tributario en nombre de la persona, y la AEAT lo registra.
  El broker permite 10 peticiones al día. Se activa con `sudo aeat config set certificates.request on`.

Además, `aeat notifications download` de una comunicación la marca como accedida en la AEAT; las comunicaciones no
tienen plazos ni efecto legal. Por defecto el setup no pide contraseña (`--approval agent`): el broker firma
sin preguntar, y cualquier programa de la cuenta de la persona, que el setup mete en el grupo `aeat`, puede leer sus
notificaciones, declaraciones y justificantes sin que nadie lo apruebe. El setup puede pedir una contraseña en cada uso,
pero es una opción: evita errores, aunque no frena a un programa hostil que corre con la misma cuenta.

`aeat nif check` viene activado. Busca en el censo si un NIF y un nombre de otra persona van juntos, hasta 20 veces por
hora y 100 al día. Se apaga con `sudo aeat config set nif_check off`.

`upstream/` tiene aeat-cli en el último commit revisado, que puede ir por delante de la última versión publicada. Lo
que instala cada persona lo decide su README, así que fusionar una PR que mueve `upstream/` no cambia nada para quien
la usa.
