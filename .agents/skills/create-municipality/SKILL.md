---
name: create-municipality
description: Añade un portal a la instalación compartida sin modificar el framework ni crear un workspace por municipio.
---

Verifica nombre, provincia y las dos URL HTTPS con el ayuntamiento. Elige un identificador en kebab-case y ejecuta `pnpm municipios:new villa-ejemplo "Villa Ejemplo" Cáceres https://villa.example.org https://sede.example.org` con esos datos. El comando debe rechazar colisiones. Cambia el origen en `config.json` antes de desplegar. Verifica que el ayuntamiento controla el dominio y su subdominio `cms.`. Configura ambos en el proxy con certificados propios y crea un administrador propio con `pnpm municipios:setup` según `docs/municipios/README.md`. Conserva la marca de propuesta independiente.

## Aceptación

La nueva carpeta genera portada y Markdown propios sin enlaces, escudo o contactos de Higuera. Revisa `git diff` y comprueba que no hay cambios de código compartido.

## Verificación

Desde la raíz, sustituye el identificador de ejemplo por el de la instalación.

```sh
export MUNICIPIO=higuera-de-albalat
pnpm municipios:build
pnpm municipios:check
pnpm check
```
