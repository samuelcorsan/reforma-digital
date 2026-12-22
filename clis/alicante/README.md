# alicante-cli

[alicante-cli](https://github.com/aam9063/alicante-cli), de aam9063 (MIT): el Ayuntamiento de Alicante desde la
terminal, con salida JSON y códigos de salida estables. Trámites, cita previa, normativa, boletines, transporte,
vivienda, deportes y dinero, leídos de lo que el Ayuntamiento publica o deja consultar. Es un binario de Go para
Linux, macOS y Windows; para usarlo en local, sigue su README. Las consultas no piden cuenta y ya trae su propio
servidor MCP, `alicante mcp`, por stdio o HTTP con token.

`upstream/` tiene alicante-cli en el último commit revisado (`d94f25c`, versión 0.2.0).

## Qué se ejecuta solo en local

Las órdenes que escriben o usan la sesión de la persona se ejecutan solo en local, nunca desde la web:
`procedures do` trabaja en Chrome con la sesión de Cl@ve o certificado de la persona, y `appointments book` y
`appointments cancel` envían sus datos. Reservar, anular o presentar exige `--confirm`; sin ese flag, reservar y
anular son una simulación que dice lo que se enviaría.

## Al mover `upstream/`

Fusionar una PR que mueve `upstream/`, como las de Dependabot, no cambia nada más: el commit revisado de este README
sigue siendo el de arriba hasta que alguien trae los cambios. Lo pendiente de revisar, tras
`git submodule update --init`:

```sh
git -C clis/alicante/upstream log --oneline d94f25c..HEAD -- internal
```
