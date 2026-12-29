# idee-cli

[idee-cli](https://github.com/AbrahamCete/idee-cli), de AbrahamCete (licencia MIT), es una
herramienta de línea de comandos y un servidor MCP de solo lectura para los datos de transporte
e hidrografía de la Infraestructura de Datos Espaciales de España (IDEE), del Instituto
Geográfico Nacional (IGN). No requiere clave de API ni guarda datos. Es un proyecto
independiente, sin vinculación con el IGN.

## Qué permite consultar

- **Transporte**: estaciones de ferrocarril, hitos kilométricos, puertos, aeródromos y
  tramos de carretera.
- **Hidrografía**: presas, azudes y humedales.

Las búsquedas admiten nombre, código, recuadro geográfico o distancia a un punto.

Ejemplos:

```sh
idee stations --lat 40.4168 --lon -3.7038 --radius 1000 --human
idee infra --kind aerodromes --iata MAD
idee dams --name almendra
```

La salida es JSON por defecto; `--human` ofrece texto legible. El comando `idee mcp` publica
dos herramientas de solo lectura para asistentes compatibles con MCP.

## Diferencias con otros proyectos

- **ign-cli** cubre la altitud del terreno, los perfiles de elevación y la transformación de
  coordenadas; `idee-cli` no ofrece esas consultas, de modo que no hay solapamiento.
- **ign-geodesia-cli** cubre redes geodésicas, mareógrafos y topónimos.
- **inundabilidad-cli** cubre las zonas inundables; aquí no se exponen esas coberturas.
- **CartoCiudad** cubre direcciones y geocodificación; la colección `address` queda excluida.

## Fiabilidad de los datos

- La ausencia de datos se indica de forma explícita: nunca se sustituye por 0 ni por las
  coordenadas (0, 0).
- Las cotas y longitudes de coronación inverosímiles de algunas presas se omiten con una nota.
- Los totales y los resultados parciales se declaran en `number_matched` y `truncated`.
- Los hitos y los tramos de carretera exigen una zona o un filtro, por su gran volumen.
- Los nombres se comparan sin distinguir tildes, guiones ni topónimos cooficiales comunes
  (Alicante/Alacant). La mayoría de las presas y los humedales no tienen nombre en la IDEE:
  conviene buscarlos por zona; una búsqueda sin resultados lo explica en `notes`.
- Los hitos incluyen identificadores internos de vía, no nombres como A-4.

## Fuente y licencia de los datos

Datos: **IGN / IDEE**, con licencia CC-BY 4.0. Al reutilizarlos debe mantenerse esta
atribución, que aparece en todos los resultados. Condiciones de uso:
<https://www.ign.es/resources/licencia/Condiciones_licenciaUso_IGN.pdf>

## Al mover upstream/

Conviene revisar en el diff las órdenes, los códigos de salida y los campos JSON; los nombres
y argumentos de las dos herramientas MCP; el único destino de red (`api-features.idee.es`);
que `go.mod` siga sin dependencias; y que este README siga siendo correcto.
