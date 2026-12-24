# Arquitectura de Municipios

## Una instalación para varios ayuntamientos

Una VPS ejecuta cuatro servicios compartidos. El CMS atiende en un subdominio privado de cada ayuntamiento, PostgreSQL guarda los datos, el publicador procesa la cola y Nginx sirve cada portal por su dominio. El identificador estable de `municipalities/<id>/` selecciona la identidad y el tema. El registro `portales` vincula cada identificador a un único nombre de host, incluso si cambia el puerto. El operador registra dominios y prepara la base. El personal municipal solo gestiona su propio contenido y sus cuentas.

```mermaid
flowchart LR
  A["cms.higuera.example.org"] --> CMS[Editor propio]
  B["cms.villa.example.org"] --> CMS
  CMS -->|Transacción por municipio| PG[(PostgreSQL con RLS)]
  PG -->|Cola por municipio| W[Publicador Astro y Pagefind]
  M[Carpeta municipal y diseño compartido] --> W
  W -->|Cambio atómico| H[Publicación de Higuera]
  W -->|Cambio atómico| O[Otra publicación]
  H --> N[Nginx]
  O --> N
  N -->|Dominio de Higuera| V[Vecinos de Higuera]
  N -->|Otro dominio| F[Otros vecinos]
  V -->|Enlace externo| E[Sede electrónica]
```

## Cuentas y aislamiento

Una cuenta pertenece a un municipio. Una persona puede usar el mismo correo con distintas contraseñas y funciones. Cada editor tiene una cookie de sesión restringida a su host y su propio contador de intentos. El servidor resuelve el host exacto `cms.<dominio>` en el registro, fija el origen de autenticación y rechaza los hosts desconocidos. Las acciones no aceptan un municipio enviado por el formulario. El proxy sustituye las cabeceras reenviadas, también en instalaciones con un solo portal. El servidor comprueba el identificador, la sesión, la vigencia de la cuenta y el permiso para la operación antes de usar los datos. Suspender una cuenta invalida sus sesiones en ese ayuntamiento.

Se eligieron tablas compartidas con [seguridad por filas](https://www.postgresql.org/docs/17/ddl-rowsecurity.html) para aplicar una sola migración. Cada transacción establece el municipio con [set_config local](https://www.postgresql.org/docs/17/functions-admin.html#FUNCTIONS-ADMIN-SET). Kysely permite a Better Auth y al editor compartir la conexión hasta el commit o el rollback. El rol de aplicación carece de privilegios de propietario y de `BYPASSRLS`. Sin contexto no ve filas de identidad, revisiones ni archivos. Las claves de correo, límite de intentos, versión y archivo incluyen el municipio. El registro y la cola son comunes, accesibles al servidor. El servidor, el operador y las configuraciones en disco son de confianza. Una credencial del servidor permitiría elegir cualquier contexto.

## Contrato editorial

`packages/municipios` define en Zod el subconjunto público, los bloques, rutas y representaciones. La portada contiene el menú, el contacto y los destacados. Las demás páginas comparten dirección estable, clase editorial, resumen para buscadores, fuente, fecha y vigencia opcional. Una ficha de trámite agrupa instrucciones y documentos. Noticias, bandos y eventos alimentan listados por clase. El orden de los bloques decide la composición. El personal puede editar contenido y navegación sin escribir código. El administrador gestiona cuentas. Los editores revisan borradores con la vista previa autenticada y pueden publicar, restaurar versiones o retirar páginas.

Los ficheros del CMS son privados. El generador copia solo los referenciados por una versión pública, con texto alternativo y atribución. No se exportan usuarios, historial ni campos internos. El escudo y tema pertenecen a la configuración del municipio. Los componentes de `packages/design` comparten los tokens, fuentes y controles de Sol. Solo la búsqueda necesita hidratar React.

## Editor propio

El panel usa Next.js y React del monorepo. Comparte las definiciones de contenido y los componentes de vista previa con Astro. Better Auth gestiona las sesiones y la autenticación del personal. El alta pública está cerrada. Cada acción comprueba la sesión del municipio seleccionado. La gestión de cuentas exige el rol de administrador.

Cada guardado añade una revisión JSONB con autor, fecha y versión. El editor avisa si alguien guardó otra versión mientras se editaba. Bloqueamos la fila del portal durante el guardado, de modo que la validación de enlaces y la publicación ocurran en la misma transacción. La última revisión de cada dirección que pide publicar o retirar determina el estado público. Guardar otro borrador conserva la publicación anterior. Para restaurar una versión se elige en el historial y se guarda como revisión nueva.

Los archivos inmutables de hasta 10 MB se guardan en la misma base, con una única copia de seguridad. Las fotos subidas se reescalan y convierten a WebP sin metadatos. Los PDF requieren revisión humana. Esta elección supone que la base y las copias crecen con la biblioteca. Únicamente la versión estática completa llega al volumen público.

## Publicación y disponibilidad

Cada publicación o retirada incrementa un contador y marca el portal como pendiente en la misma transacción. Los borradores no entran en la cola. El publicador consulta el índice de pendientes cada tres segundos en lotes de hasta veinte. Varias solicitudes se agrupan en una compilación. Un bloqueo consultivo por ayuntamiento evita que coincidan dos generaciones del mismo portal. Un cambio recibido durante la compilación deja otra solicitud pendiente. Un fallo programa un nuevo intento tras treinta segundos y permite procesar el resto.

El coste de publicar depende del tamaño del portal afectado. Las visitas y las búsquedas solo leen archivos estáticos. El publicador inicial trabaja en serie, de modo que un portal grande puede retrasar a otros. Hay que vigilar la antigüedad de la cola, la duración de las generaciones y el tamaño de las copias. Una caída de PostgreSQL afecta a todos los editores. Nginx conserva los portales publicados y devuelve 404 para dominios desconocidos. La disponibilidad del servidor estático y del disco sigue siendo compartida.

```mermaid
flowchart TD
  A[Guardar en el editor] --> B{¿Cambió el contenido publicado?}
  B -->|No| C[Conservar versión]
  B -->|Sí| D[Validar datos, enlaces y medios]
  D --> Q[Encolar por municipio]
  Q --> E[Compilar en directorio privado]
  E --> F[Generar índice y comprobar salidas]
  F -->|Correcto| G[Cambiar enlace current de forma atómica]
  D -->|Fallo| C
  E -->|Fallo| C
  F -->|Fallo| C
  G --> J{¿Hay cambios posteriores?}
  J -->|Sí| Q
  J -->|No| L[Confirmar versión generada]
```

La semilla se usa para la demostración y la primera importación. Un error del CMS nunca recurre a la semilla. Una página retirada desaparece de los listados automáticos, Markdown y búsqueda. Si un enlace editorial impide retirarla, hay que corregirlo antes de publicar. Se conserva la última versión correcta. HTML, Markdown, JSON-LD y búsqueda se derivan de la misma instantánea. Los enlaces absolutos permiten consultar las fuentes fuera del navegador. Un futuro MCP de lectura podría consumir el índice y las páginas Markdown sin acceso al CMS.

## Traslado entre instalaciones

El nombre, el dominio y los datos pertenecen al ayuntamiento. Una instalación puede atender a un municipio o a varios sin cambiar de aplicación. El traslado es una operación del operador, fuera del CMS. Se usa una instantánea de PostgreSQL con lectura repetible y un cursor para limitar la memoria al tamaño de una fila más los búferes del cifrado [age](https://age-encryption.org/). La identidad en disco debe permanecer estable hasta terminar la copia.

```mermaid
flowchart LR
  A[Municipio en origen] -->|Lectura por filas| E[Cifrado]
  I[Configuración, tema y escudo] --> E
  E --> C[Copia confidencial]
  C --> R[Restaurar en transacción]
  R --> V{¿Identidad, contenido y administrador válidos?}
  V -->|Sí| P[Registrar y regenerar portal]
  V -->|No| X[Revertir la importación]
  P --> D[Verificar y cambiar DNS]
```

El archivo versionado conserva cuentas con sus identificadores, roles, estado y credenciales locales, además de todas las revisiones y medios. La restauración exige un registro libre y compara la identidad si ya existe en disco. La carpeta se instala antes de confirmar la transacción. Si falla el commit, una carpeta idéntica permite reintentar. No se transfieren sesiones ni secretos de la instalación. El destino genera su propia publicación con el origen configurado. El [procedimiento operativo](README.md#trasladar-un-ayuntamiento) también sirve para pasar de una instalación provincial a una VPS exclusiva.

## Distribución y diseño

La VPS sirve el directorio publicado en modo de solo lectura y mantiene el editor en otro origen. Las actualizaciones comunes se distribuyen con la misma imagen del monorepo por versión. Antes de cambiarla se prueba cada semilla, se respaldan base y medios y se aplican las migraciones. Se conserva la versión anterior hasta validar la nueva. El resto de productos tiene su propio despliegue.

Fuentes de diseño e implementación. [Astro](https://docs.astro.build/en/basics/astro-pages/), [autenticación de Next.js](https://nextjs.org/docs/app/guides/authentication), [permisos en Better Auth](https://better-auth.com/docs/plugins/admin), [JSONB](https://www.postgresql.org/docs/current/datatype-json.html), [Pagefind](https://pagefind.app/docs/api/), [servicios de LocalGov Drupal](https://docs.localgovdrupal.org/content/features/services.html), [tareas de GOV.UK](https://design-system.service.gov.uk/patterns/), [cabecera USWDS](https://designsystem.digital.gov/components/header/) y [DESY](https://desy.aragon.es/).
