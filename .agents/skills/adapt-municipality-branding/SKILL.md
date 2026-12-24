---
name: adapt-municipality-branding
description: Adapta escudo, fotografía, color y tipografía local al sistema Sol de Reforma Digital.
---

Comprueba autor, permiso y licencia. Coloca el escudo en `assets/escudo.svg` y su crédito en `config.json`. Usa imágenes con descripción, autor, licencia y fuente. Cambia solo los tokens locales en `theme.css`, por ejemplo `:root { --brand: #15533d; }`. Reutiliza las fuentes y primitivas de `packages/design`.

## Aceptación

Comprueba nombre, color y escudo en el portal y en `cms.<dominio>/acceso`. Guarda vistas de 390, 768 y 1440 px. Comprueba foco, zoom, contraste AA, textos largos y el recorte de la fotografía. La variante sin escudo debe seguir siendo legible.

## Verificación

Desde la raíz, sustituye el identificador de ejemplo por el de la instalación.

```sh
export MUNICIPIO=higuera-de-albalat
pnpm municipios:build
pnpm municipios:check
pnpm check
```
