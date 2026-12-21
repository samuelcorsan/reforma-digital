# Arquitectura de Municipios

## Una instalación por municipio

Cada ayuntamiento tiene su propio PostgreSQL, usuarios, ficheros y salida estática. Supone actualizar varias instalaciones, pero evita mezclar permisos y borradores entre ayuntamientos. Un mismo código versionado sirve a todas. El identificador de instalación selecciona una carpeta de datos en `municipalities/`. Incorporar otra no cambia los paquetes ni los workspaces.

```mermaid
flowchart LR
  M[Configuración, tema, escudo y semilla] --> A[Astro]
  M -->|importación inicial| P[Editor propio en español]
  P --- D[(PostgreSQL y medios privados)]
  D -->|solo versiones publicadas| V[Validación y proyección pública]
  V --> A
  S[Sol, React y bloques compartidos] --> A
  S -->|vista previa privada| P
  A --> H[HTML, Markdown, sitemap y llms.txt]
  H --> I[Pagefind]
  I --> W[Servidor estático]
  W -->|enlace externo| E[Sede electrónica]
```

## Contrato editorial

`packages/municipios` define en Zod el subconjunto público, los bloques, rutas y representaciones. La portada contiene el menú, el contacto y los destacados. Las demás páginas comparten dirección estable, clase editorial, resumen para buscadores, fuente, fecha y vigencia opcional. Una ficha de trámite agrupa instrucciones y documentos. Noticias, bandos y eventos alimentan listados por clase. El orden de los bloques decide la composición. El personal puede editar contenido y navegación sin escribir código. El administrador gestiona cuentas. Los editores revisan borradores con la vista previa autenticada y pueden publicar, restaurar versiones o retirar páginas.

Los ficheros del CMS son privados. El generador copia solo los referenciados por una versión pública, con texto alternativo y atribución. No se exportan usuarios, historial ni campos internos. El escudo y tema pertenecen a la configuración de la instalación. Los componentes de `packages/design` comparten los tokens, fuentes y controles de Sol. Solo la búsqueda necesita hidratar React.

## Editor propio

El panel usa Next.js y React del monorepo. Comparte las definiciones de contenido y los componentes de vista previa con Astro. Better Auth gestiona las sesiones y la autenticación del personal. El alta pública está cerrada. Cada acción comprueba la sesión y la base seleccionada. La gestión de cuentas exige el rol de administrador.

Cada guardado añade una revisión JSONB con autor, fecha y versión. El editor avisa si alguien guardó otra versión mientras se editaba. Para el volumen de una instalación municipal serializamos los guardados en PostgreSQL, de modo que la validación de enlaces y la publicación ocurran en la misma transacción. La última revisión de cada dirección que pide publicar o retirar determina el estado público. Guardar otro borrador conserva la publicación anterior. Para restaurar una versión se elige en el historial y se guarda como revisión nueva.

Los archivos inmutables de hasta 10 MB se guardan en la misma base, con una única copia de seguridad. Las fotos subidas se reescalan y convierten a WebP sin metadatos. Los PDF requieren revisión humana. Esta elección supone que la base y las copias crecen con la biblioteca. Únicamente la versión estática completa llega al volumen público.

## Publicación y disponibilidad

Se descarta servir cada visita desde el CMS. La generación estática permite mantener el portal disponible cuando no hay base de datos. Una consulta periódica a PostgreSQL, desde un único proceso, evita perder cambios durante un reinicio o depender de un webhook externo. El coste es releer el pequeño catálogo y esperar el intervalo de sondeo y la compilación.

```mermaid
flowchart TD
  A[Guardar en el editor] --> B{¿Cambió el contenido publicado?}
  B -->|No| C[Conservar versión]
  B -->|Sí| D[Validar datos, enlaces y medios]
  D --> E[Compilar en directorio nuevo]
  E --> F[Generar índice y comprobar salidas]
  F -->|Correcto| G[Cambiar enlace current de forma atómica]
  D -->|Fallo| C
  E -->|Fallo| C
  F -->|Fallo| C
```

La semilla se usa para la demostración y la primera importación. Un error del CMS nunca recurre a la semilla. Una página retirada desaparece de los listados automáticos, Markdown y búsqueda. Si un enlace editorial impide retirarla, hay que corregirlo antes de publicar. Se conserva la última versión correcta. HTML, Markdown, JSON-LD y búsqueda se derivan de la misma instantánea. Los enlaces absolutos permiten consultar las fuentes fuera del navegador. Un futuro MCP de lectura podría consumir el índice y las páginas Markdown sin acceso al CMS.

## Distribución y diseño

La VPS sirve el directorio publicado en modo de solo lectura y mantiene el editor en otro origen. Las actualizaciones comunes se distribuyen con la misma imagen del monorepo por versión. Antes de cambiarla se prueba cada semilla, se respaldan base y medios y se aplican las migraciones. Se conserva la versión anterior hasta validar la nueva. El resto de productos tiene su propio despliegue.

Fuentes de diseño e implementación. [Astro](https://docs.astro.build/en/basics/astro-pages/), [autenticación de Next.js](https://nextjs.org/docs/app/guides/authentication), [permisos en Better Auth](https://better-auth.com/docs/plugins/admin), [JSONB](https://www.postgresql.org/docs/current/datatype-json.html), [Pagefind](https://pagefind.app/docs/api/), [servicios de LocalGov Drupal](https://docs.localgovdrupal.org/content/features/services.html), [tareas de GOV.UK](https://design-system.service.gov.uk/patterns/), [cabecera USWDS](https://designsystem.digital.gov/components/header/) y [DESY](https://desy.aragon.es/).
