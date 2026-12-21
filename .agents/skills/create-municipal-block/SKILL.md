---
name: create-municipal-block
description: Añade un tipo de bloque editorial de extremo a extremo en el editor municipal, Sol y Markdown.
---

Parte del contrato discriminado en `packages/municipios/src/index.ts`. Añade el bloque con los mismos nombres en `apps/municipios-cms/app/m/[municipio]/editar/editor.tsx`, su componente compartido y el caso de `markdown`. Por ejemplo, un aviso tiene título y cuerpo, no HTML sin validar. Comprueba que se pueden leer revisiones anteriores. Si cambia el contrato de datos, prepara la migración antes de publicarlo.

## Aceptación

Prueba el bloque en borrador, vista previa privada, publicación y retirada. Incluye una comprobación de paridad de contenido y revisa el resultado en móvil y con teclado.

## Verificación

Desde la raíz, sustituye el identificador de ejemplo por el de la instalación.

```sh
export MUNICIPIO=higuera-de-albalat
pnpm municipios:build
pnpm municipios:check
pnpm check
```
