# sismo-cli

[sismo-cli](https://github.com/AbrahamCete/sismo-cli), de AbrahamCete (MIT): consulta terremotos
recientes y vigilancia sísmica en España a partir de las fuentes públicas de IGN Sismología
(`www.ign.es`), con salida JSON por defecto y códigos de salida estables. Incluye terremotos
recientes en España, Canarias, Antártida y destacados mundiales (`recent`), búsqueda geográfica
por radio Haversine (`near`), vigilancia sísmica de Canarias con enlaces a señales sísmicas
(`canarias`), lectura del feed oficial GeoRSS XML de 10 días (`feed`), detalle por `evid`
(`event`) y servidor MCP (`mcp`). Produce binarios autónomos de Go (`CGO_ENABLED=0`) sin
dependencias externas para Linux, macOS y Windows; para uso local, consulta su README.

No requiere cuenta ni clave de API y no guarda sesiones, cookies ni ficheros locales. Solo realiza
peticiones HTTP `GET` de solo lectura: ninguna orden modifica datos ni instala servicios en segundo
plano, bloquea redirecciones entre distintos esquema, host o puerto, y nunca intenta sortear
CAPTCHAs ni protecciones anti-bot.

`sismo mcp` expone por stdio cinco herramientas de solo lectura (`readOnlyHint: true`,
`destructiveHint: false`, `idempotentHint: true`, `openWorldHint: true`): `sismo_recent`,
`sismo_near`, `sismo_canarias`, `sismo_feed` y `sismo_event`. Un agente lo arranca en local con
`{"command": "sismo", "args": ["mcp"]}`.

## Límites y fuente de datos

- Dos fuentes públicas del Instituto Geográfico Nacional (`https://www.ign.es`):
  - Feed oficial GeoRSS XML de 10 días (`/ign/RssTools/sismologia.xml`): solo publica terremotos
    notables por encima del umbral del IGN (p. ej., ~16 eventos de magnitud ~2,6–3,6 en 10 días
    frente a cientos en el visor); usa `recent` / `sismo_recent` para microsismicidad completa.
  - Paquete público del visor (`/web/resources/sismologia/tproximos/todos_visualizadores.js`):
    `spain` (`tproximos`, ~30 días), `canarias` (`tproximos_canarias`, ~90 días), `antarctica`
    (`tproximos_antartida`, ~1 año, solo UTC) y `world` (`tmundiales`, destacados, solo UTC).
- **Canarias**: `tproximos_canarias` se conserva tal como lo publica el IGN (incluye algunos
  eventos atlánticos próximos a la Península) y solo aporta sismicidad y enlaces a señales
  sísmicas (`onda`); no publica un nivel oficial de alerta volcánica (semáforo volcánico).
- **Caché y cobertura**: el visor JS está sujeto a caché CDN del IGN y el cliente mantiene en
  proceso una caché de hasta 60 s solo para instantáneas validadas. Pedir `--days` por encima de
  la ventana del conjunto añade un aviso en `warnings`; `--min-mag` avisa si excluye eventos sin
  magnitud legible y falla con error de origen (código `1`) si ninguno tiene magnitud parseable.
- **Normalización y seguridad**: `SISMO_BASE_URL` se restringe a hosts loopback sin proxy; `event`
  fusiona coincidencias entre conjuntos registrando discrepancias en `quality_notes`/`warnings` y
  solo devuelve código `3` (`not_found`) tras ausencia concluyente en visor y feed; emite fechas
  RFC 3339 UTC y hora local IANA (`Europe/Madrid` / `Atlantic/Canary`) para España/Canarias;
  reintenta una vez en `5xx`/red respetando `Retry-After` acotado y corta sin reintentar en
  `403`/`429`. Los datos del IGN están sujetos a revisión sísmica continua.

## Solapes

No se ha encontrado otro servidor MCP ni CLI mantenida de IGN Sismología en `packages/` ni en
`clis/`.

## Qué obliga a actualizarla

- Cambios en la URL o variables de `todos_visualizadores.js` (`tproximos`, `tproximos_canarias`,
  `tproximos_antartida`, `tmundiales`) o en el formato de `/ign/RssTools/sismologia.xml`.
- Al revisar actualizaciones de `upstream/`, verificar que `internal/mcp/server.go` y
  `internal/sismo/client.go` mantienen únicamente consultas `GET` de solo lectura y que `go.mod`
  sigue sin dependencias externas.
