# Municipios en Sol

El portal aloja Geist Sans variable y Geist Serif Regular en el propio municipio. Geist Serif identifica el título de cada página, las secciones de portada, los encabezados de destacados, guías y listados y el nombre del Ayuntamiento en el pie. Los títulos de las fichas enlazadas, las opciones de las guías, el texto de lectura y los controles usan Geist Sans. La entrada `@reforma-digital/design/municipios.css` comparte los tokens de Sol y sus controles de búsqueda sobre Base UI. El saludo, la pregunta, los accesos y la fotografía se editan desde la portada del CMS. El tema local fija la tinta, el fondo y el encuadre. En Higuera, la tinta sobre el color base del cielo alcanza 12,17:1 y el verde institucional sobre blanco, 8,99:1.

La composición toma como referencia el buscador central de [America.gov](https://america.gov/). Pagefind busca en el portal publicado. Los trámites oficiales siguen en la sede electrónica del Ayuntamiento.

![Portada en escritorio](capturas/escritorio.jpg)

| Móvil                                | Tableta                                    |
| ------------------------------------ | ------------------------------------------ |
| ![Portada móvil](capturas/movil.jpg) | ![Portada en tableta](capturas/tablet.jpg) |

[Ver la portada completa](capturas/portada.jpg)

## Iconos

El portal usa [Phosphor](https://phosphoricons.com/). Los accesos y la ficha de contacto usan Duotone. El pie presenta los datos de contacto como texto. El buscador, el menú, los desplegables y las flechas de enlace externo usan Regular. Los iconos de los accesos miden 32 px en portada y 24 px en las fichas. Para presentar una solicitud, selecciona «tramite» en el editor. Para un archivo, selecciona «documento».

## Composición y estados

| Componente       | Variantes                                                          | Comportamiento y accesibilidad                                                                                                                           |
| ---------------- | ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cabecera         | Con o sin escudo, portada o sección                                | Mantiene la marca de propuesta. Desde 1080 px presenta la navegación en línea. El menú compacto es un desplegable nativo con teclado.                    |
| Portada          | Con fotografía acreditada o solo texto                             | Título, entradilla y búsqueda centrados. La foto queda bajo el texto y se desplaza al abrir resultados.                                                  |
| Búsqueda         | Inicial, consultando, resultados, sin coincidencias y error        | Admite Intro, anuncia el estado y descarta respuestas obsoletas. Los resultados son enlaces.                                                             |
| Accesos          | Icono opcional y flecha en enlaces externos                        | Si la portada empieza con una lista, los accesos usan dos columnas en móvil. Sin icono conservan el subrayado.                                           |
| Destacados       | Enlace con entradilla y foto opcional                              | Muestra la primera imagen de la página enlazada. Una columna en móvil. Los destinos externos conservan el enlace simple.                                 |
| Índice           | Artículos con tres o más secciones y sin guías, destacados ni años | Enlaces de salto antes del cuerpo. A partir de 960 px el índice permanece al lado del contenido.                                                         |
| Guía de opciones | Título, dato opcional, explicación y acciones                      | La primera opción está abierta. Con Intro o espacio se pueden abrir varias para comparar. El Markdown conserva todas las opciones.                       |
| Filtros          | Texto, año si hay varios y restablecimiento                        | Desde seis publicaciones o documentos. La búsqueda admite texto sin tildes y anuncia el recuento. Sin JavaScript se puede consultar el archivo completo. |
| Vídeos           | Enlaces de YouTube con formato de vídeo individual                 | El reproductor se carga al pulsar el botón y se elimina al cerrar el vídeo. El enlace original funciona sin JavaScript.                                  |
| Texto y aviso    | Texto con subtítulo opcional o aviso con título                    | Respeta saltos de párrafo. El aviso incluye texto identificable y no depende del color.                                                                  |
| Listado          | Noticias, bandos, agenda y otras fichas                            | Los archivos de más de diez noticias, bandos o eventos permiten saltar por año. Los directorios se muestran sin fecha.                                   |
| Archivo          | Imagen con descripción y crédito o enlace a PDF                    | Repite el bloque para una galería. Identifica el formato descargable y la procedencia.                                                                   |
| Ficha y pie      | Migas, vigencia opcional, fuente y créditos                        | Teléfono y correo accionables. Omite datos ausentes. La sede recibe las gestiones oficiales.                                                             |

## Páginas interiores

Si el primer bloque es una imagen, se muestra completa junto a la entradilla. En móvil pasa debajo del título. Las noticias, los bandos y los eventos incluyen enlaces a otras publicaciones del mismo tipo. La página de contacto toma los datos de la configuración de portada.

![Trámites y servicios](capturas/tramites.jpg)

![Turismo](capturas/turismo.jpg)

| Rutas en móvil                                  | Archivo filtrado                             |
| ----------------------------------------------- | -------------------------------------------- |
| ![Dos itinerarios abiertos](capturas/rutas.jpg) | ![Comunicados de 2021](capturas/archivo.jpg) |

![Calendario de actividades](capturas/agenda.jpg)

![Ficha de trámite en móvil](capturas/ficha.jpg)

## Pie municipal

El nombre del municipio en Geist Serif es texto sin enlace. El tamaño se ajusta al ancho disponible con `--municipal-wordmark` en el tema local. Para nombres largos, comprueba los saltos de línea a 320 px y con el texto al 200 %. Debajo aparecen la dirección, el teléfono, el correo y el horario que haya completado el municipio.

![Pie de Higuera de Albalat](capturas/pie.jpg)

[Ver en móvil](capturas/pie-movil.jpg) y [en tableta](capturas/pie-tableta.jpg).

El botón **Créditos** abre un panel que se cierra con Escape, con **Cerrar** o al pulsar fuera. Reúne el escudo y las imágenes de cada página, incluidos los destacados. Los PDF mantienen su fuente junto al enlace. La versión Markdown se descubre mediante `rel="alternate"` y `/llms.txt`.

## Editor municipal

Cada subdominio de gestión muestra el nombre, color y escudo de su municipio. Si no tiene escudo, la cabecera conserva el nombre y el enlace al portal. En móvil se ajusta el tamaño de la marca. El panel mantiene su nombre visible en todas las pantallas. La portada reúne los ajustes y el menú. El resto de fichas comparte los controles de bloques. La tabla distingue publicaciones, borradores, cambios pendientes y retiradas. Para reordenar se usan controles de subir y bajar, accesibles sin arrastrar.

![Acceso municipal](capturas/acceso.png)

![Acceso municipal en móvil](capturas/acceso-movil.png)

![Panel de contenidos](capturas/editor.png)

![Edición de una ficha de trámite](capturas/bloques.png)

Ejecuta `pnpm municipios:check`. Revisa también con teclado, ampliación de texto y lector de pantalla el orden de foco y el acceso a la sede. Las pruebas automáticas de axe cubren una selección de páginas y criterios de WCAG 2.2 AA.
