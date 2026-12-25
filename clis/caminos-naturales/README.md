# caminos-naturales-cli y la reutilización de los datos de Caminos Naturales

## Finalidad

`caminos-naturales-cli` es una herramienta de línea de comandos y un servidor MCP de
solo lectura para consultar la Red de Caminos Naturales. Usa el servicio público OGC API
Features del Ministerio (`https://wmts.mapama.gob.es/sig-api/ogc/features/v1/`), sin
claves de acceso y sin escribir en disco.

## Condiciones de reutilización

- Fuente: Ministerio de Agricultura, Pesca y Alimentación (MAPA — SIGMAPA)
- Aviso legal: <https://www.mapa.gob.es/es/atencion-al-ciudadano/aviso-legal>
- El aviso permite reutilizar la información sin autorización expresa si se cita la
  fuente, salvo los contenidos con derechos de terceros. También exige conservar los
  metadatos sobre la fecha de actualización y las condiciones de reutilización.
- El aviso está redactado para el portal del MAPA. El servicio de datos no publica una
  licencia propia ni la fecha de actualización de los datos.
- La atribución figura en la salida JSON, en el pie de `--human` y en los ficheros GPX.

## Consultas disponibles

- `trails` y `trail`: caminos, con longitud, territorio y etapas.
- `stages`: etapas, con filtros por camino, territorio o recuadro geográfico.
- `nearby`: etapas y puntos de interés en un radio, ordenados por distancia.
- `pois`: puntos de interés por nombre, tipo o camino.
- `gpx`: recorrido de un camino o de una etapa en formato GPX 1.1.
- `comarcas` y `gal`: comarcas agrarias o ganaderas y Grupos de Acción Local.

## Advertencias sobre los datos

- **Longitud**: la de un camino es la suma de sus etapas. Puede contar dos veces los
  tramos compartidos e incluye ramales y variantes.
- **Errores de origen**: una etapa publica kilómetros en el campo de metros. Un aviso
  señala las etapas cuya longitud no coincide con su geometría.
- **Cobertura**: solo se incluye la Red de Caminos Naturales. No es una relación
  completa de las Vías Verdes.
- **Estado y dificultad**: el Ministerio no publica estos datos en el servicio, y la
  herramienta no los estima. Conviene comprobar el estado del camino antes de salir.
- **Distancias**: `nearby` mide en línea recta, no por el camino.
- **Códigos**: algunos puntos de interés tienen códigos de etapa incompletos.

## Límites

Las coordenadas completas solo se incluyen con `--geometry` o con `gpx`. La variable
`CAMINOS_BASE_URL` solo admite direcciones de bucle local para pruebas.

## Licencia del software

El código se distribuye bajo licencia MIT. Esta licencia no modifica las condiciones de
reutilización de los datos del MAPA. El proyecto es independiente del Ministerio.
