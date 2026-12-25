# montes-cli

[montes-cli](https://github.com/AbrahamCete/montes-cli), de AbrahamCete (MIT), consulta los montes,
las vías pecuarias, los humedales y el inventario forestal de España. Usa el servicio público WFS
del Inventario Español del Patrimonio Natural y de la Biodiversidad (IEPNB), del MITECO. No requiere
cuenta ni clave de API.

## Datos disponibles

| Orden          | Contenido                                                 | Registros (24-12-2026) |
| -------------- | --------------------------------------------------------- | ---------------------- |
| `forests`      | Propiedades forestales y montes de utilidad pública (MUP) | 29.840 (16.627 MUP)    |
| `vias`         | Vías pecuarias de la red general                          | 33.056                 |
| `inventory`    | Parcelas del Cuarto Inventario Forestal Nacional (IFN4)   | 60.606                 |
| `wetlands`     | Inventario Español de Zonas Húmedas (IEZH)                | 1.425                  |
| `designations` | Sitios Ramsar, reservas de la biosfera y geoparques       | 76 / 55 / 18           |

La salida es JSON; `--human` muestra texto con la fuente citada. Ejemplo:
`montes forests --province Madrid --mup --owner rascafria`.

## Servidor MCP

`montes mcp` ofrece por stdio cinco herramientas de solo lectura: `montes_search_forests`,
`montes_search_vias_pecuarias`, `montes_search_wetlands`, `montes_search_designations` y
`montes_search_inventory`. Se configura con `{"command": "montes", "args": ["mcp"]}`.

## Límites

- **Sin valor jurídico.** La búsqueda por punto compara rectángulos envolventes y puede incluir
  registros fuera del radio. Los límites y la titularidad se confirman ante la autoridad autonómica.
- **Cobertura desigual.** Hay vías pecuarias de 37 provincias, parcelas del IFN4 de 42 (ninguna
  andaluza) y humedales de 10 comunidades. No obtener resultados no prueba que no existan.
- **Datos ausentes.** Los valores en blanco se omiten. Una superficie catalogada de 0 en origen
  significa «no consta», por lo que tampoco se muestra.
- **Unidades del IFN4.** Son inferidas a partir del inventario publicado, porque el servicio no las
  indica.
- **Sin geometrías.** No descarga polígonos ni líneas; solo incluye el punto de cada parcela.
- **Solo lectura.** Realiza peticiones `GET` a `https://iepnb.gob.es/geoserver/wfs` y no guarda
  datos. `MONTES_BASE_URL` solo admite direcciones locales, para pruebas.

## Diferencia con natura2000-cli

[natura2000-cli](https://github.com/AbrahamCete/natura2000-cli) consulta la Red Natura 2000 y los
Espacios Naturales Protegidos en el mismo servidor. `montes-cli` no ofrece esas capas y ambas
herramientas no comparten ninguna: se complementan.

## Licencia y atribución

El código tiene licencia MIT. Los datos son de **IEPNB / MITECO**, con licencia
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) salvo que el
[aviso legal del IEPNB](https://iepnb.gob.es/aviso-legal) indique otra cosa. Al reutilizarlos hay
que conservar la atribución. El proyecto no está vinculado al MITECO.
