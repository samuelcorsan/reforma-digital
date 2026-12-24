# CLIs

CLIs de terceros en las que se basan servidores MCP de Reforma Digital, una carpeta por CLI. La CLI es la pieza
base: lo que un agente hace con un servidor MCP lo hace antes la CLI desde la terminal, con salida JSON.

```
clis/<nombre>/
  upstream/   submódulo con el repositorio de la CLI, fijado en un commit
  README.md   qué hace, de dónde viene, cómo se usa como MCP y qué obliga actualizarla
```

`upstream/` es el árbol de su autor y no se edita aquí: lo nuestro va al lado. Para clonar con las CLIs, usa
`git clone --recurse-submodules`, o `git submodule update --init` en un clon que ya tengas. Nada se compila ni se
prueba todavía desde `upstream/`, y oxlint, knip y Prettier no lo analizan, así que un clon sin submódulos funciona
igual.

## Dónde se ejecuta

Propuesta, pendiente de acordar con los mantenedores: una CLI que necesita la cuenta de la persona, o que paga,
reserva, envía mensajes o presenta algo, se ejecuta solo en su máquina y con su sesión. La web (`/mcp/<id>`) sirve
solo datos públicos que no piden cuenta. Es una aplicación Next.js en TypeScript, así que una CLI en Python o Go llega
a ella como un port dentro de `packages/`, cuyo README dice qué commit de la CLI sigue.

## De CLI a MCP

La vía preferida es que la propia CLI tenga una orden `<cli> mcp` que sirva sus herramientas por stdio: así el
servidor MCP vive con la CLI y se revisa con cada actualización, y un agente lo arranca en local con
`{"command": "<cli>", "args": ["mcp"]}`. Si una CLI no la tiene, su README dice cómo se usa hoy.

## Añadir una CLI

Acuérdalo antes con su autor y con los mantenedores, y comprueba:

- **Licencia:** un fichero `LICENSE` compatible con la MIT del proyecto.
- **Salida:** JSON en cada orden y errores con un código de salida estable.
- **Cuenta:** si necesita la sesión de la persona y dónde la guarda.
- **Acciones:** qué órdenes cambian algo (pagar, reservar, enviar, presentar).
- **MCP:** si tiene una orden `mcp`.
- **Solapes:** si ya hay un servidor de la misma fuente en `packages/`.

Después añade el submódulo, fija su commit y escribe su `README.md`:

```sh
git submodule add -b main https://github.com/<autor>/<repositorio>.git clis/<nombre>/upstream
git -C clis/<nombre>/upstream checkout <commit>
git add clis/<nombre>/upstream
```

Crea la rama desde `main`. Si mientras tanto se fusiona otra CLI, `.gitmodules` chocará, porque las dos añaden su bloque
al final: actualiza tu rama con `main` y conserva los dos bloques, en cualquier orden.

## Actualizaciones

Dependabot revisa los submódulos cada semana y abre una PR que mueve cada uno al último commit de la rama de
`.gitmodules`. Se revisa leyendo el diff de la CLI, que es código de terceros. El README de cada CLI dice qué implica.
