# digimobil-cli

[digimobil-cli](https://github.com/saam-rk/digi-mobil-cli), de saam-rk (MIT): tu propia cuenta de Mi DIGI (DIGI
Mobil España) desde la terminal, con salida JSON y códigos de salida estables. Datos móviles restantes, saldo y
recargas de prepago, facturas y sus PDF, líneas, fibra, servicios y notificaciones. Tiene también una aplicación
interactiva en la terminal (`digi`). Es un cliente no oficial de una API sin documentar. Necesita Python 3.10 o
posterior; para usarla, instálala como dice su README. Solo se ha probado en Windows 11 con Chrome.

Necesita la cuenta de la persona: `digi auth login` abre Mi DIGI en una ventana de un navegador basado en Chromium,
la persona inicia sesión en la web oficial y la CLI reutiliza esa sesión, sin ver nunca la contraseña. Sin navegador,
`digi auth login --paste` acepta la cabecera `Cookie`. La sesión se guarda en un fichero de su carpeta de usuario y
dura 15 minutos desde su última renovación; caducada, las órdenes terminan con `auth_expired` (código 3). Como usa
la cuenta, según [`clis/README.md`](../README.md), se ejecuta solo en local y la web no tiene servidor MCP de DIGI. Hoy digimobil-cli
no tiene orden `mcp`.

Ninguna orden cambia nada en la cuenta: solo lee. `digi auth logout` borra la sesión guardada en la máquina.

`upstream/` tiene digimobil-cli en el último commit revisado. Lo que instala cada persona lo decide su README, así que
fusionar una PR que mueve `upstream/` no cambia nada para quien la usa.
