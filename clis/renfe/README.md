# renfe-cli

[renfe-cli](https://github.com/luisgonzaleznf/renfe-cli), de Luis González (MIT): estaciones, horarios, precios y
retrasos en directo de Renfe desde la terminal, con salida JSON. Necesita Python 3.12 o posterior y no pide cuenta.
Para usarla en local, sigue su README.

`upstream/` tiene renfe-cli en el último commit revisado. El servidor MCP de `https://reforma-digital.es/mcp/renfe`
es un port a TypeScript, [`packages/renfe`](../../packages/renfe), que sigue el commit que cita su README. El port
cubre `stations`, `search`, `status` y `delays`. Se quedan fuera `open`, que abre el navegador, `watch`, que no
termina, y `checkout`, que compra en Chrome. Hoy renfe-cli no tiene orden `mcp`.

## Al mover `upstream/`

Fusionar una PR que mueve `upstream/`, como las de Dependabot, no cambia el servidor: el port sigue en su commit hasta
que alguien trae los cambios («Mantenerlo al día» en [su README](../../packages/renfe/README.md)). Lo pendiente de
portar, tras `git submodule update --init`:

```sh
git -C clis/renfe/upstream log --oneline <commit del port>..HEAD -- src
```
