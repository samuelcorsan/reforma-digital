# Reforma Digital Municipios

[Arquitectura y flujos](arquitectura.md) | [Componentes y capturas](componentes.md) | [Higuera de Albalat](../../municipalities/higuera-de-albalat)

Propuesta independiente. Para identificarse, firmar o registrar solicitudes se sale a la [sede electrónica](https://higuera.sedelectronica.es/). Ni el Ayuntamiento ni la sede dependen de esta instalación.

## Ver la propuesta

Desde la raíz, usa Node 24, pnpm 11 y Chromium para las pruebas.

```sh
pnpm install --frozen-lockfile
pnpm exec playwright install chromium
pnpm municipios:check
pnpm municipios:dev
```

Abre [localhost:4321](http://localhost:4321). El desarrollo local utiliza la semilla. Reinicia el comando tras tocar el tema, la semilla o el índice. `pnpm municipios:build` deja una web autónoma en `apps/municipios/dist`. Comprueba `/index.md`, `/tramites/instancia-general.md`, `/llms.txt` y `/sitemap.xml`. La búsqueda funciona sin servidor de consultas.

## Editor propio en local

La instalación comparte un PostgreSQL 17 y un CMS. Guarda las claves fuera del repositorio y genéralas una sola vez. Un cambio en Compose no modifica las contraseñas de un volumen existente. Cada ayuntamiento tiene un dominio público y un subdominio de administración. Incluso con el mismo correo, cada cuenta tiene sus propias credenciales y permisos.

```sh
export PGPASS=$(openssl rand -hex 24)
export CMS_DB_PASSWORD=$(openssl rand -hex 24)
export BETTER_AUTH_SECRET=$(openssl rand -hex 32)
export MUNICIPIOS_DATABASE_URL="postgres://municipios_app:${CMS_DB_PASSWORD}@127.0.0.1:5448/municipios"
docker compose -f apps/municipios-cms/compose.yaml up -d --wait db
```

Carga `CMS_ADMIN_EMAIL` y `CMS_ADMIN_PASSWORD` desde el gestor de secretos para crear el primer administrador municipal. Usa de 12 a 128 caracteres. El registro público está cerrado. Solo `setup` y `restore` reciben una conexión de propietario. La comprobación de esquema de Better Auth se ejecuta en este paso, antes de usar las transacciones por municipio.

```sh
export MUNICIPIO=higuera-de-albalat
export MUNICIPIOS_ORIGIN=http://higuera.localhost:4321
MUNICIPIOS_ADMIN_DATABASE_URL="postgres://municipios:${PGPASS}@127.0.0.1:5448/municipios" pnpm municipios:setup
unset CMS_ADMIN_EMAIL CMS_ADMIN_PASSWORD
pnpm municipios:seed
unset PGPASS CMS_DB_PASSWORD MUNICIPIO MUNICIPIOS_ORIGIN
pnpm municipios:cms
```

Entra en [el editor de Higuera](http://cms.higuera.localhost:3100/acceso). Arranca `pnpm municipios:publish --watch` en otra terminal con `MUNICIPIOS_DATABASE_URL`. Procesa todos los portales pendientes. Para regenerar por cambios de código o de tema usa `pnpm municipios:publish --all` o `MUNICIPIO=higuera-de-albalat pnpm municipios:publish` con el publicador detenido. La semilla solo se importa en un catálogo y una biblioteca municipales vacíos.

Para previsualizar un único dominio, detén `municipios:dev` y abre [Higuera](http://higuera.localhost:4321) tras iniciar este servidor. Para varios dominios usa el Nginx de Compose.

```sh
python3 -m http.server 4321 --bind 127.0.0.1 --directory apps/municipios-cms/.cache/publicaciones/sitios/higuera.localhost/current
```

## Publicar contenido

1. En **Usuarios**, un administrador crea cuentas de edición o administración. Puede desactivarlas. El personal editor puede publicar y retirar contenido. El acceso al CMS es independiente de la sede.
2. En **Imágenes y documentos**, sube imágenes o PDF con descripción, autor, licencia y fuente. Comprueba los datos visibles y los metadatos de los PDF. Para sustituir un archivo, sube otro y cámbialo en la ficha. Las revisiones anteriores mantienen su referencia.
3. En **Contenidos**, abre la portada para editar menú, fotografía, contacto y horarios. Para crear una ficha, elige **Nueva página**, usa una dirección estable como `noticias/pleno` y añade bloques. Crea antes la sección `noticias`. El título y la entradilla se usan también en buscadores.
4. En un bloque **Enlaces**, elige **Lista de enlaces** o **Foto y entradilla de las páginas enlazadas**. Los destacados toman los textos y fotos de las fichas del portal. Al actualizar la ficha, la siguiente generación actualiza también sus destacados. Los PDF se conservan como documentos.
5. Elige **Guía de opciones** para explicar varias gestiones o comparar itinerarios. Añade un título y una descripción a cada opción. El dato destacado es opcional, por ejemplo «3,15 km». El primer enlace aparece como acción principal. Puedes abrir varias opciones a la vez. Si cambian las instrucciones de la sede, comprueba los textos de las guías además de las fichas.
6. Comprueba la fuente, fecha y vigencia. Guarda un borrador y revisa **Vista previa**. Si otro usuario guardó cambios, vuelve a abrir la versión más reciente antes de editar. En el historial puedes recuperar una versión anterior como nuevo borrador.
7. Pulsa **Publicar**. El proceso comprueba los cambios cada tres segundos. Tras compilar comprueba HTML, Markdown, enlaces e índice. Revisa la página y `llms.txt`. En caso de fallo consulta los registros de `publicar` y corrige el contenido. La versión anterior permanece disponible.
8. Antes de **Retirar**, elimina enlaces manuales a la página y retira o mueve sus páginas hijas. Los listados se actualizan automáticamente. Una vigencia da contexto al lector. Para retirar una ficha caducada hay que usar la acción editorial.

## Comprobar el editor

En una instalación local de prueba con el CMS en el puerto 3100, proporciona `CMS_TEST_EMAIL` y `CMS_TEST_PASSWORD` de una cuenta de esa instalación. Ejecuta `pnpm --dir apps/municipios-cms exec playwright test tests/editor.spec.ts`. Esta prueba crea un borrador sintético, comprueba el historial y simula dos editores concurrentes. Para comprobar también la generación, publica una ficha de prueba, comprueba su Markdown, guarda otro borrador y retírala. Espera la confirmación del publicador entre pasos y recarga el panel. Nunca uses una base municipal real para estas pruebas.

Para la prueba de aislamiento, crea también `villa-de-prueba` con el nombre `Villa de Prueba` y un origen distinto, por ejemplo `http://villa.localhost:4321`. En una copia de prueba añade a su portada `settings.image` con la misma estructura y nombre `panoramica.jpg` que Higuera y una imagen de prueba diferente en `assets`. Registra el mismo correo de administrador con otra contraseña y carga la semilla. Pasa esa contraseña en `CMS_TEST_SECOND_PASSWORD`. Ejecuta `pnpm --dir apps/municipios-cms exec playwright test tests/municipios.spec.ts`. Abre `http://cms.villa.localhost:3100`. Comprueba cuentas independientes, navegación, archivos privados y revocación en dos pestañas. Después ejecuta `pnpm --dir apps/municipios-cms exec playwright test tests/backup.spec.ts` con ambas conexiones locales en el entorno. Usa una base temporal, comprueba controles de acceso al fichero, contraseña incorrecta, restauración y rechazo de duplicados. Requiere un propietario local con permiso para crear bases.

## Incorporar otro ayuntamiento

```sh
pnpm municipios:new villa-ejemplo "Villa Ejemplo" Cáceres https://villa.example.org https://sede.example.org
export MUNICIPIO=villa-ejemplo
export MUNICIPIOS_ORIGIN=http://villa.localhost:4321
pnpm municipios:check
```

El ejemplo es sintético. Reemplaza los datos de `municipalities/villa-ejemplo/config.json` por los verificados. Configura el origen sin ruta ni barra final. Añade el escudo con crédito y archivo `assets/escudo.svg` si tienes permiso. Personaliza únicamente los tokens en `theme.css`. La semilla define las secciones y el menú inicial. Conserva fuera de ella cualquier dato por confirmar. Usa las seis [skills municipales](../../.agents/skills) para inventario, migración, identidad, creación de bloques y revisión.

## Elegir alojamiento y dominios

El ayuntamiento conserva el dominio y el control del DNS. Un ejemplo, solo tras autorización municipal, sería `https://higueradealbalat.es` para el portal y `https://cms.higueradealbalat.es` para el personal. El editor siempre añade `cms.` al host registrado, incluido `www.` si se utiliza. No hay un dominio común de acceso ni que registrar cuentas en Reforma Digital. La sede electrónica sigue separada.

| Modalidad  | Quién opera el servicio                  | Aislamiento y responsabilidades                                                                                                             |
| ---------- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Municipal  | El propio ayuntamiento                   | Instalación exclusiva. Gestiona actualizaciones, disponibilidad y copias.                                                                   |
| Gestionada | Un proveedor elegido por el ayuntamiento | Puede ser exclusiva o compartida. Acordar acceso del operador, entrega de copias, salida y borrado.                                         |
| Provincial | Diputación u otra entidad compartida     | Una instalación para varios portales. Cada municipio administra sus cuentas. La operación y las incidencias de infraestructura son comunes. |

Las tres usan el mismo código. Si hace falta separar también operadores, base y claves, usa instalaciones distintas. Antes de activar el servicio hay que validar con el ayuntamiento las condiciones de alojamiento, seguridad, protección de datos y continuidad. Esta propuesta no acredita cumplimiento ni cambia el DNS real.

## Desplegar en una VPS

Carga `PGPASS`, `CMS_DB_PASSWORD`, `BETTER_AUTH_SECRET` y `MUNICIPIOS_VERSION` en el entorno de operación. Usa claves propias de cada instalación. En producción registra orígenes HTTPS sin barra final. Todos los puertos publicados están ligados a la interfaz local.

```sh
municipios_compose() {
  docker compose -f apps/municipios-cms/compose.yaml -f apps/municipios-cms/compose.vps.yaml "$@"
}
municipios_preparar() {
  MUNICIPIOS_ADMIN_DATABASE_URL="postgres://municipios:${PGPASS}@db:5432/municipios" \
    municipios_compose run --rm -e MUNICIPIO -e MUNICIPIOS_ORIGIN -e CMS_ADMIN_EMAIL \
    -e CMS_ADMIN_PASSWORD -e CMS_DB_PASSWORD -e MUNICIPIOS_ADMIN_DATABASE_URL cms pnpm run setup
}
municipios_compose build cms
municipios_compose up -d --wait db
```

Para cada alta, instala la carpeta en `municipalities/`, define `MUNICIPIO` y `MUNICIPIOS_ORIGIN` con un dominio público exclusivo, y proporciona las dos variables del primer administrador. La carpeta se monta en modo de solo lectura. Las altas posteriores reutilizan los cuatro servicios.

```sh
municipios_preparar
unset CMS_ADMIN_EMAIL CMS_ADMIN_PASSWORD
municipios_compose run --rm -e MUNICIPIO cms pnpm run seed
municipios_compose up -d cms publicar web
municipios_compose logs --tail 20 publicar
```

En el proxy inverso, configura DNS y certificados para cada par de dominios. Admite solo los nombres registrados y rechaza el resto antes de reenviar. Termina TLS en el puerto 443. Dirige los portales a `127.0.0.1:4321` y los subdominios privados a `127.0.0.1:3100`. Limita el acceso a estos últimos al personal. Con Nginx en el perímetro, aplica estas directivas en el `location /` de cada editor con `server_name` exacto.

```nginx
client_max_body_size 12m;
proxy_set_header Host $server_name;
proxy_set_header X-Forwarded-Host $server_name;
proxy_set_header X-Forwarded-Proto https;
proxy_set_header X-Forwarded-For $remote_addr;
proxy_set_header X-Real-IP $remote_addr;
proxy_pass http://127.0.0.1:3100;
```

En cada portal conserva también `Host`. Comprueba el acceso en `/acceso` de cada editor y actualiza los marcadores antiguos. Elimina la antigua variable de URL común del CMS. Comprueba `/index.md`, `/llms.txt` y `/pagefind/pagefind.js` por dominio. El registro rechaza reutilizar un dominio o cambiar el nombre de host de un portal existente. Los cambios de DNS y de dominio requieren una transición explícita del operador.

### Actualizar una instalación

Ensaya primero sobre una restauración. Si vienes del CMS de un solo municipio, conserva el proyecto Compose anterior con `export COMPOSE_PROJECT_NAME=municipios-higuera-de-albalat` o el nombre que usabas. Verifica los volúmenes antes de arrancar la base. Usa el identificador original en la primera migración. Las cuentas mantienen contraseñas y roles. Hay que volver a iniciar sesión. La migración no fusiona bases independientes.

Respalda la instalación, cambia la versión y ejecuta `municipios_compose build cms`. Detén `cms` y `publicar`, ejecuta `municipios_preparar` con un portal registrado y omite la semilla. Regenera los sitios con `municipios_compose run --rm publicar pnpm publish:site --all`. Verifica las salidas antes de recrear los servicios con `municipios_compose up -d --force-recreate cms publicar web`. Guarda la imagen y la copia anteriores para revertir. Cada publicación cambia únicamente el enlace `sitios/<dominio>/current`.

## Trasladar un ayuntamiento

Ejecuta los comandos desde la raíz en el host, con las dependencias de la misma versión en ambos extremos. Usa la conexión de aplicación local descrita arriba. Cierra la edición en origen durante el traslado, sin apagar el portal. Carga `MUNICIPIOS_BACKUP_PASSWORD` desde el gestor de secretos con una clave aleatoria de al menos 32 caracteres, exclusiva de la copia. Usa una carpeta privada fuera del repositorio y de la raíz pública.

```sh
umask 077
export MUNICIPIO=higuera-de-albalat
export MUNICIPIOS_BACKUP_FILE="$HOME/higuera-$(date +%Y%m%d-%H%M%S).age"
pnpm municipios:export
unset MUNICIPIOS_BACKUP_PASSWORD
```

La copia cifrada con [age](https://age-encryption.org/) contiene configuración, tema, escudo, biblioteca, revisiones, borradores, retiradas, cuentas, hashes de contraseña, bloqueos y permisos. Es confidencial. Transfiere el archivo y la clave por canales independientes y verifica su procedencia. No incluye sesiones, tokens, secretos de infraestructura, semillas de demostración ni otros ayuntamientos. Descarta archivos incompletos si el comando falla.

En destino prepara la imagen, PostgreSQL y las variables de la instalación, con sus propias claves. Carga la clave de la copia, `MUNICIPIOS_BACKUP_FILE` con la ruta absoluta recibida y `MUNICIPIOS_DATABASE_URL` de destino. Detén el publicador durante la comprobación. El identificador y dominio deben estar libres. La carpeta municipal debe faltar o coincidir en identidad. El proceso de restauración necesita escritura en `municipalities/` si falta la carpeta.

```sh
export MUNICIPIO=higuera-de-albalat
export MUNICIPIOS_ORIGIN=https://villa.example.org
MUNICIPIOS_ADMIN_DATABASE_URL="postgres://municipios:${PGPASS}@127.0.0.1:5448/municipios" pnpm municipios:restore
unset MUNICIPIOS_BACKUP_PASSWORD MUNICIPIOS_BACKUP_FILE
municipios_compose run --rm -e MUNICIPIO publicar pnpm publish:site
municipios_compose up -d cms publicar web
```

Sustituye el origen de ejemplo por el dominio municipal autorizado. La restauración prepara el esquema y requiere un administrador activo. Omite el alta y la semilla. Antes de cambiar el DNS, prueba en destino con resolución local el portal, los medios, una revisión y el acceso al CMS. Cada cuenta debe iniciar sesión de nuevo. Conserva el origen sin escrituras hasta validar el cambio y acuerda la retirada de los datos y las copias con el responsable. En caso de fallo vuelve al origen antes de aceptar ediciones.

## Copia completa de la instalación

```sh
umask 077
municipios_compose exec -T db pg_dump -U municipios -Fc municipios > "municipios-$(date +%F).dump"
```

El volcado abarca **todos** los ayuntamientos, incluidos usuarios, medios, historial y sesiones. Cífralo y guárdalo fuera de la VPS junto con una copia protegida de las claves y de las carpetas municipales. Para restaurar, prepara una base vacía en una instalación aislada y usa la versión de código correspondiente. El volcado omite roles de clúster. `setup` vuelve a conceder los permisos.

```sh
municipios_compose exec -T db pg_restore -U municipios -d municipios --no-acl --exit-on-error < copia.dump
municipios_preparar
municipios_compose run --rm publicar pnpm publish:site --all
```

Comprueba una ficha, una descarga y el acceso al editor de cada portal antes de dirigir tráfico. Si se perdieron credenciales, rota el secreto y revoca las sesiones antes de reabrir el acceso.

## Fuentes de Higuera y licencias

La [tabla de migración](../../municipalities/higuera-de-albalat/migracion.csv) recoge las 142 direcciones del [mapa municipal](https://higueradealbalat.es/sitemap.xml) del 22 de diciembre de 2026. Cien direcciones se asignaron a fichas, 38 a índices agrupados y dos a referencias legales del sitio original. Una crónica tenía dos direcciones y se conservó una sola ficha. La plantilla de error se excluyó. La columna de destino permite comprobar cada decisión.

La semilla de Higuera reúne 115 páginas editables, incluidas las 40 noticias de WordPress, los 25 eventos de su calendario y contenidos de la [sede](https://higuera.sedelectronica.es/) y [Bandomóvil](https://www.bandomovil.com/higueradealbalat). Los artículos y las actividades del archivo tienen redacción propia, fecha original y enlace a la fuente. Las fechas de agenda son las anunciadas. En Semana Santa de 2018 y San Sebastián de 2019 se explican discrepancias entre el texto y el calendario original.

El [aviso legal municipal](https://higueradealbalat.es/aviso-legal/) establece condiciones para reutilizar materiales y enlazar páginas interiores. Antes de abrir el portal al público, revisa esas condiciones con el Ayuntamiento y confirma las autorizaciones. No se han importado artículos íntegros, fotos sin licencia comprobada, el formulario de contacto, sus mensajes ni suscripciones. Los 81 PDF, un documento de Word y los 11 vídeos se enlazan en origen. El editor guarda catorce fotografías y un grabado con crédito y licencia. La galería solo carga el reproductor externo cuando el visitante lo solicita. Antes de presentar horarios como vigentes, confirma los datos del consultorio, la piscina, el centro de visitantes y el CASAB. Confirma igualmente la [corporación municipal](https://higueradealbalat.es/ayuntamiento/cargos-electos-y-personal/) y los modelos de solicitud.

Los recursos gráficos tienen sus propias licencias, independientes de la licencia del código.

- [Panorámica de Bluesharp](https://commons.wikimedia.org/wiki/File:Panoramica_de_Higuera.jpg) y [escudo de Ivanics](https://commons.wikimedia.org/wiki/File:Escudo_de_Higuera_%28C%C3%A1ceres%29.svg), originales bajo [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/).
- [Plaza de 19Tarrestnom65](https://commons.wikimedia.org/wiki/File:Higuera_de_Albalat_MMXIX_20.jpg) y [garganta de Sammy pompon](https://commons.wikimedia.org/wiki/File:Garganta_de_Descuernacabras.JPG), redimensionadas y convertidas a WebP bajo [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
- [Entrada al pueblo](https://commons.wikimedia.org/wiki/File:Higuera_de_Albalat_MMXIX_01.jpg), [calle](https://commons.wikimedia.org/wiki/File:Higuera_de_Albalat_MMXIX_03.jpg), [consultorio](https://commons.wikimedia.org/wiki/File:Higuera_de_Albalat_MMXIX_04.jpg), [centro social](https://commons.wikimedia.org/wiki/File:Higuera_de_Albalat_MMXIX_07.jpg) y [casa consistorial](https://commons.wikimedia.org/wiki/File:Higuera_de_Albalat_MMXIX_16.jpg) de 19Tarrestnom65, redimensionadas y convertidas a WebP bajo [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
- [Carretera de entrada](https://commons.wikimedia.org/wiki/File:Higuera_de_Albalat_MMXIX_02.jpg) de 19Tarrestnom65. Adaptación a WebP bajo [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
- [El Tajo desde la antigua N-V](https://commons.wikimedia.org/wiki/File:Antigua_NV_en_la_zona_de_Romangordo_y_Almaraz,_C%C3%A1ceres_07.jpg) de 19Tarrestnom65. Adaptación a WebP bajo [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
- [Abeja melífera](https://commons.wikimedia.org/wiki/File:Abeja_mel%C3%ADfera.jpg) de Rjcastillo. Adaptación a WebP bajo [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
- [Buitre en Monfragüe](https://commons.wikimedia.org/wiki/File:Buitre_en_Monfrag%C3%BCe.jpg) de Rsalaya. Adaptación a WebP bajo [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
- [Salto del Gitano](https://commons.wikimedia.org/wiki/File:Salto_del_Gitano._Parque_Nacional_de_Monfrag%C3%BCe.JPG) de Rescobarpa. Adaptación a WebP bajo [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
- [Río Ruecas, sierra de las Villuercas](https://commons.wikimedia.org/wiki/File:Disfrutando_del_paisaje._R%C3%ADo_Ruecas._Sierra_de_las_Villuercas.jpg) de JEREBEQUE TRAILS-horse riding holidays. Adaptación a WebP bajo [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
- [Puente de Almaraz, Las Glorias Nacionales (1852)](<https://commons.wikimedia.org/wiki/File:Las_Glorias_Nacionales,_1852_%22Puente_de_Almaraz%22._(4013966976).jpg>) de Biblioteca de la Universidad de Sevilla. Adaptación a WebP bajo [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/).
