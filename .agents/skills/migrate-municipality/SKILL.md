---
name: migrate-municipality
description: Convierte fuentes públicas municipales en la semilla editorial del CMS municipal y conserva su procedencia.
---

Usa las clases y bloques de `packages/municipios/src/index.ts`. Crea primero la sección padre y después las fichas. Para una noticia de archivo usa `kind: "noticia"`, `slug: "noticias/rehabilitacion"`, resumen propio, `source`, `date` original y `updated` del contraste. Conserva las dudas en un inventario privado o borrador. Nunca añadas pendientes al JSON publicado. Importa una sola vez en el catálogo y la biblioteca vacíos del municipio seleccionado con `pnpm municipios:seed`.

## Aceptación

Ningún dato sin validar llega a la web. Contrasta el original, la ficha y su `.md` y prueba el guardado como borrador antes de publicar.

## Verificación

Desde la raíz, sustituye el identificador de ejemplo por el de la instalación.

```sh
export MUNICIPIO=higuera-de-albalat
pnpm municipios:build
pnpm municipios:check
pnpm check
```
