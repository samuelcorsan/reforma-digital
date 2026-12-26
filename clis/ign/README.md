# ign-cli

[ign-cli](https://github.com/germanpadua/ign-cli), de Germán Padua, es una CLI en Python 3.11+
con licencia MIT para consultar cartografía oficial de España. El núcleo usa Click, HTTPX y la
biblioteca estándar. La [versión 0.2.0](https://pypi.org/project/ign-cli/0.2.0/) se puede probar
sin instalarla de forma permanente.

```sh
uvx --from ign-cli==0.2.0 ign ortho --list-providers
uvx --from ign-cli==0.2.0 ign elevation --lat 40.4168 --lon -3.7038 --dry-run
uvx --from 'ign-cli[mcp]==0.2.0' ign mcp
```

Las consultas devuelven JSON o NDJSON, con atribución en cada respuesta. Los errores se escriben
en JSON en `stderr` con códigos de salida estables. No requiere cuenta ni clave de API. Usa `GET`
para leer datos y `POST` para cálculos de elevación, perfiles y transformaciones de coordenadas.
Ninguna operación modifica datos remotos. No automatiza descargas protegidas por reCAPTCHA.

La caché XDG se desactiva con `--no-cache` o `IGN_CLI_NO_CACHE=1`. Las exportaciones usan `--out`
y exigen `--force` para sustituir ficheros. `ign providers refresh` actualiza catálogos locales.
Las direcciones y coordenadas se envían a los servicios consultados. Evita ubicaciones sensibles.

El extra `mcp` habilita un servidor local por stdio. Con el extra instalado, configura el cliente
con `{"command": "ign", "args": ["mcp"]}`. Expone 13 herramientas de consulta sin parámetros de
fichero y con la caché desactivada. No se añade un endpoint a la web de Reforma Digital.

## Fuentes y límites

- IGN, CNIG e IDEE ofrecen mapas, ortofotos, límites, topónimos, sismicidad y cubiertas SIOSE AR.
  `api-processes.idee.es` proporciona también las elevaciones que `terrain` convierte localmente
  en mallas OBJ o STL. `dem` consulta MDT en `servicios.idee.es` y MDS en `wcs-mds.idee.es`.
- CartoCiudad resuelve direcciones y coordenadas. El WFS INSPIRE de la Dirección General del
  Catastro proporciona parcelas y edificios del régimen común sin titularidad. Los catastros
  forales de Navarra y País Vasco quedan fuera de esta integración.
- Las fuentes de ortofotos incluyen el PNOA, las 17 comunidades autónomas y el Ayuntamiento de
  Madrid. Consulta `meta.attribution` y las condiciones de cada proveedor antes de reutilizar
  imágenes. `ign ortho --coverage` estima cobertura. GRAFCAN se excluye de las consultas múltiples
  de imágenes en `timeline` y `atlas`.

## Solapes

- `clis/ign-geodesia` y `clis/sismo` también consultan topónimos y terremotos. Los servidores de
  `packages/mcp` cubren datos de Catastro y municipios.
- [IDEE #395](https://github.com/samuelcorsan/reforma-digital/pull/395) comparte elevación,
  perfiles y transformaciones. [CartoCiudad #313](https://github.com/samuelcorsan/reforma-digital/pull/313)
  comparte geocodificación directa e inversa.
- El aporte diferencial es combinar series históricas de ortofotos, atlas HTML sin conexión,
  recortes de terreno y exportación de huellas de edificios a GeoJSON.

## Al mover `upstream/`

El submódulo fija [v0.2.0](https://github.com/germanpadua/ign-cli/releases/tag/v0.2.0).
Al revisar los cambios de Dependabot, comprueba los dominios y las redirecciones en
`src/ign_cli/http.py` y los adaptadores, los usos de `POST` y las condiciones de las fuentes.
Verifica también las dependencias de `pyproject.toml` y que `src/ign_cli/commands/agents.py`
mantenga MCP limitado a consultas sin acceso a rutas de fichero.
