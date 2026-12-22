# alicante-cli

[alicante-cli](https://github.com/aam9063/alicante-cli), de aam9063 (MIT): el Ayuntamiento de Alicante desde la
terminal, con salida JSON y códigos de salida estables. Trámites, cita previa, normativa, boletines, transporte,
vivienda, deportes y dinero, leídos de lo que el Ayuntamiento publica o deja consultar sin identificarse. Es un
binario de Go para Linux, macOS y Windows; para usarlo en local, sigue su README. No pide cuenta y ya trae su propio
servidor MCP, `alicante mcp`, por stdio o HTTP con token.

`upstream/` tiene alicante-cli en el último commit revisado (`d94f25c`, versión 0.2.0). El servidor MCP de
`https://reforma-digital.es/mcp/alicante` es un port a TypeScript, [`packages/alicante`](../../packages/alicante)
(llega en la [PR 373](https://github.com/samuelcorsan/reforma-digital/pull/373)), que sigue ese mismo commit y cubre,
de momento, la cita previa: `servicios_cita` (`appointments_services`), `huecos_cita` (`appointments_slots`),
`proximo_hueco` (`appointments_next`) y `ver_cita` (`appointment_show`). El resto de herramientas de solo lectura
está pendiente de portar.

Se quedan fuera del port `appointments_book`, `appointments_cancel`, `watch_add`, `watch_run`, `watch_remove` y
`tramitar_*`: escriben en la fuente, piden la sesión de la persona con Cl@ve o certificado o conducen un navegador.
La web, según [`clis/README.md`](../README.md), solo sirve datos públicos de lectura.

## Al mover `upstream/`

Fusionar una PR que mueve `upstream/`, como las de Dependabot, no cambia el servidor: el port sigue en el commit de
arriba hasta que alguien trae los cambios. Lo pendiente de portar, tras `git submodule update --init`:

```sh
git -C clis/alicante/upstream log --oneline d94f25c..HEAD -- internal
```
