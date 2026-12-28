# natura2000-cli

[natura2000-cli](https://github.com/AbrahamCete/natura2000-cli), de AbrahamCete (MIT), consulta la
Red Natura 2000, los Espacios Naturales Protegidos (ENP), los montes, las vías pecuarias, los
humedales y el inventario forestal de España. Usa el servicio público WFS del Inventario Español
del Patrimonio Natural y de la Biodiversidad (IEPNB), del MITECO. No requiere cuenta ni clave de API.

| Orden                            | Contenido                                                 | Registros (24-12-2026) |
| -------------------------------- | --------------------------------------------------------- | ---------------------- |
| `check`, `rn2000`, `enp`, `site` | Red Natura 2000 (LIC, ZEC y ZEPA) y ENP                   | 1.862 / 1.934          |
| `forests`                        | Propiedades forestales y montes de utilidad pública (MUP) | 29.840 (16.627 MUP)    |
| `vias`                           | Vías pecuarias de la red general                          | 33.056                 |
| `inventory`                      | Parcelas del Cuarto Inventario Forestal Nacional (IFN4)   | 60.606                 |
| `wetlands`                       | Inventario Español de Zonas Húmedas (IEZH)                | 1.425                  |
| `designations`                   | Sitios Ramsar, reservas de la biosfera y geoparques       | 76 / 55 / 18           |

La salida es JSON; `--human` muestra texto con la fuente citada. `layers` lista las capas y su
cobertura sin usar la red. Códigos de salida: `0` éxito, `1` red o servicio, `2` argumentos o
configuración y `3` código no encontrado. Son binarios Go sin dependencias para Linux, macOS y Windows.

## Servidor MCP

`natura2000 mcp` ofrece por stdio diez herramientas de solo lectura: `natura2000_check_point`,
`natura2000_search_rn2000`, `natura2000_search_enp`, `natura2000_get_site`,
`natura2000_list_layers`, `natura2000_search_forests`, `natura2000_search_vias_pecuarias`,
`natura2000_search_wetlands`, `natura2000_search_designations` y `natura2000_search_inventory`.
Se configura con `{"command": "natura2000", "args": ["mcp"]}`.

## Límites

- **Sin valor jurídico.** Las búsquedas por punto comparan rectángulos envolventes y pueden incluir
  registros fuera del límite real o del radio. En `check`, `has_protected_matches` es `null` si el
  resultado está incompleto. Los límites y la titularidad se confirman ante la autoridad competente.
- **Cobertura desigual.** Hay vías pecuarias de 37 provincias, parcelas del IFN4 de 42 (ninguna
  andaluza) y humedales de 10 comunidades. No obtener resultados no prueba que no existan.
- **Datos ausentes.** Los valores en blanco se omiten. Una superficie catalogada de 0 en origen
  significa «no consta», por lo que tampoco se muestra.
- **Unidades del IFN4.** Son inferidas a partir del inventario publicado; el servicio no las indica.
- **Sin geometrías.** No descarga polígonos ni líneas; solo incluye el punto de cada parcela del IFN4.
- **Solo lectura.** Realiza peticiones `GET` a `https://iepnb.gob.es/geoserver`, de 16 MiB como
  máximo, y no guarda datos. `NATURA2000_BASE_URL` solo admite direcciones locales, para pruebas.

## Al mover `upstream/`

`upstream/` fija el último commit revisado. En cada cambio, verifica que `internal/mcp/server.go`,
`internal/mcp/forestry.go` e `internal/iepnb/client.go` siguen siendo de solo lectura y que `go.mod`
no tiene dependencias externas.

## Licencia y atribución

El código tiene licencia MIT. Los datos son de **IEPNB / MITECO**, con licencia
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) salvo que el
[aviso legal del IEPNB](https://iepnb.gob.es/aviso-legal) indique otra cosa. Conserve la atribución.
