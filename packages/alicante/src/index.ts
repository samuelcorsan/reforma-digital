// Servidor MCP del Ayuntamiento de Alicante: un port a TypeScript de la parte de lectura de
// alicante-cli (https://github.com/aam9063/alicante-cli, MIT, v0.2.0, commit d94f25c).
// Porta la cita previa, el catálogo de trámites, las fichas y el enlace de la carpeta
// ciudadana, y reutiliza sus capturas anonimizadas en testdata/.
import { READ_ONLY_EXTERNAL, run, server, type Fetch } from '@reforma-digital/mcp/comun';
import { z } from 'zod';
import { crearClienteActualidad, SOURCE_AGENDA, SOURCE_NOTICIAS } from './actualidad';
import { crearClienteBoletines, SOURCE_BOLETINES } from './boletines';
import { crearClienteCita, SOURCE } from './cita';
import { crearClienteTablon, SOURCE_TABLON } from './tablon';
import type {
  Atribucion,
  HuecoCita,
  Meta,
  RespuestaHuecos,
  RespuestaServicios,
  ServicioCita,
} from './cita-tipos';
import { crearClienteNormativa, SOURCE_NORMATIVA, SOURCE_PROYECTOS } from './normativa';
import type { Evento, Noticia, RespuestaEventos, RespuestaNoticias } from './actualidad-tipos';
import type { Aviso, CategoriaAviso, RespuestaAvisos } from './tablon-tipos';
import type { AnuncioBoletin, Boletin, BoletinPedido, RespuestaBoletines } from './boletines-tipos';
import { crearClienteTramites, SOURCE_CARPETA, SOURCE_TRAMITES } from './tramites';
import { crearClienteDeportes, SOURCE_DEPORTES } from './deportes';
import { crearClienteBus, SOURCE_BUS } from './ciudad-bus';
import type {
  LlegadaBus,
  ParadaBus,
  RespuestaParadasBus,
  RespuestaLlegadasBus,
  RespuestaRutaBus,
  RutaBus,
} from './ciudad-bus-tipos';
import {
  crearClienteDinero,
  SOURCE_INHABILES,
  SOURCE_PRESUPUESTO,
  SOURCE_TRIBUTOS,
} from './dinero';
import type {
  AmbitoInhabil,
  DiaInhabil,
  DocumentoPresupuesto,
  PeriodoTributo,
  RespuestaInhabiles,
  RespuestaPresupuesto,
  RespuestaTributos,
} from './dinero-tipos';
import type {
  EntradaCalendario,
  HorasInstalacion,
  Instalacion,
  RespuestaCalendario,
  RespuestaInstalaciones,
} from './deportes-tipos';
import type {
  FaseProyecto,
  Norma,
  Proyecto,
  RespuestaNormas,
  RespuestaProyectos,
  RespuestaUrbanismo,
  TipoNorma,
} from './normativa-tipos';
import type {
  AuthTramite,
  DocumentoRef,
  EnlaceCarpeta,
  Handoff,
  MetodoHandoff,
  RespuestaEnlaceCarpeta,
  RespuestaTramite,
  RespuestaTramites,
  Tramite,
} from './tramites-tipos';

export type {
  AnuncioBoletin,
  Atribucion,
  Aviso,
  Boletin,
  BoletinPedido,
  CategoriaAviso,
  Evento,
  FaseProyecto,
  Norma,
  Noticia,
  RespuestaAvisos,
  RespuestaBoletines,
  RespuestaEventos,
  RespuestaNoticias,
  Proyecto,
  RespuestaNormas,
  RespuestaProyectos,
  RespuestaUrbanismo,
  TipoNorma,
  AuthTramite,
  DocumentoRef,
  EnlaceCarpeta,
  Handoff,
  HuecoCita,
  Meta,
  MetodoHandoff,
  RespuestaEnlaceCarpeta,
  RespuestaHuecos,
  RespuestaServicios,
  RespuestaTramite,
  RespuestaTramites,
  ServicioCita,
  Tramite,
  EntradaCalendario,
  HorasInstalacion,
  Instalacion,
  RespuestaCalendario,
  RespuestaInstalaciones,
  AmbitoInhabil,
  DiaInhabil,
  DocumentoPresupuesto,
  PeriodoTributo,
  RespuestaInhabiles,
  RespuestaPresupuesto,
  RespuestaTributos,
  LlegadaBus,
  ParadaBus,
  RespuestaParadasBus,
  RespuestaLlegadasBus,
  RespuestaRutaBus,
  RutaBus,
};

const INSTRUCCIONES = `Ayuntamiento de Alicante: cita previa, catálogo de trámites, fichas de trámites y enlace a la carpeta ciudadana.
- servicios_cita lista las gestiones con su área, cola, oficina y horizonte de reserva. El servicio se escribe ÁREA-COLA, por ejemplo R-A.
- huecos_cita da las horas libres de un día de una gestión; un día sin huecos es una lista vacía, no un error. Valida que la gestión exista y rechaza fechas pasadas; si la fecha supera el horizonte de la gestión, lo avisa en meta.aviso.
- proximo_hueco recorre día a día el horizonte de la gestión y devuelve el primer hueco que encaja: manana son las horas anteriores a las 14:00 y tarde las de las 14:00 en adelante; antes_de incluye ese día. Mira como máximo 31 días por llamada; si no encuentra hueco, el aviso dice hasta qué fecha ha mirado y con qué «desde» seguir. Si la gestión es solo por teléfono, el aviso lo indica.
- buscar_tramites busca en el catálogo de trámites por texto y área; cada fila trae su ficha o su trámite online con el handoff de identificación.
- ver_tramite da la ficha de un trámite: descripción, documentos, lugares y el enlace del trámite online con su handoff. El identificador sale de buscar_tramites.
- enlace_carpeta da el enlace de entrada a la carpeta ciudadana para una sección (tributos, empadronamiento, multas, expedientes): devuelve el handoff; la identificación la hace la persona.
- regs_list lista las ordenanzas, reglamentos y ordenanzas fiscales del portal con su tipo en dos niveles; los filtros area, kind, year y grep se aplican sobre el listado.
- regs_drafts lista los proyectos de reglamentos en tramitación con su fase, plazo y enlace.
- urban_regs_search lista la normativa urbanística municipal (ordenanzas, instrucciones y criterios interpretativos).
- news lista las noticias del Ayuntamiento con su entradilla y su fecha de publicación; los filtros since, until, grep y limit se aplican sobre el listado.
- events lista la agenda municipal: un evento de varios días entra en la ventana si se solapa con ella; los filtros since, until, grep y limit se aplican sobre la agenda.
- notices_list lista el tablón de anuncios y edictos del Ayuntamiento con su categoría (municipal u otros organismos), fecha de publicación, expediente y enlace; los filtros municipal, others, since, until, grep y limit se aplican sobre el tablón. Los edictos llevan datos de terceros: se muestran al vuelo y no se guardan.
- bulletin_list lista los anuncios del Ayuntamiento en los boletines oficiales: el sumario diario del BOE (boe) por defecto o el número diario del DOGV (dogv), con los filtros since, grep y limit; solo es la referencia de cada anuncio en el boletín, donde se lee el texto completo. El BOP (bop) depende del índice local que rellena «alicante regs sync» y este servidor no lo construye.
- Este servidor no reserva ni anula citas ni envía documentos a la fuente. Tampoco abre el tramitador ni la identificación de la carpeta ciudadana: para reservar, anular o identificarse, usa el enlace oficial.
- sports_facilities lista las instalaciones deportivas municipales desde la Guía de Instalaciones y sus fichas: dirección, horario publicado, la noticia de horarios de las piscinas con sus fechas de entrada en vigor y los datos de reserva. open_now se acepta y abierto_ahora es null en todas: la fuente no publica el estado de apertura en vivo y no se calcula.
- sports_calendar da la línea de tiempo de la temporada deportiva: las ventanas de la página de actividades y los plazos de cada trámite del listado, ordenados por fecha; season (AAAA-AAAA) y for (personas, menores o entidades) filtran las entradas leídas.
- Las herramientas de deportes son de solo lectura: no reservan, matriculan ni compran; la reserva y la matrícula son pasos de la persona en la web oficial.
- budget_show sirve la documentación del presupuesto municipal y sus modificaciones del portal de transparencia, cada documento con su PDF oficial enlazado; los importes por capítulos se leen en el PDF enlazado y este servidor no los extrae. Sin year sirve el ejercicio más reciente que publica el portal, y un ejercicio no publicado es una lista vacía, no un error.
- taxes_calendar da los periodos voluntarios de cobro de cada tributo municipal con sus fechas y la fecha de cargo domiciliado; el calendario es recurrente y se sirve con el año pedido sin trasladar fechas por festivos.
- holidays lista los días inhábiles de la Sede Electrónica de Alicante por año o texto; un año que el calendario no publica es un error que dice los años publicados, nunca una fecha hábil.
- bus_stops lista las paradas del bus urbano de Alicante con las líneas que pasan por cada una, desde el GTFS del conjunto 1392 del NAP. Los tiempos son el horario publicado, no llegadas en vivo: no hay GTFS-Realtime.
- bus_arrivals da las próximas salidas programadas de una parada para el día de servicio, desde la hora de referencia at (HH:MM) o la del reloj, según el horario publicado. La parada sale de bus_stops o de un texto que case con un solo nombre.
- bus_route da una línea del bus urbano con las paradas que sirve, en el orden del horario; route es el nombre corto de la línea o su route_id.
- Las herramientas de ciudad son de solo lectura: no consultan cuentas ni sesiones ni envían nada. Las demás de la tanda (playas, lugares, callejero, grúa, objetos perdidos, incidencias, ZBE, cortes de agua y vivienda) quedan pendientes para la siguiente tanda.
- Cada respuesta dice cuándo se consultó la fuente y si vino de la caché en memoria.
${SOURCE}
${SOURCE_TRAMITES}
${SOURCE_CARPETA}
${SOURCE_NORMATIVA}
${SOURCE_PROYECTOS}
${SOURCE_NOTICIAS}
${SOURCE_AGENDA}
${SOURCE_TABLON}
${SOURCE_BOLETINES}
${SOURCE_DEPORTES}
${SOURCE_PRESUPUESTO}
${SOURCE_TRIBUTOS}
${SOURCE_INHABILES}
${SOURCE_BUS}`;

export function createAlicanteMcp(fetchImpl: Fetch = fetch) {
  const cliente = crearClienteCita(fetchImpl);
  const tramites = crearClienteTramites(fetchImpl);
  const normativa = crearClienteNormativa(fetchImpl);
  const actualidad = crearClienteActualidad(fetchImpl);
  const tablon = crearClienteTablon(fetchImpl);
  const boletines = crearClienteBoletines(fetchImpl);
  const deportes = crearClienteDeportes(fetchImpl);
  const dinero = crearClienteDinero(fetchImpl);
  const bus = crearClienteBus(fetchImpl);

  return server(
    { name: 'reforma-digital-alicante', title: 'Ayuntamiento de Alicante' },
    INSTRUCCIONES,
    (s) => {
      s.registerTool(
        'servicios_cita',
        {
          title: 'Listar gestiones con cita previa',
          description:
            'Gestiones del Ayuntamiento con cita previa online: listado con su servicio, oficina, teléfono y horizonte de reserva.',
          inputSchema: z.strictObject({
            area: z
              .string()
              .optional()
              .describe(
                'Solo las gestiones de esta área (la letra de la cita previa, por ejemplo R).',
              ),
            limite: z
              .number()
              .int()
              .default(0)
              .describe('Máximo de gestiones a devolver; 0 sin límite (0).'),
            refrescar: z
              .boolean()
              .default(false)
              .describe('Ignora la caché del proceso y vuelve a consultar la fuente.'),
          }),
          annotations: READ_ONLY_EXTERNAL,
        },
        ({ area, limite, refrescar }) =>
          run(SOURCE, () => cliente.servicios({ area, limite, refrescar })),
      );

      s.registerTool(
        'huecos_cita',
        {
          title: 'Horas libres de un día',
          description:
            'Horas libres de un día para una gestión con cita previa. El servicio se escribe ÁREA-COLA (por ejemplo R-A).',
          inputSchema: z.strictObject({
            servicio: z.string().describe('La gestión, en la forma ÁREA-COLA (por ejemplo R-A).'),
            fecha: z.string().describe('El día de las horas libres, AAAA-MM-DD.'),
            limite: z
              .number()
              .int()
              .default(0)
              .describe('Máximo de horas a devolver; 0 sin límite (0).'),
            refrescar: z
              .boolean()
              .default(false)
              .describe('Ignora la caché del proceso y vuelve a consultar la fuente.'),
          }),
          annotations: READ_ONLY_EXTERNAL,
        },
        ({ servicio, fecha, limite, refrescar }) =>
          run(SOURCE, () => cliente.huecos({ servicio, fecha, limite, refrescar })),
      );

      s.registerTool(
        'proximo_hueco',
        {
          title: 'Primer hueco libre',
          description:
            'Primer hueco libre que encaja para una gestión con cita previa: el servicio se escribe ÁREA-COLA, y mañana son las horas anteriores a las 14:00.',
          inputSchema: z.strictObject({
            servicio: z.string().describe('La gestión, en la forma ÁREA-COLA (por ejemplo R-A).'),
            antes_de: z.string().optional().describe('No buscar más allá de este día, AAAA-MM-DD.'),
            desde: z
              .string()
              .optional()
              .describe('Día en que empezar la búsqueda, AAAA-MM-DD (por defecto, mañana).'),
            manana: z
              .boolean()
              .default(false)
              .describe('Solo horas de mañana (antes de las 14:00).'),
            tarde: z.boolean().default(false).describe('Solo horas de tarde (desde las 14:00).'),
          }),
          annotations: READ_ONLY_EXTERNAL,
        },
        ({ servicio, antes_de, desde, manana, tarde }) =>
          run(SOURCE, () =>
            cliente.proximoHueco({
              servicio,
              antesDe: antes_de,
              desde,
              manana,
              tarde,
            }),
          ),
      );

      s.registerTool(
        'buscar_tramites',
        {
          title: 'Buscar trámites del Ayuntamiento',
          description:
            'Catálogo de trámites del Ayuntamiento: busca por texto y área; cada fila trae su ficha o su trámite online con el handoff de identificación.',
          inputSchema: z.strictObject({
            texto: z
              .string()
              .optional()
              .describe('Texto de búsqueda sobre el título, sin expresiones regulares.'),
            area: z.string().optional().describe('Filtra por el epígrafe del catálogo.'),
            grep: z
              .string()
              .optional()
              .describe('Filtra por texto sobre el título, sin expresiones regulares.'),
            limite: z
              .number()
              .int()
              .default(0)
              .describe('Máximo de trámites a devolver; 0 sin límite (0).'),
            refrescar: z
              .boolean()
              .default(false)
              .describe('Ignora la caché del proceso y vuelve a consultar la fuente.'),
          }),
          annotations: READ_ONLY_EXTERNAL,
        },
        ({ texto, area, grep, limite, refrescar }) =>
          run(SOURCE_TRAMITES, () => tramites.buscar({ texto, area, grep, limite, refrescar })),
      );

      s.registerTool(
        'ver_tramite',
        {
          title: 'Ver la ficha de un trámite',
          description:
            'La ficha completa de un trámite: descripción, documentos, lugares y el enlace del trámite online con su handoff (la identificación la hace la persona). El identificador sale de buscar_tramites.',
          inputSchema: z.strictObject({
            id: z.string().describe('El identificador de la ficha (sale de buscar_tramites).'),
            refrescar: z
              .boolean()
              .default(false)
              .describe('Ignora la caché del proceso y vuelve a consultar la fuente.'),
          }),
          annotations: READ_ONLY_EXTERNAL,
        },
        ({ id, refrescar }) => run(SOURCE_TRAMITES, () => tramites.ver({ id, refrescar })),
      );

      s.registerTool(
        'regs_list',
        {
          title: 'Listar la normativa municipal',
          description:
            'Ordenanzas, reglamentos y ordenanzas fiscales del Ayuntamiento: el listado del portal con su tipo en dos niveles. Las referencias del boletín llegan con `regs sync`, no con el listado.',
          inputSchema: z.strictObject({
            area: z
              .string()
              .optional()
              .describe('solo las normas de esta área del portal (el slug, por ejemplo hacienda)'),
            kind: z
              .string()
              .optional()
              .describe(
                'filtra por tipo: ordenanza_fiscal, ordenanza, reglamento, estatutos, instruccion, criterio_urbanistico, decreto, otra',
              ),
            year: z.number().int().default(0).describe('solo normas de este año'),
            grep: z
              .string()
              .optional()
              .describe('filtra por texto en el título, sin expresiones regulares'),
            limit: z.number().int().default(0).describe('máximo de normas a devolver'),
            refresh: z
              .boolean()
              .default(false)
              .describe('ignora la caché del proceso y vuelve a consultar la fuente'),
            offline: z.boolean().default(false).describe('usa solo la caché del proceso, sin red'),
          }),
          annotations: READ_ONLY_EXTERNAL,
        },
        ({ area, kind, year, grep, limit, refresh, offline }) =>
          run(SOURCE_NORMATIVA, () =>
            normativa.regsList({ area, kind, year, grep, limit, refresh, offline }),
          ),
      );

      s.registerTool(
        'regs_drafts',
        {
          title: 'Proyectos de reglamentos en tramitación',
          description:
            'Proyectos de reglamentos del Ayuntamiento y su fase de tramitación (consulta previa, exposición pública, aprobación inicial o definitiva), con el plazo y el enlace de cada fase.',
          inputSchema: z.strictObject({
            refresh: z
              .boolean()
              .default(false)
              .describe('ignora la caché del proceso y vuelve a consultar la fuente'),
            offline: z.boolean().default(false).describe('usa solo la caché del proceso, sin red'),
          }),
          annotations: READ_ONLY_EXTERNAL,
        },
        ({ refresh, offline }) =>
          run(SOURCE_PROYECTOS, () => normativa.regsDrafts({ refresh, offline })),
      );

      s.registerTool(
        'urban_regs_search',
        {
          title: 'Buscar normativa urbanística municipal',
          description:
            'Normativa urbanística del Ayuntamiento: ordenanzas urbanísticas, instrucciones y criterios interpretativos de la página de contenidos del portal. La referencia del BOP no sale del listado: la versión oficial es la publicada.',
          inputSchema: z.strictObject({
            kind: z
              .string()
              .optional()
              .describe('filtra por tipo: ordenanza, instruccion, criterio_urbanistico'),
            grep: z
              .string()
              .optional()
              .describe('filtra por texto en el título, sin expresiones regulares'),
            limit: z.number().int().default(0).describe('máximo de normas a devolver'),
            refresh: z
              .boolean()
              .default(false)
              .describe('ignora la caché del proceso y vuelve a consultar la fuente'),
          }),
          annotations: READ_ONLY_EXTERNAL,
        },
        ({ kind, grep, limit, refresh }) =>
          run(SOURCE_NORMATIVA, () => normativa.urbanRegsSearch({ kind, grep, limit, refresh })),
      );

      s.registerTool(
        'enlace_carpeta',
        {
          title: 'Enlace a la carpeta ciudadana',
          description:
            'Enlace de entrada a la carpeta ciudadana de la Sede Electrónica para una sección (tributos, empadronamiento, multas, expedientes): devuelve el handoff. La identificación la hace la persona; este servidor nunca sigue el enlace.',
          inputSchema: z.strictObject({
            seccion: z
              .string()
              .describe(
                'Una palabra que identifique la sección (por ejemplo padron, tributos, multas o expedientes).',
              ),
            refrescar: z
              .boolean()
              .default(false)
              .describe('Ignora la caché del proceso y vuelve a consultar la fuente.'),
          }),
          annotations: READ_ONLY_EXTERNAL,
        },
        ({ seccion, refrescar }) =>
          run(SOURCE_CARPETA, () => tramites.enlaceCarpeta({ seccion, refrescar })),
      );

      s.registerTool(
        'news',
        {
          title: 'Noticias del Ayuntamiento',
          description:
            'Noticias del Ayuntamiento con su entradilla y su fecha de publicación, con filtros de fecha, texto y límite.',
          inputSchema: z.strictObject({
            since: z
              .string()
              .optional()
              .describe('solo noticias publicadas desde esta fecha, AAAA-MM-DD'),
            until: z
              .string()
              .optional()
              .describe('solo noticias publicadas hasta esta fecha, AAAA-MM-DD'),
            grep: z
              .string()
              .optional()
              .describe('filtra por texto en el título y la entradilla, sin expresiones regulares'),
            limit: z.number().int().default(0).describe('máximo de noticias a devolver'),
            refresh: z
              .boolean()
              .default(false)
              .describe('ignora la caché del proceso y vuelve a consultar la fuente'),
            offline: z.boolean().default(false).describe('usa solo la caché del proceso, sin red'),
          }),
          annotations: READ_ONLY_EXTERNAL,
        },
        ({ since, until, grep, limit, refresh, offline }) =>
          run(SOURCE_NOTICIAS, () =>
            actualidad.news({ since, until, grep, limit, refresh, offline }),
          ),
      );

      s.registerTool(
        'events',
        {
          title: 'Agenda municipal',
          description:
            'Agenda municipal: qué pasa y cuándo, con filtros de ventana (un evento de varios días entra si se solapa), texto y límite.',
          inputSchema: z.strictObject({
            since: z
              .string()
              .optional()
              .describe('desde esta fecha, AAAA-MM-DD (un evento entra si su ventana se solapa)'),
            until: z.string().optional().describe('hasta esta fecha, AAAA-MM-DD'),
            grep: z
              .string()
              .optional()
              .describe(
                'filtra por texto en el título y la descripción, sin expresiones regulares',
              ),
            limit: z.number().int().default(0).describe('máximo de eventos a devolver'),
            refresh: z
              .boolean()
              .default(false)
              .describe('ignora la caché del proceso y vuelve a consultar la fuente'),
            offline: z.boolean().default(false).describe('usa solo la caché del proceso, sin red'),
          }),
          annotations: READ_ONLY_EXTERNAL,
        },
        ({ since, until, grep, limit, refresh, offline }) =>
          run(SOURCE_AGENDA, () =>
            actualidad.events({ since, until, grep, limit, refresh, offline }),
          ),
      );

      s.registerTool(
        'notices_list',
        {
          title: 'Tablón de anuncios y edictos',
          description:
            'Tablón de anuncios y edictos del Ayuntamiento: los edictos municipales y de otros organismos, con filtros de fecha, texto y límite. Los edictos llevan datos de terceros: se muestran al vuelo y no se guardan.',
          inputSchema: z.strictObject({
            municipal: z.boolean().default(false).describe('solo edictos municipales'),
            others: z.boolean().default(false).describe('solo edictos de otros organismos'),
            since: z
              .string()
              .optional()
              .describe('solo edictos publicados desde esta fecha, AAAA-MM-DD'),
            until: z
              .string()
              .optional()
              .describe('solo edictos publicados hasta esta fecha, AAAA-MM-DD'),
            grep: z
              .string()
              .optional()
              .describe('filtra por texto en el título, sin expresiones regulares'),
            limit: z.number().int().default(0).describe('máximo de edictos a devolver'),
            refresh: z
              .boolean()
              .default(false)
              .describe('ignora la caché del proceso y vuelve a consultar la fuente'),
            offline: z.boolean().default(false).describe('usa solo la caché del proceso, sin red'),
          }),
          annotations: READ_ONLY_EXTERNAL,
        },
        ({ municipal, others, since, until, grep, limit, refresh, offline }) =>
          run(SOURCE_TABLON, () =>
            tablon.noticesList({ municipal, others, since, until, grep, limit, refresh, offline }),
          ),
      );

      s.registerTool(
        'bulletin_list',
        {
          title: 'Anuncios del Ayuntamiento en los boletines oficiales',
          description:
            'Anuncios del Ayuntamiento de Alicante en los boletines oficiales: el sumario diario del BOE o el número diario del DOGV, filtrados por fecha y texto. El texto de cada anuncio se lee en el boletín, no aquí.',
          inputSchema: z.strictObject({
            bulletin: z
              .enum(['boe', 'dogv', 'bop'])
              .default('boe')
              .describe(
                'el boletín a consultar: el BOP sirve las referencias que el Ayuntamiento publica en su normativa',
              ),
            since: z
              .string()
              .optional()
              .describe('primer día del recorrido, AAAA-MM-DD; el recorrido acaba hoy'),
            grep: z
              .string()
              .optional()
              .describe('filtra por texto en el título, sin expresiones regulares'),
            limit: z.number().int().default(0).describe('máximo de anuncios a devolver'),
            refresh: z
              .boolean()
              .default(false)
              .describe('ignora la caché del proceso y vuelve a consultar la fuente'),
            offline: z.boolean().default(false).describe('usa solo la caché del proceso, sin red'),
          }),
          annotations: READ_ONLY_EXTERNAL,
        },
        ({ bulletin, since, grep, limit, refresh, offline }) =>
          run(SOURCE_BOLETINES, () =>
            boletines.bulletinList({ bulletin, since, grep, limit, refresh, offline }),
          ),
      );

      s.registerTool(
        'sports_facilities',
        {
          title: 'Instalaciones deportivas municipales',
          description:
            'Las instalaciones deportivas municipales de la Concejalía de Alicante, desde la Guía de Instalaciones Deportivas: dirección, el horario tal como está publicado y, para las piscinas, las líneas de la noticia de horarios con sus fechas de entrada en vigor y sus estados («CERRADA al baño libre»). La fuente no publica el estado de apertura en vivo: open_now es null en todas y no se calcula. La reserva es el paso de la persona: las fichas que lo dicen envían la reserva a las oficinas de la Concejalía, no hay reserva en línea de instalaciones.',
          inputSchema: z.strictObject({
            kind: z
              .string()
              .optional()
              .describe(
                'filtra por el tipo publicado de la ficha (piscinas, polideportivos, pabellones...): sin acentos ni mayúsculas',
              ),
            open_now: z
              .boolean()
              .default(false)
              .describe(
                'aceptado y sin efecto de cálculo: la fuente no publica el estado en vivo, open_now sale null en todas y la respuesta lo dice',
              ),
            grep: z
              .string()
              .optional()
              .describe('filtra por texto plano, sin expresiones regulares'),
            limit: z.number().int().default(0).describe('máximo de instalaciones a devolver'),
            refresh: z
              .boolean()
              .default(false)
              .describe('ignora la caché del proceso y vuelve a consultar la fuente'),
            offline: z.boolean().default(false).describe('usa solo la caché del proceso, sin red'),
          }),
          annotations: READ_ONLY_EXTERNAL,
        },
        ({ kind, open_now, grep, limit, refresh, offline }) =>
          run(SOURCE_DEPORTES, () =>
            deportes.instalaciones({ kind, open_now, grep, limit, refresh, offline }),
          ),
      );

      s.registerTool(
        'sports_calendar',
        {
          title: 'Calendario de la temporada deportiva',
          description:
            'El calendario de la temporada deportiva municipal de Alicante: la línea de tiempo con las fechas que la Concejalía de Deportes publica en texto — ventanas de la página de actividades (preinscripción online, sorteo, pago, vacantes por público) y plazos de cada trámite del listado (Deporte Escolar, reservas de temporada de entidades, campus, subvenciones) — cada una con su fuente, su texto literal y su enlace. El año que una ventana no escribe se toma de la temporada que la página nombra. Este programa no preinscribe, matricula ni reserva nada.',
          inputSchema: z.strictObject({
            season: z
              .string()
              .optional()
              .describe(
                'la temporada que se pide, como 2026-2027: casa con la que nombra la página y con los años de las fechas',
              ),
            for: z
              .string()
              .optional()
              .describe(
                'para quién: personas, menores o entidades; la audiencia se toma de lo que dice el título o la etiqueta de la fuente',
              ),
            refresh: z
              .boolean()
              .default(false)
              .describe('ignora la caché del proceso y vuelve a consultar la fuente'),
            offline: z.boolean().default(false).describe('usa solo la caché del proceso, sin red'),
          }),
          annotations: READ_ONLY_EXTERNAL,
        },
        ({ season, for: para, refresh, offline }) =>
          run(SOURCE_DEPORTES, () => deportes.calendario({ season, for: para, refresh, offline })),
      );

      s.registerTool(
        'budget_show',
        {
          title: 'Presupuesto municipal y modificaciones',
          description:
            'Presupuesto municipal y sus modificaciones, del portal de transparencia, con el PDF oficial enlazado de cada documento; los importes se leen en el PDF, no se extraen aquí.',
          inputSchema: z.strictObject({
            year: z
              .number()
              .int()
              .default(0)
              .describe('el ejercicio a servir; sin año, el más nuevo que publica el portal'),
            grep: z
              .string()
              .optional()
              .describe('filtra por texto en el título, sin expresiones regulares'),
            limit: z.number().int().default(0).describe('máximo de documentos a devolver'),
            refresh: z
              .boolean()
              .default(false)
              .describe('ignora la caché del proceso y vuelve a consultar la fuente'),
            offline: z.boolean().default(false).describe('usa solo la caché del proceso, sin red'),
          }),
          annotations: READ_ONLY_EXTERNAL,
        },
        ({ year, grep, limit, refresh, offline }) =>
          run(SOURCE_PRESUPUESTO, () =>
            dinero.presupuesto({ year, grep, limit, refresh, offline }),
          ),
      );

      s.registerTool(
        'taxes_calendar',
        {
          title: 'Calendario del contribuyente',
          description:
            'Calendario del contribuyente: los periodos voluntarios de cobro de cada tributo municipal, con su fecha de inicio y de fin.',
          inputSchema: z.strictObject({
            year: z
              .number()
              .int()
              .default(0)
              .describe('el año del calendario; sin año, el año de la consulta'),
            grep: z
              .string()
              .optional()
              .describe('filtra por texto en el nombre del tributo, sin expresiones regulares'),
            limit: z.number().int().default(0).describe('máximo de periodos a devolver'),
            refresh: z
              .boolean()
              .default(false)
              .describe('ignora la caché del proceso y vuelve a consultar la fuente'),
            offline: z.boolean().default(false).describe('usa solo la caché del proceso, sin red'),
          }),
          annotations: READ_ONLY_EXTERNAL,
        },
        ({ year, grep, limit, refresh, offline }) =>
          run(SOURCE_TRIBUTOS, () => dinero.tributos({ year, grep, limit, refresh, offline })),
      );

      s.registerTool(
        'holidays',
        {
          title: 'Días inhábiles de la Sede Electrónica',
          description:
            'Días inhábiles de la Sede Electrónica de Alicante: los días que el calendario declara no hábiles, por año o por texto.',
          inputSchema: z.strictObject({
            year: z.number().int().default(0).describe('solo los días de ese año'),
            grep: z
              .string()
              .optional()
              .describe('filtra por texto en el nombre del día, sin expresiones regulares'),
            limit: z.number().int().default(0).describe('máximo de días a devolver'),
            refresh: z
              .boolean()
              .default(false)
              .describe('ignora la caché del proceso y vuelve a consultar la fuente'),
            offline: z.boolean().default(false).describe('usa solo la caché del proceso, sin red'),
          }),
          annotations: READ_ONLY_EXTERNAL,
        },
        ({ year, grep, limit, refresh, offline }) =>
          run(SOURCE_INHABILES, () => dinero.inhabiles({ year, grep, limit, refresh, offline })),
      );

      s.registerTool(
        'bus_stops',
        {
          title: 'Paradas del bus urbano de Alicante',
          description:
            'Paradas del bus urbano de Alicante con las líneas que pasan por cada una, desde el GTFS del conjunto 1392 del NAP (Vectalia / UTE MIA). El NAP no publica GTFS-Realtime: los tiempos de la fuente son los del horario publicado, no llegadas en vivo, y meta.aviso lo dice.',
          inputSchema: z.strictObject({
            grep: z
              .string()
              .optional()
              .describe('filtra por texto en el nombre de la parada, sin expresiones regulares'),
            limit: z.number().int().default(0).describe('máximo de paradas a devolver'),
            refresh: z
              .boolean()
              .default(false)
              .describe('ignora la caché del proceso y vuelve a consultar la fuente'),
            offline: z.boolean().default(false).describe('usa solo la caché del proceso, sin red'),
          }),
          annotations: READ_ONLY_EXTERNAL,
        },
        ({ grep, limit, refresh, offline }) =>
          run(SOURCE_BUS, () => bus.paradas({ grep, limit, refresh, offline })),
      );

      s.registerTool(
        'bus_arrivals',
        {
          title: 'Próximas salidas de una parada del bus',
          description:
            'Próximos horarios de una parada del bus urbano para el día de servicio, desde la hora de referencia, según el horario publicado (conjunto 1392 del NAP). No hay GTFS-Realtime: no se calculan retrasos ni posiciones, y meta.aviso lo dice. El identificador de la parada sale de bus_stops.',
          inputSchema: z.strictObject({
            stop: z
              .string()
              .describe(
                'la parada: el identificador que lista bus_stops, o un texto que case con un solo nombre',
              ),
            at: z
              .string()
              .optional()
              .describe('hora de referencia HH:MM (por defecto, la del reloj del servidor)'),
            limit: z.number().int().default(0).describe('máximo de salidas a devolver'),
          }),
          annotations: READ_ONLY_EXTERNAL,
        },
        ({ stop, at, limit }) => run(SOURCE_BUS, () => bus.llegadas({ stop, at, limit })),
      );

      s.registerTool(
        'bus_route',
        {
          title: 'Paradas de una línea del bus urbano',
          description:
            'Una línea del bus urbano con las paradas que sirve, en el orden del horario (conjunto 1392 del NAP). El código es el nombre corto de la línea o el route_id del horario; un nombre corto que case con varias rutas devuelve un error de uso con las candidatas.',
          inputSchema: z.strictObject({
            route: z
              .string()
              .describe('el nombre corto de la línea (por ejemplo C6) o el route_id del horario'),
            limit: z.number().int().default(0).describe('máximo de paradas a devolver'),
          }),
          annotations: READ_ONLY_EXTERNAL,
        },
        ({ route, limit }) => run(SOURCE_BUS, () => bus.ruta({ route, limit })),
      );
    },
  );
}
