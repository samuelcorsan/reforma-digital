# Cambios

## 0.1.0 · En desarrollo

- Se retira la app de escritorio (`apps/desktop`), su agente (`packages/agent`, `pnpm eval:agent`) y su servidor (`/api/escritorio`). `/escritorio` redirige a la biblioteca MCP (`/developers/mcp`). Las apps instaladas dejan de funcionar y la migración `0008_retire_request_buckets` borra los contadores de gasto que usaba.
- Se retiran la extensión de navegador y el antiguo buscador. Se conservan las publicaciones anteriores y las migraciones históricas.
