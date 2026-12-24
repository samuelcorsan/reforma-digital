---
name: discover-municipality
description: Inventaría páginas públicas, servicios y documentos antes de migrar una web municipal.
---

Recorre únicamente enlaces públicos de inicio, sede, tablón y contacto. Anota por URL título, fecha publicada, organismo, tipo, último contraste y derechos multimedia. Distingue archivo y convocatoria abierta. Evita copiar formularios, parámetros opacos y datos personales. Ejemplo: registra el enlace permanente al tablón y el nombre de «Instancia General» cuando la ficha no tenga dirección estable.

## Aceptación

Cada sección tiene fuente o queda marcada como pendiente fuera de la semilla. Contrasta los PDF mediante `curl -IL --max-time 20 "$URL"` y revisa manualmente las redirecciones.

## Verificación

Desde la raíz, sustituye el identificador de ejemplo por el de la instalación.

```sh
export MUNICIPIO=higuera-de-albalat
pnpm municipios:build
pnpm municipios:check
pnpm check
```
