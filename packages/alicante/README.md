# @reforma-digital/alicante

Servidor MCP de solo lectura del Ayuntamiento de Alicante: cita previa, catálogo de trámites,
fichas de trámites, carpeta ciudadana, normativa municipal, normativa urbanística, noticias,
agenda, tablón de anuncios y edictos, boletines oficiales y deportes, publicado por la web en
`https://reforma-digital.es/mcp/alicante`. No es oficial: usa las webs públicas del Ayuntamiento
como las usan sus propias páginas.

Es un port a TypeScript de la parte de lectura de
[alicante-cli](https://github.com/aam9063/alicante-cli) (MIT, ver `data/LICENSE-alicante-cli`), a
partir del commit `d94f25c` (versión 0.2.0). Cada herramienta corresponde a un comando de
`alicante`:

| Herramienta         | Comando de alicante-cli          | Qué hace                                                                                            |
| ------------------- | -------------------------------- | --------------------------------------------------------------------------------------------------- |
| `servicios_cita`    | `alicante appointments services` | Gestiones del Ayuntamiento que se pueden pedir con cita en línea                                    |
| `huecos_cita`       | `alicante appointments slots`    | Horas libres de un día para una gestión                                                             |
| `proximo_hueco`     | `alicante appointments next`     | Próximo hueco libre desde mañana                                                                    |
| `buscar_tramites`   | `alicante procedures search`     | Catálogo de trámites: busca por texto y área, con su ficha o su trámite online                      |
| `ver_tramite`       | `alicante procedures show`       | Ficha de un trámite: descripción, documentos, lugares y enlace online con handoff                   |
| `enlace_carpeta`    | `alicante access`                | Enlace de entrada a la carpeta ciudadana para una sección, con su handoff                           |
| `regs_list`         | `alicante regs list`             | Ordenanzas, reglamentos y ordenanzas fiscales con su tipo en dos niveles                            |
| `regs_drafts`       | `alicante regs drafts`           | Proyectos de reglamentos y su fase de tramitación, con plazo y enlace                               |
| `urban_regs_search` | `alicante urban`                 | Normativa urbanística: ordenanzas, instrucciones y criterios interpretativos                        |
| `news`              | `alicante news`                  | Noticias del Ayuntamiento con su entradilla y su fecha de publicación                               |
| `events`            | `alicante events`                | Agenda municipal: eventos con su ventana, categoría, horas y descripción                            |
| `notices_list`      | `alicante notices`               | Tablón de anuncios y edictos: municipales y de otros organismos, con su fecha                       |
| `bulletin_list`     | `alicante bulletin boe` / `dogv` | Anuncios del Ayuntamiento en el BOE o el DOGV: sumario o número diario con su referencia            |
| `sports_facilities` | `alicante sports facilities`     | Instalaciones deportivas municipales: dirección, horario, noticia de horarios de piscinas y reserva |
| `sports_calendar`   | `alicante sports calendar`       | Calendario de la temporada deportiva: ventanas de actividades y plazos de trámites                  |
| `budget_show`       | `alicante budget`                | Presupuesto municipal y modificaciones con el PDF oficial enlazado de cada documento                |
| `taxes_calendar`    | `alicante taxes calendar`        | Calendario del contribuyente: periodos voluntarios de cobro de cada tributo municipal               |
| `holidays`          | `alicante holidays`              | Días inhábiles de la Sede Electrónica de Alicante por año o texto                                   |
| `bus_stops`         | `alicante bus stops`             | Paradas del bus urbano con las líneas que pasan por cada una, desde el GTFS del NAP                 |
| `bus_arrivals`      | `alicante bus arrivals`          | Próximas salidas programadas de una parada para el día de servicio                                  |
| `bus_route`         | `alicante bus route`             | Paradas de una línea del bus urbano en el orden del horario                                         |

Cada módulo de `src/` dice de qué fichero de alicante-cli viene. Diferencias deliberadas:

- El contrato de salida va en español y con la forma del repo (`schema_version: 1`, `consulta`,
  `meta`, la lista de resultados y `atribucion`), no con las claves inglesas ni los códigos de
  salida de la CLI. `meta` lleva `consultado`, `edad_segundos`, `desde_cache`, `total`
  (coincidencias antes del límite) y `aviso` cuando hay nota.
- No hay `stale`: en la web no hay caché en disco que pueda servir un dato viejo como actual. La
  única caché es la de memoria del proceso y `desde_cache` lo dice. `regs_list` y `regs_drafts`
  aceptan `offline`: sirven solo la caché del proceso (aunque haya caducado) y fallan si no tiene
  datos, sin tocar la red. `urban_regs_search` no admite `offline`, igual que su herramienta de
  origen.
- Solo lectura: la reserva y la cancelación (`appointments book`, `appointments cancel`) se quedan
  fuera, igual que `watch_*`, `tramitar_*` y la consulta de una cita ya reservada
  (`appointments show`), que pide documento. Para reservar o anular hay que ir a la web oficial de
  cita previa.
- El servidor tampoco abre el tramitador (`bpm.alicante.es`), ni sigue el enlace de identificación de
  la carpeta ciudadana: los dos viajan como datos en el handoff. Una ficha cuyo enlace no está en las
  webs que lee el servidor se responde desde la propia fila del catálogo, sin pedirla.
- `auth` dice cómo se entra al trámite: `clave` si el enlace es del tramitador, `certificado` si la
  ficha exige certificado y `ninguna` si la ficha no publica enlace online (presencial). Las filas
  del catálogo que no son del tramitador salen con `auth: null`, porque no tienen ficha.
- Los handoff de `ver_tramite` y `enlace_carpeta` omiten los campos de estado local que la CLI
  rellenaba siempre igual (`alternatives` vacío, `clave_status: unknown` y `checked_at: null`): aquí
  el handoff solo lleva `requerido`, `nivel`, `metodos`, `url` e `instrucciones`.
- Los mensajes de error nombran los argumentos de la herramienta (`antes_de`, `desde`, `manana`,
  `tarde`, `servicio`, `fecha`, `id`, `seccion`, `limite`), no las opciones ni los subcomandos de la
  CLI (`--before`, `--morning`, `procedures search`…), que en un servidor MCP no existen.
- `oficina` no viaja en los huecos porque la fuente solo da la hora.
- `huecos_cita` comprueba que la gestión exista y rechaza fechas anteriores a hoy en Madrid; si la
  fecha supera el horizonte de la gestión (`dias_anticipacion`), lo avisa en `meta.aviso`.
- `proximo_hueco` empieza mañana y recorre como máximo 31 días por llamada; si no encuentra hueco,
  el aviso dice hasta qué fecha ha mirado y con qué `desde` seguir. Si la gestión es
  `solo_telefono`, avisa de que no se reserva en línea. No admite `refrescar`: los huecos se cachean
  2 minutos. `servicios_cita` y `huecos_cita` sí conservan `refrescar`.
- La caché en memoria es por URL y tiene tope (500 respuestas): el endpoint de cita previa es
  público y la URL lleva la fecha que pida quien llama, así que sin tope crecería sin límite. El
  catálogo y las fichas de trámites caducan a las 24 horas y la carpeta ciudadana a los 7 días;
  `refrescar` en las tres herramientas ignora la caché y vuelve a consultar la fuente. El listado
  de normativa y la página de urbanismo caducan a las 24 horas, y las iniciativas normativas a 1
  hora; `refresh` (el nombre que conservan del contrato de origen) ignora la caché. El listado de
  noticias caduca a los 15 minutos, la agenda a las 6 horas y el tablón de edictos a los 15
  minutos.
- Las tres herramientas de normativa conservan el nombre y los parámetros de `alicante-cli`
  (`regs_list`, `regs_drafts`, `urban_regs_search`, y `area`, `kind`, `year`, `grep`, `limit`,
  `refresh`, `offline`), con las descripciones en español del contrato de origen. El listado de
  normas no publica fechas ni referencia del BOP: esos campos viajan como `null` y cada norma
  lleva `publicacion_sin_verificar: true`; `year` filtra sin inventar fechas y lo advierte en
  `meta.aviso`. `regs_search` y `reg_show` no están: leen el índice local que rellena
  `alicante regs sync`, un comando de escritura que este servidor no ejecuta.
- `news` y `events` conservan el nombre y los parámetros de `alicante-cli` (`since`, `until`,
  `grep`, `limit`, `refresh`, `offline`), con las descripciones en español del contrato de origen.
  `news` recorre el listado una página por petición (32 filas por página, tope de 10 páginas) solo
  hasta la profundidad que pide `limit`; `meta.aviso` dice cuántas páginas se leyeron de las que
  anuncia el paginador y, cuando una página posterior no se puede leer, el recorrido se corta con
  lo que ya había y lo advierte en lugar de dar el listado por terminado. El aviso nombra el
  argumento `limit` de la herramienta, no la opción `--limit` de la CLI. `events` ordena por
  fecha de inicio y deja al final los eventos que la página no fecha; un evento de varios días
  entra en la ventana si se solapa con ella. Los campos de salida van en español: una noticia
  lleva `id`, `titulo`, `entradilla`, `publicada_en` y `url`; un evento lleva `id`, `titulo`,
  `categoria`, `empieza_en`, `termina_en`, `hora_inicio`, `hora_fin`, `descripcion` y `url`. La
  fecha de publicación es el día que publica el portal a medianoche en Madrid y las horas de la
  agenda se reproducen tal cual las escribe la fuente. El recorrido de páginas no espera los 10 s
  de `Crawl-delay` que la CLI respeta entre página y página: el servidor lee páginas consecutivas
  dentro del tiempo límite de una petición HTTP, una por petición y con el mismo tope de 10.
- `notices_list` conserva el nombre y los parámetros de `alicante-cli` (`municipal`, `others`,
  `since`, `until`, `grep`, `limit`, `refresh`, `offline`), con las descripciones en español del
  contrato de origen. Los edictos salen con `id`, `titulo`, `categoria` (`municipal` u
  `otros_organismos`), `publicado_en`, `url`, `expediente` y `titulo_original`; el expediente
  solo viaja cuando viene en el título (nunca se inventa) y la descripción del edicto se
  descarta: los datos de terceros se muestran al vuelo y no se guardan más allá de la caché en
  memoria del proceso. `meta.aviso` lleva el aviso de datos de terceros y `meta.publicado_en`
  la fecha de la cabecera del feed. El feed se decodifica en la codificación que declara
  (ISO-8859-1) y un feed que deja de encajar con la forma documentada responde que la web del
  Ayuntamiento ha cambiado. `municipal` y `others` son excluyentes y `grep` es texto plano sobre
  el título, sin expresiones regulares; `offline` sirve solo la caché del proceso (falla si está
  vacía, sin tocar la red) y `refresh` la ignora.
- `bulletin_list` conserva el nombre y los parámetros de `alicante-cli` (`bulletin`, `since`,
  `grep`, `limit`, `refresh`, `offline`), con las descripciones en español del contrato de
  origen. `bulletin` vale `boe` (por defecto), `dogv` o `bop`; `since` es el primer día del
  recorrido, que acaba hoy en Madrid, y se acota a los 7 días más recientes (la API sirve un día
  por petición) con el tope dicho en `meta.aviso`. `grep` es texto plano sobre el título, sin
  expresiones regulares, y `limit` 0 no limita. Cada anuncio lleva `id`, `boletin` (`BOE`,
  `DOGV` o `BOP`), `numero`, `fecha`, `emisor`, `titulo`, `tipo`, `url`, `pdf_url` y
  `fuente_url` (el endpoint del día consultado). El BOE filtra por su catálogo de departamentos
  (`Administración Local` o `Ayuntamiento de Alicante`) y por el título anclado a «del
  Ayuntamiento de Alicante/Alacant»; el DOGV sirve la edición en castellano (`lang=es`) y solo
  el organismo «Ayuntamiento de Alicante» del catálogo de la API; un día sin número del DOGV es
  una lista vacía que el aviso cuenta, no un error. Solo viaja la referencia de cada anuncio:
  el texto se lee en el boletín, y los anuncios se muestran al vuelo sin guardarse más allá de
  la caché en memoria del proceso (6 h por día del BOE, 6 h por número del DOGV y 24 h el
  catálogo del BOE); `offline` sirve solo la caché y falla si está vacía, y `refresh` la ignora.
  `meta.aviso` dice el rango consultado, el tope cuando se aplicó, la cita de la fuente y la
  regla de mostrar los anuncios al vuelo, y `atribucion` nombra al BOE o al DOGV con su licencia. Una respuesta con otra forma o
  un documento truncado es «la web del Ayuntamiento ha cambiado», y si falla un día del
  recorrido falla la respuesta entera, nunca una lista parcial. El BOP no se implementa: sus
  referencias solo están en el índice local que rellena `alicante regs sync`, que este servidor no
  ejecuta, igual que `regs_search` y `reg_show`; `bulletin` acepta `bop` pero responde ese motivo
  sin tocar la red.

- `sports_facilities` y `sports_calendar` conservan el nombre, los parámetros y las descripciones
  en español del contrato de origen (`sports_facilities`: `kind`, `open_now`, `grep`, `limit`,
  `refresh`, `offline`; `sports_calendar`: `season`, `for`, `refresh`, `offline`), con las claves
  de salida en español y `meta`/`atribucion` como el resto del paquete. `sports_facilities`
  devuelve `instalaciones` con `id`, `url` (la ficha de la que sale), `nombre`, `tipo`,
  `ruta_tipo`, `tipo_via`, `calle`, `numero`, `codigo_postal`, `direccion`, `url_guia`, `latitud`,
  `longitud`, `horario`, `url_horario`, `horas` (`instalacion`, `espacio`, `dias`, `franjas`,
  `estado`, `literal`, `entrada_en_vigor`), `reservable_en_linea`, `texto_reserva` y
  `abierto_ahora`. `open_now` se acepta y no calcula nada: `abierto_ahora` es `null` en todas las
  instalaciones y el aviso lo dice con el enlace a la noticia de horarios. La noticia de horarios
  de las piscinas se asigna a cada ficha por palabras distintivas del nombre, solo cuando el mejor
  es único y suma al menos dos y la ficha es de tipo piscina; un empate deja la instalación sin
  horas antes que darle las de otra. `kind` y `grep` filtran sobre las fichas leídas (la fuente
  no filtra en el origen), `grep` es texto plano sobre el nombre, la dirección y el horario, y
  `meta.total` cuenta las coincidencias antes de `limit`. Los campos que la ficha no publica
  salen `null` y el horario ausente como lista vacía; un campo ausente nunca se rellena con un
  valor inventado. `sports_calendar` devuelve `entradas` con `id`, `tipo`, `titulo`, `para`,
  `temporada`, `desde`, `hasta`, `texto` y `url`: mezcla las ventanas de la página de actividades
  y los plazos del listado de trámites, ordena primero las fechadas y al final las que la fuente
  no fecha; `season` (AAAA-AAAA) casa con la temporada que nombra la página o con los años de las
  fechas y `for` (personas, menores o entidades) con la audiencia que nombra el título, de modo
  que una entrada sin audiencia publicada pasa cualquier filtro y no se etiqueta «personas».
  `meta.aviso` dice las dos páginas de origen y, si hay filtros, que se aplicaron sobre las
  entradas leídas. Una respuesta con otra forma o truncada es «la web del Ayuntamiento ha
  cambiado» (`La web del Ayuntamiento ha cambiado: las páginas de deportes ya no responden como
antes.`), y los errores de estado, red y anti-bot se clasifican como en la normativa. La caché
  en memoria es por URL y dura 24 horas por página; `refresh` la ignora y `offline` sirve solo la
  caché y falla si está vacía. Las peticiones sucesivas de una llamada no esperan los 10 s de
  `Crawl-delay` que la CLI respeta entre página y página, igual que el recorrido de noticias.
  Los mensajes nombran los argumentos de la herramienta (`kind`, `grep`, `season`, `for`,
  `limit`), no las opciones de la CLI; el aviso de filtros de instalaciones no fija «27» fichas
  en el texto.

- `budget_show`, `taxes_calendar` y `holidays` conservan el nombre, los parámetros y las
  descripciones del contrato de origen (`year`, `grep`, `limit`, `refresh`, `offline`), con las
  claves de salida en español y `meta`/`atribucion` del paquete. `budget_show` devuelve
  `documentos` con `id`, `tipo` (`presupuesto`, `modificacion` o `liquidacion`), `anio`,
  `organismo`, `titulo`, `url`, `aprobado_en` y `publicado_en`. Los resúmenes por capítulos de
  ingresos y gastos viajan como documentos con su título, su enlace y su ejercicio, sin importes
  ni capítulos: `meta.aviso` dice que los importes por capítulos se leen en el PDF enlazado y
  que este servidor no los extrae. Es una diferencia deliberada con `alicante-cli` (Go), cuyo
  `budget show` extrae capítulos y total del PDF: aquí no se hace porque un extractor propio de
  PDF es riesgo de publicar un número mal parseado y el PDF público ya es la fuente oficial de
  esos importes; un enlace a un host ajeno responde con el error `fuera` sin pedirlo. Un
  ejercicio que el portal no publica es una lista vacía con su `meta`, no un error; sin `year`
  se sirve el más reciente y el aviso lo dice. `meta.publicado_en` lleva la fecha de «Última
  actualización» del ejercicio. La caché en memoria dura 6 horas por URL y `offline` sirve solo
  la caché, fallando si está vacía. Los fixtures de dinero en `testdata/` son recortes HTML de
  las páginas capturadas de Go, sin datos personales; no hay fixtures de PDF porque este
  servidor no descarga ni lee PDF.
- `taxes_calendar` devuelve `periodos` con `id`, `tributo`, `desde`, `hasta`, `fecha_cargo` y
  `nota_regla` (`null`); el calendario se publica recurrente («de cada año»), así que las
  fechas se construyen con el año pedido (o el de la consulta) y nunca se trasladan por
  festivos: la regla de traslado que publica la página viaja en `meta.aviso`, que también
  remite al cómputo de plazos de `deadline_compute`. `meta.publicado_en` lleva la fecha de
  «Última actualización». La caché dura 7 días; `refresh` la ignora y `offline` sirve solo la
  caché.
- `holidays` devuelve `dias` con `id`, `fecha`, `ambito` y `nombre`; `ambito` solo viaja cuando
  la página marca el día como «Fiesta Comunidad» (autonómico) o «Fiesta Local» (local), y queda
  `null` en el resto. La página publica los años que cubre y `meta.aviso` los enumera; pedir un
  año que no publica es un error que dice la cobertura, nunca una lista vacía ni un día hábil.
  Una entrada con otra forma, una fecha imposible o una página truncada responden que la web
  del Ayuntamiento ha cambiado. La caché dura 7 días; `refresh` la ignora y `offline` sirve
  solo la caché.

- `bus_stops`, `bus_arrivals` y `bus_route` conservan el nombre, los parámetros y las
  descripciones en español de `internal/mcp/tools_ciudad.go` (`bus_stops`: `grep`, `limit`,
  `refresh`, `offline`; `bus_arrivals`: `stop`, `at`, `limit`; `bus_route`: `route`, `limit`),
  con las claves de salida en español y `meta`/`atribucion` como el resto del paquete. El GTFS
  del conjunto 1392 del NAP se descarga en dos pasos: la descarga con la cabecera `ApiKey`
  leída de `ALICANTE_NAP_TOKEN` al llamar (credencial de servidor, nunca una cuenta ni sesión
  de la persona; sin la variable responde un error que la nombra sin hacer ninguna petición) y
  la URL prefirmada que devuelve el primer paso, sin esa cabecera y con el host de la respuesta
  como única lista blanca; un host ajeno o una URL ilegible se rechazan como cambio de fuente.
  La credencial no entra en la clave de caché, no se guarda y no aparece en respuestas ni
  errores. La caché en memoria dura 7 días por URL; `bus_stops` ignora la caché con `refresh`
  y sirve solo la caché con `offline` (falla si está vacía), igual que sus hermanas de
  normativa, y `bus_arrivals`/`bus_route` comparten esa caché sin exponer esas opciones, como
  las herramientas de origen. Los tiempos son los del horario publicado, no llegadas en vivo:
  el NAP no publica GTFS-Realtime y `meta.aviso` lo dice junto con la atribución «Powered by
  MITRAMS» y las condiciones no publicadas del operador. Una parada lleva `id`, `nombre`,
  `latitud`, `longitud`, `zona` y `rutas` (`id`, `nombre_corto`, `nombre_largo`, `color`,
  `color_texto`); una llegada lleva `id`, `parada_id`, `parada_nombre`, `viaje_id`, `linea`,
  `destino`, `hora_llegada` y `hora_salida`. Un campo que el horario no publica queda `null`
  (zona, color, color de texto) y nunca se rellena con un valor inventado; las horas de
  servicio de 24 o más se conservan tal como las publica el GTFS y el día de servicio y la
  hora del reloj se calculan en Madrid. Un ZIP truncado o que no es ZIP, un CSV sin columna o
  con otra forma, una hora ilegible, un calendario ausente o incoherente o una pasada que
  nombra un viaje o una parada inexistentes responden con el mensaje de cambio de forma del
  horario del bus urbano (el horario del bus urbano ya no responde como la captura documenta) y
  el sobre del NAP con el suyo (el conjunto 1392 del NAP ya no responde como la captura
  documenta); nunca una lista más corta que parezca completa. Los errores de
  estado, red y anti-bot se clasifican como en la normativa. Los fixtures
  `bus-gtfs.zip` y `bus-descarga.json` son recortes del ZIP capturado en Go, sin `agency.txt`
  (sin el teléfono ni el correo del operador) ni datos personales.

## Qué queda por portar

De la tanda de ciudad (`internal/mcp/tools_ciudad.go`) esta PR porta el bus urbano
(`bus_stops`, `bus_arrivals`, `bus_route`); el resto queda pendiente para la siguiente tanda
(S6): `beaches` (`internal/app/beaches.go`, `internal/source/playas/`, GeoJSON diario de
idrometeo.es sin credencial), `lost_found` (`internal/app/lostfound.go`,
`internal/source/perdidos/`, página de contenidos), `water_outages` (`internal/app/water.go`,
`internal/source/agua/`, handoff de la página de cortes de la concesionaria), `report_issue`
(`internal/app/reportissue.go`, `internal/source/incidencias/`), `housing_programs`,
`housing_census`, `housing_requirements` (los tres de `internal/app/housing*.go` y
`internal/source/pmva/`; requisitos y bases son PDF), `housing_calls`
(`internal/app/housing_calls.go`, cruce BDNS/DOGV/noticia/bases PDF) y `housing_promotions`
(`internal/app/housing_promotions.go`, `internal/source/promociones/`, lista curada en el
repositorio de origen). También quedan `places` y `place_show` (`internal/app/places.go`,
`internal/source/equip/`, leen el índice local que rellena `places sync`, un comando de
escritura que este servidor no ejecuta), `street` (`internal/app/street.go`,
`internal/source/guia/`, con equipamientos cercanos del mismo índice local), `towing`
(`internal/app/towing.go`, `internal/source/grua/`, con el horario del depósito del índice
local) y `zbe` (`internal/app/zbe.go`, `internal/source/zbe/`, que cita la ordenanza desde el
índice local de normativa que rellena `alicante regs sync`).

Sobre S5, `report_issue` es de solo lectura: sirve los canales publicados por la ficha de
trámite y el handoff del formulario, no envía nada, no rellena ni presenta nada y no pide
cuenta, sesión ni datos personales; queda fuera de esta PR solo por tamaño y puede entrar en la
siguiente. `doctor` también es de solo lectura en la herramienta MCP (no expone `--clean`, que
en la CLI borra sesiones locales), pero diagnostica la instalación local de la CLI (binario,
rutas, configuración, perfiles de cita, base local, caché y sesiones de tramitar), que no
existe en este servidor desplegado y no tiene equivalente aquí; por eso queda fuera y no se
sustituye por datos inventados. Ninguna herramienta de la tanda pide credenciales de la persona
ni escribe en la fuente; el bus usa la clave de servidor `ALICANTE_NAP_TOKEN`, que no es una
cuenta ni una sesión de la persona.

De la tanda de dinero quedan pendientes `council_next` y `council_show` (el orden del día se lee
de un PDF firmado), `contracts_list` (sindicación Atom de PLACSP con filtros por DIR3,
presupuesto y estado) y `deadline_compute` (el motor de cómputo de plazos de la LPAC sobre el
mismo calendario de días inhábiles que ya usa `holidays`). Las siete herramientas de
`internal/mcp/tools_dinero.go` son de solo lectura y ninguna pide cuenta ni sesión ni escribe en
la fuente, así que S5 no deja fuera ninguna; estas cuatro quedan fuera de esta PR solo por el
tamaño de la tanda (S6), y los ficheros de origen para portarlas son `internal/app/council.go`,
`contracts.go`, `deadline.go`, `internal/source/pleno/`, `internal/source/placsp/` e
`internal/deadline/`. De deportes quedan en la siguiente tanda `sports_entities` (necesita
también extraer el texto del PDF de las bases de reservas de temporada), `sports_account`,
`sports_courses` y `sports_swim` (los catálogos son PDF), `sports_prices` y `sports_refund` (las
normas son PDF) y `sports_track` (su protocolo es PDF). Ninguna de ellas pide credenciales ni
sesión de la persona ni escribe en la fuente: las nueve herramientas de deportes de origen son
de lectura y entregan la reserva, la matrícula, la compra o la presentación como paso de la
persona. Esta tanda porta el subconjunto que cabe en el tamaño de una PR, empezando por los
listados públicos de instalaciones y calendario.

## Mantenerlo al día

alicante-cli se sigue desde el submódulo `clis/alicante/upstream` (PR 374), donde vive la CLI con su
propio README y su servidor MCP; este paquete es el port a TypeScript de su parte de lectura.
Para traer un cambio de la CLI, compara su diff desde el commit `d94f25c` con el módulo equivalente
de `src/` y actualiza ese commit aquí.

## Despliegue

Va dentro de la web, como Renfe. Como allí, hay que revisar en Vercel que una regla del cortafuegos
deje pasar `/mcp/alicante` sin el desafío anti-bots, con límite de peticiones.
