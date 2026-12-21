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

Usa una base nueva de PostgreSQL 17 por municipio. Conserva los valores de entorno en un archivo privado fuera del repositorio y cárgalos en cada terminal. Genera las claves una sola vez. Un cambio de contraseña en Compose no modifica un volumen existente.

```sh
export MUNICIPIO=higuera-de-albalat
export PGPASS=$(openssl rand -hex 24)
export BETTER_AUTH_SECRET=$(openssl rand -hex 32)
export BETTER_AUTH_URL=http://127.0.0.1:3100
export MUNICIPIOS_ORIGIN=http://localhost:4321
export MUNICIPIOS_DATABASE_URL="postgres://municipios:${PGPASS}@127.0.0.1:5448/municipios"
docker compose -f apps/municipios-cms/compose.yaml up -d --wait db
```

Proporciona `CMS_ADMIN_EMAIL` y `CMS_ADMIN_PASSWORD` mediante el gestor de secretos de la instalación solo para el alta inicial. Usa entre 12 y 128 caracteres para la contraseña. El comando prepara tablas y crea el primer administrador únicamente si aún no hay usuarios. El registro público está cerrado.

```sh
pnpm municipios:setup
unset CMS_ADMIN_EMAIL CMS_ADMIN_PASSWORD
pnpm municipios:seed
pnpm municipios:cms
```

Entra en [el editor local](http://127.0.0.1:3100/acceso). La semilla se importa una vez y exige un catálogo y una biblioteca vacíos. Arranca `pnpm municipios:publish --watch` en otra terminal. Sin `--watch` solo genera una vez. Para comprobar la publicación local, detén `municipios:dev` y sirve la copia publicada.

```sh
python3 -m http.server 4321 --bind 127.0.0.1 --directory "apps/municipios-cms/.cache/publicaciones/$MUNICIPIO/current"
```

Usa un único publicador por instalación. En local, evita ejecutar otra compilación de Astro en el mismo directorio mientras el publicador esté en marcha. En Compose cada proceso tiene su propio directorio de trabajo.

## Publicar contenido

1. En **Usuarios**, un administrador crea cuentas de edición o administración. Puede desactivarlas. El personal editor puede publicar y retirar contenido. El acceso al CMS es independiente de la sede.
2. En **Imágenes y documentos**, sube imágenes o PDF con descripción, autor, licencia y fuente. Comprueba los datos visibles y los metadatos de los PDF. Para sustituir un archivo, sube otro y cámbialo en la ficha. Las revisiones anteriores mantienen su referencia.
3. En **Contenidos**, abre la portada para editar menú, fotografía, contacto y horarios. Para crear una ficha, elige **Nueva página**, usa una dirección estable como `noticias/pleno` y añade bloques. Crea antes la sección `noticias`. El título y la entradilla se usan también en buscadores.
4. Comprueba la fuente, fecha y vigencia. Guarda un borrador y revisa **Vista previa**. Si otro usuario guardó cambios, vuelve a abrir la versión más reciente antes de editar. En el historial puedes recuperar una versión anterior como nuevo borrador.
5. Pulsa **Publicar**. El proceso comprueba los cambios cada 15 segundos. Tras compilar comprueba HTML, Markdown, enlaces e índice. Revisa la página y `llms.txt`. En caso de fallo consulta los registros de `publicar` y corrige el contenido. La versión anterior permanece disponible.
6. Antes de **Retirar**, elimina enlaces manuales a la página y retira o mueve sus páginas hijas. Los listados se actualizan automáticamente. Una vigencia da contexto al lector. Para retirar una ficha caducada hay que usar la acción editorial.

## Comprobar el editor

En una instalación local de prueba con el CMS en el puerto 3100, proporciona `CMS_TEST_EMAIL` y `CMS_TEST_PASSWORD` de una cuenta de esa instalación. Ejecuta `pnpm --dir apps/municipios-cms exec playwright test tests/editor.spec.ts`. Esta prueba crea un borrador sintético, comprueba el historial y simula dos editores concurrentes. Para comprobar también la generación, publica una ficha de prueba, comprueba su Markdown, guarda otro borrador y retírala. Espera la confirmación del publicador entre pasos y recarga el panel. Nunca uses una base municipal real para estas pruebas.

## Incorporar otro ayuntamiento

```sh
pnpm municipios:new villa-ejemplo "Villa Ejemplo" Cáceres https://villa.example.org https://sede.example.org
export MUNICIPIO=villa-ejemplo
pnpm municipios:check
```

El ejemplo es sintético. Reemplaza los datos de `municipalities/villa-ejemplo/config.json` por los verificados. Configura el origen sin ruta ni barra final. Añade el escudo con crédito y archivo `assets/escudo.svg` si tienes permiso. Personaliza únicamente los tokens en `theme.css`. La semilla define las secciones y el menú inicial. Conserva fuera de ella cualquier dato por confirmar. Usa las seis [skills municipales](../../.agents/skills) para inventario, migración, identidad, creación de bloques y revisión.

## Desplegar en una VPS

En una copia versionada del repositorio carga `MUNICIPIO`, `PGPASS`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` y `MUNICIPIOS_ORIGIN`. Usa dos orígenes HTTPS distintos sin barra final. Define `MUNICIPIOS_VERSION` con la versión que se va a instalar. Compose crea un proyecto separado por municipio. Para varias instalaciones en la misma máquina cambia también `PGPORT`, `CMS_PORT` y `WEB_PORT`. Los puertos se enlazan a la interfaz local. Configura el proxy inverso para que conserve el host, termine TLS y admita hasta 12 MB en el editor. Restringe el dominio del CMS al personal.

```sh
municipios_compose() {
  docker compose -f apps/municipios-cms/compose.yaml -f apps/municipios-cms/compose.vps.yaml "$@"
}
municipios_compose build cms
municipios_compose up -d --wait db
municipios_compose run --rm -e CMS_ADMIN_EMAIL -e CMS_ADMIN_PASSWORD cms pnpm run setup
unset CMS_ADMIN_EMAIL CMS_ADMIN_PASSWORD
municipios_compose run --rm cms pnpm run seed
municipios_compose up -d cms publicar web
municipios_compose logs --tail 20 publicar
```

El proxy público apunta a Nginx en el puerto 4321 y el privado al editor en el 3100. Nginx solo puede leer el volumen de publicaciones. Para actualizar, prueba primero la versión en una copia, realiza una copia de seguridad, compila la nueva imagen, ejecuta `municipios_compose run --rm cms pnpm run setup` y recrea los servicios. Omite la importación inicial. Conserva la imagen anterior para revertir. No reutilices datos entre ayuntamientos.

## Copias y recuperación

```sh
umask 077
municipios_compose exec -T db pg_dump -U municipios -Fc municipios > "$MUNICIPIO-$(date +%F).dump"
```

El volcado incluye cuentas, historial, medios y sesiones. Cífralo, conserva una copia fuera de la VPS y respalda por separado las claves y la versión de configuración. Ensaya la restauración en una instalación aislada con una base vacía, el mismo identificador y la versión del código correspondiente.

```sh
municipios_compose exec -T db pg_restore -U municipios -d municipios --exit-on-error < copia.dump
municipios_compose run --rm cms pnpm publish:site
```

Verifica inicio, acceso al editor, fuente de una ficha y una descarga antes de dirigir tráfico. Si se perdieron credenciales, rota el secreto y revoca las sesiones antes de reabrir el acceso.

## Fuentes de Higuera y licencias

Selección editorial contrastada el 21 de diciembre de 2026 con la [web municipal](https://higueradealbalat.es/), su [relación de cargos](https://higueradealbalat.es/ayuntamiento/cargos-electos-y-personal/), la [sede](https://higuera.sedelectronica.es/) y [Bandomóvil](https://www.bandomovil.com/higueradealbalat). Cada ficha enlaza el original. Las noticias de archivo conservan sus fechas. Pendientes de validación municipal quedan el horario de atención y la vigencia de las delegaciones y de los modelos descargables. Los formularios se enlazan en origen.

Los recursos gráficos tienen sus propias licencias, independientes de la licencia del código.

- [Panorámica de Bluesharp](https://commons.wikimedia.org/wiki/File:Panoramica_de_Higuera.jpg) y [escudo de Ivanics](https://commons.wikimedia.org/wiki/File:Escudo_de_Higuera_%28C%C3%A1ceres%29.svg), originales bajo [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/).
- [Plaza de 19Tarrestnom65](https://commons.wikimedia.org/wiki/File:Higuera_de_Albalat_MMXIX_20.jpg) y [garganta de Sammy pompon](https://commons.wikimedia.org/wiki/File:Garganta_de_Descuernacabras.JPG), redimensionadas y convertidas a WebP bajo [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
