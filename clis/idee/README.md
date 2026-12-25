# idee-cli

[idee-cli](https://github.com/AbrahamCete/idee-cli), de AbrahamCete (licencia MIT), es una
herramienta de línea de comandos y un servidor MCP de solo lectura para la Infraestructura de
Datos Espaciales de España (IDEE), del Instituto Geográfico Nacional (IGN). No requiere clave
de API ni guarda datos. Es un proyecto independiente, sin vinculación con el IGN.

## Qué permite consultar

- **Altitud del terreno** de uno o varios puntos, según el modelo digital MDT05.
- **Perfiles de elevación** a lo largo de una línea, con desnivel acumulado.
- **Transformación de coordenadas** entre WGS 84, ETRS89, ED50, REGCAN95 y UTM.
- **Transporte**: estaciones de ferrocarril, hitos kilométricos, puertos, aeródromos y
  tramos de carretera.
- **Hidrografía**: presas, azudes y humedales.

Ejemplos:

```sh
idee elevation --lat 40.4168 --lon -3.7038 --human
idee stations --lat 40.4168 --lon -3.7038 --radius 1000
idee dams --name almendra
```

La salida es JSON por defecto; `--human` ofrece texto legible. El comando `idee mcp` publica
cinco herramientas de solo lectura para asistentes compatibles con MCP.

## Diferencias con otros proyectos

- **ign-geodesia-cli** cubre redes geodésicas, mareógrafos y topónimos.
- **inundabilidad-cli** cubre las zonas inundables; aquí no se exponen esas coberturas.
- **CartoCiudad** cubre direcciones y geocodificación; la colección `address` queda excluida.

## Fiabilidad de los datos

- La ausencia de datos se indica de forma explícita: nunca se sustituye por 0 m ni por las
  coordenadas (0, 0).
- La IDEE asigna 0 m a las celdas de mar próximas a la costa: un resultado de exactamente 0 m
  puede ser mar y se acompaña de una nota.
- Los totales y los resultados parciales se declaran en `number_matched` y `truncated`.
- Los hitos y los tramos de carretera exigen una zona o un filtro, por su gran volumen.
- La mayoría de las presas y los humedales no tienen nombre en la IDEE: conviene buscarlos
  por zona.
- Los hitos incluyen identificadores internos de vía, no nombres como A-4.

## Fuente y licencia de los datos

Datos: **IGN / IDEE**, con licencia CC-BY 4.0. Al reutilizarlos debe mantenerse esta
atribución, que aparece en todos los resultados. Condiciones de uso:
<https://www.ign.es/resources/licencia/Condiciones_licenciaUso_IGN.pdf>
