# Reforma Digital Municipios

[Arquitectura y flujos](arquitectura.md) · [Componentes y capturas](componentes.md) · [Higuera de Albalat](../../municipalities/higuera-de-albalat)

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

La instalación comparte un PostgreSQL 17 y un CMS. Guarda las claves fuera del repositorio y genéralas una sola vez. Un cambio en Compose no modifica las contraseñas de un volumen existente. Cada ayuntamiento tiene un dominio público y una ruta de administración. Incluso con el mismo correo, cada cuenta tiene sus propias credenciales y permisos.

```sh
export PGPASS=$(openssl rand -hex 24)
export CMS_DB_PASSWORD=$(openssl rand -hex 24)
export BETTER_AUTH_SECRET=$(openssl rand -hex 32)
export BETTER_AUTH_URL=http://127.0.0.1:3100
export MUNICIPIOS_DATABASE_URL="postgres://municipios_app:${CMS_DB_PASSWORD}@127.0.0.1:5448/municipios"
docker compose -f apps/municipios-cms/compose.yaml up -d --wait db
```

Carga `CMS_ADMIN_EMAIL` y `CMS_ADMIN_PASSWORD` desde el gestor de secretos para crear el primer administrador municipal. Usa de 12 a 128 caracteres. El registro público está cerrado. Solo `setup` recibe una conexión de propietario. La comprobación de esquema de Better Auth se ejecuta en este paso, antes de usar las transacciones por municipio.

```sh
export MUNICIPIO=higuera-de-albalat
export MUNICIPIOS_ORIGIN=http://higuera.localhost:4321
MUNICIPIOS_ADMIN_DATABASE_URL="postgres://municipios:${PGPASS}@127.0.0.1:5448/municipios" pnpm municipios:setup
unset CMS_ADMIN_EMAIL CMS_ADMIN_PASSWORD
pnpm municipios:seed
unset PGPASS CMS_DB_PASSWORD MUNICIPIO MUNICIPIOS_ORIGIN
pnpm municipios:cms
```

Entra en [el editor de Higuera](http://127.0.0.1:3100/m/higuera-de-albalat/acceso). Arranca `pnpm municipios:publish --watch` en otra terminal con `MUNICIPIOS_DATABASE_URL`. Procesa todos los portales pendientes. Para regenerar por cambios de código o de tema usa `pnpm municipios:publish --all` o `MUNICIPIO=higuera-de-albalat pnpm municipios:publish` con el publicador detenido. La semilla solo se importa en un catálogo y una biblioteca municipales vacíos.

Para previsualizar un único dominio, detén `municipios:dev` y abre [Higuera](http://higuera.localhost:4321) tras iniciar este servidor. Para varios dominios usa el Nginx de Compose.

```sh
python3 -m http.server 4321 --bind 127.0.0.1 --directory apps/municipios-cms/.cache/publicaciones/sitios/higuera.localhost/current
```

## Publicar contenido

1. En **Usuarios**, un administrador crea cuentas de edición o administración. Puede desactivarlas. El personal editor puede publicar y retirar contenido. El acceso al CMS es independiente de la sede.
2. En **Imágenes y documentos**, sube imágenes o PDF con descripción, autor, licencia y fuente. Comprueba los datos visibles y los metadatos de los PDF. Para sustituir un archivo, sube otro y cámbialo en la ficha. Las revisiones anteriores mantienen su referencia.
3. En **Contenidos**, abre la portada para editar menú, fotografía, contacto y horarios. Para crear una ficha, elige **Nueva página**, usa una dirección estable como `noticias/pleno` y añade bloques. Crea antes la sección `noticias`. El título y la entradilla se usan también en buscadores.
4. Comprueba la fuente, fecha y vigencia. Guarda un borrador y revisa **Vista previa**. Si otro usuario guardó cambios, vuelve a abrir la versión más reciente antes de editar. En el historial puedes recuperar una versión anterior como nuevo borrador.
5. Pulsa **Publicar**. El proceso comprueba los cambios cada tres segundos. Tras compilar comprueba HTML, Markdown, enlaces e índice. Revisa la página y `llms.txt`. En caso de fallo consulta los registros de `publicar` y corrige el contenido. La versión anterior permanece disponible.
6. Antes de **Retirar**, elimina enlaces manuales a la página y retira o mueve sus páginas hijas. Los listados se actualizan automáticamente. Una vigencia da contexto al lector. Para retirar una ficha caducada hay que usar la acción editorial.

## Comprobar el editor

En una instalación local de prueba con el CMS en el puerto 3100, proporciona `CMS_TEST_EMAIL` y `CMS_TEST_PASSWORD` de una cuenta de esa instalación. Ejecuta `pnpm --dir apps/municipios-cms exec playwright test tests/editor.spec.ts`. Esta prueba crea un borrador sintético, comprueba el historial y simula dos editores concurrentes. Para comprobar también la generación, publica una ficha de prueba, comprueba su Markdown, guarda otro borrador y retírala. Espera la confirmación del publicador entre pasos y recarga el panel. Nunca uses una base municipal real para estas pruebas.

Para la prueba de aislamiento, crea también `villa-de-prueba` con el nombre `Villa de Prueba` y un origen distinto, por ejemplo `http://villa.localhost:4321`. En una copia de prueba añade a su portada `settings.image` con la misma estructura y nombre `panoramica.jpg` que Higuera y una imagen de prueba diferente en `assets`. Registra el mismo correo de administrador con otra contraseña y carga la semilla. Pasa esa contraseña en `CMS_TEST_SECOND_PASSWORD`. Ejecuta `pnpm --dir apps/municipios-cms exec playwright test tests/municipios.spec.ts`. Comprueba cuentas independientes, navegación, archivos privados y revocación en dos pestañas.

## Incorporar otro ayuntamiento

```sh
pnpm municipios:new villa-ejemplo "Villa Ejemplo" Cáceres https://villa.example.org https://sede.example.org
export MUNICIPIO=villa-ejemplo
export MUNICIPIOS_ORIGIN=http://villa.localhost:4321
pnpm municipios:check
```

El ejemplo es sintético. Reemplaza los datos de `municipalities/villa-ejemplo/config.json` por los verificados. Configura el origen sin ruta ni barra final. Añade el escudo con crédito y archivo `assets/escudo.svg` si tienes permiso. Personaliza únicamente los tokens en `theme.css`. La semilla define las secciones y el menú inicial. Conserva fuera de ella cualquier dato por confirmar. Usa las seis [skills municipales](../../.agents/skills) para inventario, migración, identidad, creación de bloques y revisión.

## Desplegar en una VPS

Carga `PGPASS`, `CMS_DB_PASSWORD`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` y `MUNICIPIOS_VERSION` en el entorno de operación. En producción usa HTTPS sin barra final. El proxy inverso debe terminar TLS, conservar el host, sustituir las cabeceras de IP por valores de confianza y permitir hasta 12 MB en el editor. Restringe el dominio del CMS al personal. Todos los puertos publicados están ligados a la interfaz local.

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

Para cada alta, instala la carpeta en `municipalities/`, define `MUNICIPIO` y `MUNICIPIOS_ORIGIN` con un dominio público exclusivo, y proporciona las dos variables del primer administrador. Usa un dominio distinto al del editor. La carpeta se monta en modo de solo lectura. Las altas posteriores reutilizan los cuatro servicios.

```sh
municipios_preparar
unset CMS_ADMIN_EMAIL CMS_ADMIN_PASSWORD
municipios_compose run --rm -e MUNICIPIO cms pnpm run seed
municipios_compose up -d cms publicar web
municipios_compose logs --tail 20 publicar
```

Dirige todos los dominios públicos al puerto 4321 y el privado al 3100. Comprueba `/index.md`, `/llms.txt` y `/pagefind/pagefind.js` por dominio. El registro rechaza reutilizar un dominio o cambiar el nombre de host de un portal existente. Los cambios de DNS y de dominio requieren una transición explícita del operador.

### Actualizar una instalación

Ensaya primero sobre una restauración. Si vienes del CMS de un solo municipio, conserva el proyecto Compose anterior con `export COMPOSE_PROJECT_NAME=municipios-higuera-de-albalat` o el nombre que usabas. Verifica los volúmenes antes de arrancar la base. Usa el identificador original en la primera migración. Las cuentas mantienen contraseñas y roles. Hay que volver a iniciar sesión. La migración no fusiona bases independientes.

Respalda la instalación, cambia la versión y ejecuta `municipios_compose build cms`. Detén `cms` y `publicar`, ejecuta `municipios_preparar` con un portal registrado y omite la semilla. Regenera los sitios con `municipios_compose run --rm publicar pnpm publish:site --all`. Verifica las salidas antes de recrear los servicios con `municipios_compose up -d --force-recreate cms publicar web`. Guarda la imagen y la copia anteriores para revertir. Cada publicación cambia únicamente el enlace `sitios/<dominio>/current`.

## Copias y recuperación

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

Selección editorial contrastada el 21 de diciembre de 2026 con la [web municipal](https://higueradealbalat.es/), su [relación de cargos](https://higueradealbalat.es/ayuntamiento/cargos-electos-y-personal/), la [sede](https://higuera.sedelectronica.es/) y [Bandomóvil](https://www.bandomovil.com/higueradealbalat). Cada ficha enlaza el original. Las noticias de archivo conservan sus fechas. Pendientes de validación municipal quedan el horario de atención y la vigencia de las delegaciones y de los modelos descargables. Los formularios se enlazan en origen.

Los recursos gráficos tienen sus propias licencias, independientes de la licencia del código.

- [Panorámica de Bluesharp](https://commons.wikimedia.org/wiki/File:Panoramica_de_Higuera.jpg) y [escudo de Ivanics](https://commons.wikimedia.org/wiki/File:Escudo_de_Higuera_%28C%C3%A1ceres%29.svg), originales bajo [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/).
- [Plaza de 19Tarrestnom65](https://commons.wikimedia.org/wiki/File:Higuera_de_Albalat_MMXIX_20.jpg) y [garganta de Sammy pompon](https://commons.wikimedia.org/wiki/File:Garganta_de_Descuernacabras.JPG), redimensionadas y convertidas a WebP bajo [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
