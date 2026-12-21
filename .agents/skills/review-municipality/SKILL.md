---
name: review-municipality
description: Revisa una implementación municipal antes de enseñarla o publicarla.
---

Recorre inicio, trámites, contacto y turismo con teclado y en 390, 768 y 1440 px. Revisa resultados de axe, contraste, imágenes, pesos, enlaces y fuentes. Busca «instancia» en Higuera y compara la ficha con su Markdown y el índice. En una instancia local aislada guarda un borrador, publícalo, retíralo y detén el CMS.

## Aceptación

Solo aparece la versión pública, con fuentes absolutas, y el portal sigue disponible tras detener el editor. Documenta errores por URL, tamaño y pasos. Distingue una comprobación automática de una auditoría WCAG completa.

## Verificación

Desde la raíz, sustituye el identificador de ejemplo por el de la instalación.

```sh
export MUNICIPIO=higuera-de-albalat
pnpm municipios:build
pnpm municipios:check
pnpm check
```
