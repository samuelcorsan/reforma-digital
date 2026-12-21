<p align="center">
  <img src="apps/web/app/icon.svg" alt="" width="64" height="64">
</p>

<h1 align="center">Reforma Digital</h1>

<p align="center">
  <strong>La próxima reforma de la Administración, hecha en comunidad.</strong><br>
  Una iniciativa abierta para que relacionarse con el Estado sea más claro, accesible y sencillo.
</p>

<p align="center">
  <a href="#la-iniciativa">La iniciativa</a>
  &nbsp;·&nbsp;
  <a href="CONTRIBUTING.md">Contribuir</a>
  &nbsp;·&nbsp;
  <a href="SECURITY.md">Seguridad y privacidad</a>
</p>

<p align="center">
  <a href="https://github.com/samuelcorsan/reforma-digital/actions/workflows/ci.yml"><img src="https://github.com/samuelcorsan/reforma-digital/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="https://reforma-digital.es"><img src="https://img.shields.io/badge/estado-experimental-ad182b?labelColor=141414" alt="Estado: experimental"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/licencia-MIT-f1c232?labelColor=141414" alt="Licencia MIT"></a>
</p>

## La iniciativa

Reforma Digital propone mejorar la manera en que nos relacionamos con la Administración a través de internet. Una sede electrónica es una ventanilla pública: su diseño influye en que una persona entienda qué necesita, encuentre el trámite correcto y pueda avanzar con confianza.

Pedir una cita, responder a una notificación o buscar una ayuda exige conocer palabras, organismos y procedimientos que no forman parte de la vida cotidiana. Queremos que las webs públicas acompañen a quien las usa: que expliquen dónde está, qué se le pide y qué viene después. Entender una pantalla no debería exigir conocer de antemano el funcionamiento de la Administración.

La propuesta empieza por esa experiencia. Podemos estudiar las páginas, probar otras formas de presentar la información y compartir mejoras concretas sin cambiar las normas del procedimiento. El código abierto permite que cualquiera examine las decisiones, proponga alternativas y reutilice el trabajo.

## Qué queremos mejorar

- **Encontrar el camino.** Partir de la necesidad de una persona y ayudarla a localizar el organismo, los requisitos y el trámite que le corresponden, con fuentes oficiales que pueda consultar.
- **Entender cada paso.** Dar contexto a los formularios, ordenar las opciones y mostrar los avisos donde hacen falta, conservando la información y las validaciones oficiales.
- **Aprender una vez.** Compartir criterios de diseño entre sedes para que lo aprendido en un trámite sirva en el siguiente.
- **Poder participar.** Hacer públicas las propuestas, las decisiones de diseño y las comprobaciones, para que ciudadanía y equipos públicos puedan discutirlas y mejorarlas.

Una interfaz más clara puede ahorrar dudas a quien hace un trámite, trabajo repetido a una empresa y solicitudes que necesitan subsanación a un equipo público. Esos son los beneficios que buscamos; comprobarlos con personas y recorridos reales forma parte del trabajo.

## Proyectos

- [Reforma Digital Municipios](docs/municipios/README.md) permite gestionar varios portales en una instalación autoalojada con cuentas independientes por municipio. Higuera de Albalat es la primera propuesta independiente.
- [El Congreso](https://reforma-digital.es/congreso) explica debates y votaciones con datos de Escaño Abierto.
- [Elecciones](https://reforma-digital.es/elecciones) reúne resultados, encuestas y entrevistas.
- [API pública](https://reforma-digital.es/developers/api) y [biblioteca MCP](https://reforma-digital.es/developers/mcp) para consultar y reutilizar datos.

**Proyecto independiente, sin vinculación con la Administración.**

## Cómo sumarte

La iniciativa necesita experiencia de uso, diseño, conocimiento de los procedimientos y desarrollo. Puedes participar aunque no escribas código:

- Contar dónde te has atascado en una web pública y qué información te habría ayudado, sin compartir datos personales ni documentos privados.
- Proponer mejoras de textos, navegación o accesibilidad, y ayudar a comprobarlas.
- Revisar fuentes y requisitos para detectar explicaciones incompletas o confusas.
- Mejorar una página, añadir un servidor MCP o contribuir a los componentes compartidos.

Puedes [abrir una propuesta en GitHub](https://github.com/samuelcorsan/reforma-digital/issues) o seguir la [guía para contribuir](CONTRIBUTING.md). Si trabajas en una sede electrónica y quieres explorar cómo llevar estas mejoras a su web, puedes contactar con [Samu](https://x.com/disamdev) o [Leo](https://x.com/mrloldev).

## En este repositorio

[apps/web](apps/web) sirve la web y los endpoints con Next.js. [apps/ingestion](apps/ingestion) carga datos del Congreso en PostgreSQL. [packages](packages) contiene el sistema de diseño, la conexión a datos, MCP y las integraciones con Renfe y Alsa. Las [CLI](clis) se conservan como submódulos independientes.

El [portal estático](apps/municipios) y el [editor municipal](apps/municipios-cms) se despliegan por separado de la web principal. Para ver Higuera usa Node 24 y `pnpm municipios:dev`.

## Desarrollo

Usa **Node.js 24** y **pnpm 11**. Las comprobaciones completas requieren al menos Node 22.23.4 por Astro. Desde la raíz:

```sh
pnpm install --frozen-lockfile
pnpm dev                     # Web en http://localhost:3000
```

`/congreso` y casi todo `/elecciones` leen de Postgres. Para verlos en local con datos reales (necesita Docker y Python 3.12+; la primera vez descarga unos 120 MB y ocupa cerca de 1 GB en `.cache/`):

```sh
pnpm dev:data                # Postgres de compose.yaml con los datos del Congreso
DATABASE_URL=postgres://gov:gov@127.0.0.1:5442/gov pnpm dev
```

Consulta [.env.example](.env.example) para las integraciones opcionales. La pregunta de la biblioteca MCP usa AI Gateway.

### Comprobaciones

```sh
pnpm check
pnpm exec playwright install chromium
pnpm test:e2e
```

Consulta las guías de [contribución](CONTRIBUTING.md), [diseño](DESIGN.md), [Congreso](docs/congreso.md) y [seguridad](SECURITY.md).

## Licencia

Código bajo licencia [MIT](LICENSE).
