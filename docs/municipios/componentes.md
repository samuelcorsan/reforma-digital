# Municipios en Sol

La entrada `@reforma-digital/design/municipios.css` comparte tokens con la web principal. Host Grotesk para titulares, Geist para lectura, Geist Mono para referencias e iconos Lucide. Los controles de búsqueda usan las primitivas de Sol sobre Base UI. Higuera personaliza el verde institucional y el fondo de la portada.

![Portada en escritorio](capturas/escritorio.jpg)

| Móvil                                | Tableta                                    |
| ------------------------------------ | ------------------------------------------ |
| ![Portada móvil](capturas/movil.jpg) | ![Portada en tableta](capturas/tablet.jpg) |

## Composición y estados

| Componente    | Variantes                                                   | Comportamiento y accesibilidad                                                                                                        |
| ------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Cabecera      | Con o sin escudo, portada o sección                         | Mantiene la marca de propuesta. Desde 1080 px presenta la navegación en línea. El menú compacto es un desplegable nativo con teclado. |
| Portada       | Con fotografía acreditada o solo texto                      | Una columna en móvil y dos desde 700 px si hay foto. Un solo título principal y enlace para saltar al contenido.                      |
| Búsqueda      | Inicial, consultando, resultados, sin coincidencias y error | Admite Intro, anuncia el estado y descarta respuestas obsoletas. Los resultados son enlaces.                                          |
| Accesos       | Icono opcional y flecha de destino                          | Una, dos o tres columnas según el espacio. El texto explica la tarea con independencia del icono.                                     |
| Texto y aviso | Texto con subtítulo opcional o aviso con título             | Respeta saltos de párrafo. El aviso incluye texto identificable y no depende del color.                                               |
| Listado       | Noticias, bandos, agenda y otras fichas                     | Fecha semántica y título enlazado. En móvil se apilan. El estado vacío se indica explícitamente.                                      |
| Archivo       | Imagen con descripción y crédito o enlace a PDF             | Repite el bloque para una galería. Identifica el formato descargable y la procedencia.                                                |
| Ficha y pie   | Migas, vigencia opcional, fuente y Markdown                 | Teléfono y correo accionables. Omite datos ausentes. La sede recibe las gestiones oficiales.                                          |

![Ficha de trámite](capturas/ficha.jpg)

## Editor municipal

Cada subdominio de gestión muestra el nombre, color y escudo de su municipio. Si no tiene escudo, la cabecera conserva el nombre y el enlace al portal. En móvil se ajusta el tamaño de la marca. El panel mantiene su nombre visible en todas las pantallas. La portada reúne los ajustes y el menú. El resto de fichas comparte los controles de bloques. La tabla distingue publicaciones, borradores, cambios pendientes y retiradas. Para reordenar se usan controles de subir y bajar, accesibles sin arrastrar.

![Acceso municipal](capturas/acceso.png)

![Acceso municipal en móvil](capturas/acceso-movil.png)

![Panel de contenidos](capturas/editor.png)

![Edición de una ficha de trámite](capturas/bloques.png)

Ejecuta `pnpm municipios:check`. Revisa también con teclado, ampliación de texto y lector de pantalla el orden de foco y el acceso a la sede. Las pruebas automáticas de axe cubren una selección de páginas y criterios de WCAG 2.2 AA.
