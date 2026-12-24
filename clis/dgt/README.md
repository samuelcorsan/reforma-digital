# dgt-cli

[dgt-cli](https://github.com/Jotis86/dgt_cli), de Juan Duran (MIT): el tráfico de España desde la terminal, con
salida JSON y códigos de salida estables. Incidencias de la DGT (y, con `--fuente todas`, las del Servei Català de
Trànsit y el Gobierno Vasco), vehículos parados con baliza V16, grúas, cámaras, paneles, radares, límites de velocidad,
tramos de riesgo para motoristas, cruces del Camino de Santiago, puntos de recarga, Zonas de Bajas Emisiones y la
etiqueta ambiental de un vehículo. `dgt viaje` resume una ruta y `dgt watch` avisa de incidencias nuevas. Necesita
Python 3.12 o posterior y no pide cuenta. Para usarla en local, sigue su README.

Casi todo sale de los ficheros XML del Punto de Acceso Nacional de la DGT (`nap.dgt.es`), en DATEX II y TN-ITS, con
licencia CC BY. No hay API de consulta: la CLI descarga cada fichero, lo guarda en caché y filtra en local. La etiqueta
ambiental se lee del HTML de la consulta pública de la Sede Electrónica de la DGT, con la matrícula en la URL. Las
respuestas sobre ZBE son orientativas: DATEX no recoge los permisos de residentes ni las excepciones municipales.

Tiene servidor MCP propio, `dgt mcp` (se instala con el extra `mcp`), con 15 herramientas de solo lectura. Un agente lo
arranca en local con `{"command": "dgt", "args": ["mcp"]}`.

Ninguna orden cambia nada en la DGT ni en otro servicio. La única que envía datos fuera de la máquina es
`dgt watch --webhook`, que manda por POST las incidencias nuevas a la URL que indique la persona. `dgt camaras --download`
guarda las imágenes en la carpeta que se le pase.

## Solape con `packages/mcp`

El servidor MCP de `https://reforma-digital.es/mcp/trafico` no sale de esta CLI: es un port a TypeScript de
[trafico-cli](https://github.com/aam9063/trafico-cli), ver
[`packages/mcp/src/trafico.ts`](../../packages/mcp/src/trafico.ts). Cubre las incidencias de la DGT. dgt-cli añade las
de la SCT y el Gobierno Vasco, separa las V16 y las grúas, y suma el resto de fuentes de arriba.

`upstream/` tiene dgt-cli en el último commit revisado. Fusionar una PR que lo mueve no cambia el servidor de la web ni
lo que instala quien usa dgt-cli, que lo decide su README.
