# Contribuir

Sigue [Desarrollo](README.md#desarrollo) para instalar el monorepo. Las aplicaciones de `apps/` componen las capacidades de `packages/`. Importa cada paquete por sus exportaciones públicas y declara la dependencia en el workspace consumidor. `pnpm check:workspaces` comprueba esos límites. Conserva los submódulos de [clis](clis) en sus versiones fijadas.

Para cambios visuales consulta [DESIGN.md](DESIGN.md) y adjunta capturas comparables en móvil y escritorio. Para datos parlamentarios consulta [docs/congreso.md](docs/congreso.md). Verifica las fuentes y distingue la ausencia de datos de un fallo al obtenerlos.

## Comprobaciones

`pnpm check` ejecuta Oxlint con tipos, los límites del monorepo, Knip, TypeScript, Vitest y la compilación. Ejecuta también `pnpm format:check` y `pnpm test:e2e` para el navegador. En ingesta usa `uv run --project apps/ingestion --locked python -m pytest apps/ingestion/tests`.

La configuración está en `oxlint.config.ts`. Solo carga el plugin anti-slop de Ultracite; no hereda sus presets completos. Las reglas de hooks se aplican a JSX/TSX, para no confundir el callback `use` de las fixtures de Playwright con un hook. Si añades hooks en archivos `.ts` o `.js`, amplía ese alcance al código React correspondiente. Oxlint y Ultracite tienen versiones exactas; comprueba el lint del repositorio completo al actualizarlas.

Corrige la causa de cada diagnóstico. No añadas casts, wrappers, renombres ni comentarios de desactivación para esquivar una regla. Un cambio de reglas o alcance debe formar parte del objetivo autorizado de la PR.

## Revisión de código

Una PR se fusiona cuando:

1. El check `check` del CI está en verde.
2. Todos los comentarios de revisión están resueltos: arreglados o contestados con un motivo. GitHub no deja fusionar con conversaciones abiertas.
3. Si toca una ruta de [CODEOWNERS](.github/CODEOWNERS) (Congreso e ingesta, CI y configuración de tests, reglas de lint, instrucciones y hooks de los agentes, seguridad o base de datos), su propietario la ha aprobado.

En la PR no hay revisión automática, así que la revisión de correctitud la hace quien escribe el cambio antes de abrirla: en una sesión nueva, con contexto limpio y, a ser posible, con el modelo que no lo escribió (`/code-review` en Claude Code o `/review` en Codex). Sigue las [Code Review Rules](AGENTS.md#code-review-rules). Después pasa Ponytail Review para la simplicidad.

Para revisar una PR, lee en este orden: la descripción y sus evidencias, los cambios en los tests, los contratos (tipos públicos, esquemas y rutas), los comentarios abiertos y, por último, el resto del diff. Si pasa de unas 1.500 líneas escritas a mano, pide que se divida.
