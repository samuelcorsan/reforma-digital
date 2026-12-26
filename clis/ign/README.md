# ign-cli

[ign-cli](https://github.com/germanpadua/ign-cli), de Germán Padua (MIT): CLI _agent-first_ en
Python (`>= 3.11`) para consultar los servicios geoespaciales oficiales de España (**IGN, CNIG,
IDEE, CartoCiudad, Catastro estatal INSPIRE y catálogos WMS autonómicos y municipales**), con salida
JSON/NDJSON por defecto, errores JSON en `stderr`, códigos de salida estables (`0–7`, `130`),
atribución obligatoria en `meta.attribution` y `--dry-run`. El núcleo depende únicamente de
`click>=8.1`, `httpx>=0.27` y la biblioteca estándar (sin GDAL, `rasterio`, `geopandas` ni `Pillow`
en el núcleo). Publicada en PyPI (`ign-cli`); para uso en local, sigue su `README.md`.

No requiere cuenta, registro ni clave de API y todas las consultas remotas son de solo lectura
(`GET`). Mantiene una caché local XDG opcional (desactivable con `--no-cache` o
`IGN_CLI_NO_CACHE=1`). Solo escribe ficheros locales cuando la persona lo solicita explícitamente
con `--out` (escrituras atómicas con validación previa de GeoJSON/PNG/JPEG/GeoTIFF y protección sin
`--force`) o al actualizar instantáneas de catálogos con `ign providers refresh`. No automatiza
descargas protegidas por reCAPTCHA (p. ej. teselas LiDAR LAZ del Centro de Descargas del CNIG).

`ign mcp` (extra opcional `ign-cli[mcp]`) expone un servidor MCP por stdio estrictamente de solo
lectura con **13 herramientas**: `bounds`, `buildings`, `elevation`, `geocode`, `landcover`, `ortho`
(solo catálogo y cobertura), `parcel`, `profile`, `quakes`, `reverse`, `search`, `timeline` y
`transform`. Excluye parámetros de fichero (`--out`, `--force`, `--world-file`, `--points`,
`--track`), ejecuta cada invocación con `--no-cache` y no realiza escrituras en disco. Un agente
local lo inicia con `{"command": "ign", "args": ["mcp"]}` (o `uvx --from "ign-cli[mcp]" ign mcp`).

## Límites y fuentes de datos

- **Servicios estatales (CC-BY 4.0 `scne.es`):** `api-processes.idee.es` (elevación MDT/MDS,
  perfiles topográficos GPX/GeoJSON y transformación de coordenadas), `api-features.ign.es` (límites
  administrativos y topónimos NGBE), `api-features.idee.es` (ocupación del suelo SIOSE AR 2017 con
  las 47 etiquetas CODIIGE), `www.ign.es` (WMS mapa base, PNOA actual/histórico y GeoRSS sísmico de
  10 días), `servicios.idee.es` (WCS 2.0.1 MDT/MDS y mallas 3D OBJ/STL), `www.cartociudad.es`
  (geocodificación directa e inversa) y `ovc.catastro.meh.es` (WFS INSPIRE de parcelas y huellas de
  edificios).
- **Ortofotos autonómicas y municipales:** registro declarativo de 22 proveedores WMS (PNOA, las 17
  comunidades autónomas y Ayuntamiento de Madrid) con `providers list/info/check/refresh`, buscador
  `timeline`, comparativas (`--compare`, extra `images`) y generador `atlas` de visores HTML
  autónomos sin conexión (CSP `default-src 'none'`). Las condiciones de reutilización y coberturas
  varían por proveedor y se incluyen en `meta.attribution`. GRAFCAN (Canarias) se excluye de las
  descargas masivas en `timeline`/`atlas`.
- **Catastro estatal:** solo cubre régimen común (excluye los catastros forales de Navarra, Álava,
  Bizkaia y Gipuzkoa) y datos geométricos/públicos sin titularidad.
- **Límites técnicos:** WMS/WCS limitados a `4096×4096 px`; validación estructural completa en
  stdlib para PNG no entrelazado de 8 bits, JPEG baseline `SOF0` y GeoTIFF.

## Solapes

Coexiste con piezas ya presentes en el monorepo y aporta cobertura cartográfica/ráster que no existe
actualmente en `packages/` ni `clis/`:

- **`clis/ign-geodesia` y `clis/sismo`:** solape parcial en `search` (topónimos NGBE) y `quakes`
  (feed GeoRSS de 10 días); aquellas ofrecen cobertura especializada en redes geodésicas/visor NGBE
  y vigilancia sísmica ampliada.
- **`packages/mcp/src/catastro.ts` y `municipios.ts`:** solape parcial en consultas de Catastro y
  municipios; `ign-cli` añade consultas WFS INSPIRE de parcelas y huellas de edificios con
  exportación GeoJSON.
- **Aporte diferencial:** ortofotos históricas y actuales de 22 proveedores WMS (PNOA + 17 CCAA +
  Madrid), `timeline`, visor `atlas` HTML autónomo offline, mapas base (`map`), recortes MDT/MDS
  GeoTIFF (`dem`), mallas 3D (`terrain`), cubiertas SIOSE AR / CODIIGE (`landcover`), World Files y
  comparativas visuales.

## Al mover `upstream/`

`upstream/` apunta al último commit revisado de `ign-cli` (`v0.2.0`). Al revisar actualizaciones de
Dependabot, verificar que `src/ign_cli/commands/agents.py` (`READ_ONLY` y `schema(..., remote=True)`)
mantiene exclusivamente herramientas de solo lectura sin acceso a escritura en disco, que
`src/ign_cli/http.py` conserva solo peticiones `GET` con control de redirecciones y que
`pyproject.toml` mantiene el núcleo ligero (`click`, `httpx` y biblioteca estándar) sin automatizar
servicios protegidos por reCAPTCHA.
