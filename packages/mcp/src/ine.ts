// Servidor MCP del INE: operaciones, tablas y series de la API Tempus3
// (https://servicios.ine.es/wstempus), sin clave. Los códigos de serie cambian con cada cambio de
// base, así que no se fijan: el asistente llega a los datos como en la web, por operación y tabla.
import { z } from 'zod';
import {
  get,
  matches,
  READ_ONLY_EXTERNAL,
  run,
  server,
  SourceError,
  words,
  type Fetch,
} from './comun';

// `tip=A` hace que el INE dé la periodicidad y el periodo por su nombre (Trimestral, T3) en vez de
// por un id.
const API = 'https://servicios.ine.es/wstempus/js/ES';
const SOURCE = 'Fuente: Instituto Nacional de Estadística (ine.es).';

const INSTRUCTIONS = `Estadísticas oficiales del Instituto Nacional de Estadística (INE): precios, empleo, población, economía…
Se llega a un dato en tres pasos: buscar_operacion (la estadística, como IPC, EPA o ECP), buscar_tabla (sus tablas) y datos_tabla (las series de una tabla con sus últimos valores, filtradas por texto). Si ya conoces el código de una serie, usa datos_serie.
Operaciones habituales: IPC (precios de consumo), EPA (población activa y paro), ECP (población residente), CNTR2010 (PIB trimestral), ETDP (compraventa de viviendas), IPV (precios de vivienda).
Cada dato lleva su periodo en la notación del INE: 2026M10 es octubre de 2026, 2026T3 el tercer trimestre y 2025 el año entero; si el dato es de un día, la fecha («1 de octubre de 2026»). Di siempre a qué periodo corresponde cada dato.
${SOURCE}`;

type Operacion = { Id: number; Codigo: string; Nombre: string; Url?: string };
let operaciones: Promise<Operacion[]> | undefined;

async function buscarOperacion(fetchImpl: Fetch, q: string) {
  operaciones ??= get(fetchImpl, `${API}/OPERACIONES_DISPONIBLES`)
    .then((r) => r.json() as Promise<Operacion[]>)
    .catch((error: unknown) => {
      operaciones = undefined;
      throw error;
    });
  const w = words(q);
  return (await operaciones)
    .filter((o) => matches(`${o.Codigo} ${o.Nombre}`, w))
    .slice(0, 20)
    .map((o) => ({
      codigo: o.Codigo,
      nombre: o.Nombre,
      url: o.Url && new URL(o.Url, 'https://www.ine.es').href,
    }));
}

type Tabla = { Id: number; Nombre: string; T3_Periodicidad: string };
// Las tablas de una operación cambian poco y las de la EPA (más de 1.000) tardan 10-15 s en llegar:
// se piden una vez por proceso, como las operaciones. Con un tope, porque el código lo elige el
// cliente.
const tablasPorOperacion = new Map<string, Promise<Tabla[]>>();

export async function buscarTabla(fetchImpl: Fetch, operacion: string, q?: string) {
  // El INE solo reconoce los códigos en mayúsculas: «ipv» responde 500.
  const codigo = operacion.toUpperCase();
  let pedidas = tablasPorOperacion.get(codigo);
  if (!pedidas) {
    if (tablasPorOperacion.size >= 50) tablasPorOperacion.clear();
    pedidas = get(fetchImpl, `${API}/TABLAS_OPERACION/${encodeURIComponent(codigo)}?tip=A`)
      .then((r) => r.json() as Promise<Tabla[]>)
      .catch((error: unknown) => {
        tablasPorOperacion.delete(codigo);
        throw error;
      });
    tablasPorOperacion.set(codigo, pedidas);
  }
  const tablas = await pedidas;
  const w = words(q);
  const found = tablas.filter((t) => matches(t.Nombre, w));
  return {
    total: found.length,
    tablas: found
      .slice(0, 30)
      .map((t) => ({ id: t.Id, nombre: t.Nombre, periodicidad: t.T3_Periodicidad })),
  };
}

type Serie = {
  COD: string;
  Nombre: string;
  Data?: {
    Fecha: string;
    Anyo: number;
    T3_Periodo: string;
    Valor: number | null;
    Secreto?: boolean;
  }[];
};

// El periodo es un código (A para el año, M10, T3) o, en operaciones como la ECP, el principio de
// una fecha: «1 de octubre de».
const periodo = ({ Anyo, T3_Periodo }: { Anyo: number; T3_Periodo: string }) =>
  T3_Periodo === 'A'
    ? `${Anyo}`
    : /^[A-Z]+\d+$/.test(T3_Periodo)
      ? `${Anyo}${T3_Periodo}`
      : `${T3_Periodo} ${Anyo}`;

// Del más reciente al más antiguo: DATOS_SERIE los da al revés que DATOS_TABLA.
const serie = (s: Serie) => ({
  codigo: s.COD,
  nombre: s.Nombre.trim(),
  datos: [...(s.Data ?? [])]
    .sort((a, b) => Date.parse(b.Fecha) - Date.parse(a.Fecha))
    .map((d) => ({ periodo: periodo(d), valor: d.Secreto ? null : d.Valor })),
});

export async function datosTabla(fetchImpl: Fetch, tabla: number, ultimos: number, q?: string) {
  const series = (await (
    await get(fetchImpl, `${API}/DATOS_TABLA/${tabla}?nult=${ultimos}&tip=A`)
  ).json()) as Serie[];
  const w = words(q);
  const found = series.filter((s) => matches(s.Nombre, w));
  return {
    total: found.length,
    nota: found.length > 40 ? 'Solo las 40 primeras: afina con `q` para ver otras.' : undefined,
    series: found.slice(0, 40).map(serie),
  };
}

// La respuesta del INE es entrada externa: se valida antes de leer sus campos.
const metadatos = z.object({
  Operacion: z.object({ Codigo: z.string() }),
  Publicacion: z.object({ Id: z.number(), Nombre: z.string() }),
  // Falta en series sin clasificación, como las de la TIC-H.
  Clasificacion: z.object({ Nombre: z.string() }).optional(),
});
type Metadatos = z.infer<typeof metadatos>;
const publicada = z.object({ Fecha: z.string(), Anyo: z.number(), T3_Periodo: z.string() });
type Publicada = z.infer<typeof publicada>;

// Para comparar periodos del mismo tipo (M, T, S o A); los de fecha, como en la ECP, no se comparan.
const orden = ({ Anyo, T3_Periodo }: { Anyo: number; T3_Periodo: string }) => {
  const m = /^([A-Z]+)(\d*)$/.exec(T3_Periodo);
  return m && { tipo: m[1], n: Anyo * 100 + Number(m[2]) };
};

/**
 * Un aviso si la publicación de la serie ya ha salido con dos periodos o más posteriores a su
 * último dato. Se compara con el calendario de la propia publicación, no con la fecha de hoy, para
 * no marcar las series que el INE publica con meses o años de retraso.
 */
export function avisoInterrumpida(s: Serie, meta: Metadatos, calendario: Publicada[]) {
  const ultimo = [...(s.Data ?? [])].sort((a, b) => Date.parse(b.Fecha) - Date.parse(a.Fecha))[0];
  const u = ultimo && orden(ultimo);
  if (!u) return undefined;
  // El calendario incluye las publicaciones previstas: solo cuentan las que ya han salido. Y las
  // proyecciones se apuntan con el año final («2076» en las de 2026), que no es un dato publicado.
  const posteriores = calendario
    .filter((p) => Date.parse(p.Fecha) <= Date.now() && p.Anyo <= new Date(p.Fecha).getFullYear())
    .flatMap((p) => {
      const o = orden(p);
      return o && o.tipo === u.tipo && o.n > u.n ? [{ p, n: o.n }] : [];
    });
  const periodos = new Set(posteriores.map(({ n }) => n));
  if (periodos.size < 2) return undefined;
  const reciente = posteriores.reduce((a, b) => (b.n > a.n ? b : a)).p;
  const base = meta.Clasificacion ? ` (${meta.Clasificacion.Nombre})` : '';
  return `Esta serie${base} acaba en ${periodo(ultimo)}, pero el INE ya ha publicado «${meta.Publicacion.Nombre}» con ${periodos.size} periodos posteriores, hasta ${periodo(reciente)}. Probablemente esté interrumpida (por ejemplo, por un cambio de base) y su último dato no sea el más reciente. Si hay una serie que la sustituye, búscala con buscar_tabla en la operación ${meta.Operacion.Codigo}.`;
}

const NO_COMPROBADA =
  'No se ha podido comprobar si esta serie sigue actualizándose: el INE no ha dado sus metadatos o su calendario de publicación. Su último dato puede no ser el más reciente.';

export async function datosSerie(fetchImpl: Fetch, codigo: string, ultimos: number) {
  const cod = encodeURIComponent(codigo);
  const pedidos = get(fetchImpl, `${API}/DATOS_SERIE/${cod}?nult=${ultimos}&tip=A`).then(
    (r) => r.json() as Promise<Serie>,
  );
  const comprobar = async () => {
    const meta = metadatos.safeParse(
      await (await get(fetchImpl, `${API}/SERIE/${cod}?det=1`)).json(),
    );
    if (!meta.success) return NO_COMPROBADA;
    const calendario = z
      .array(publicada)
      .safeParse(
        await (
          await get(
            fetchImpl,
            `${API}/PUBLICACIONFECHA_PUBLICACION/${meta.data.Publicacion.Id}?tip=A`,
          )
        ).json(),
      );
    if (!calendario.success) return NO_COMPROBADA;
    return avisoInterrumpida(await pedidos, meta.data, calendario.data);
  };
  const [datos, aviso] = await Promise.all([
    pedidos,
    comprobar().catch(async (error: unknown) => {
      // Si fallan los datos, manda su error: con un código que no existe, SERIE responde 200 sin
      // cuerpo. Si solo falla la comprobación (sin respuesta, o un 200 vacío que no es JSON), los
      // datos salen, pero sin darlos por actuales.
      await pedidos;
      if (error instanceof SourceError || error instanceof SyntaxError) return NO_COMPROBADA;
      throw error;
    }),
  ]);
  return { aviso, ...serie(datos) };
}

const ultimos = z
  .number()
  .int()
  .min(1)
  .max(60)
  .default(1)
  .describe('Cuántos periodos, del más reciente hacia atrás.');

export function createIneMcp(fetchImpl: Fetch = fetch) {
  return server({ name: 'reforma-digital-ine', title: 'INE' }, INSTRUCTIONS, (s) => {
    s.registerTool(
      'buscar_operacion',
      {
        title: 'Buscar estadística',
        description:
          'Las operaciones estadísticas del INE (IPC, EPA, padrón…) cuyo código o nombre contiene las palabras de `q`.',
        inputSchema: z.object({ q: z.string().min(2).max(100) }),
        annotations: READ_ONLY_EXTERNAL,
      },
      ({ q }) => run(SOURCE, () => buscarOperacion(fetchImpl, q)),
    );
    s.registerTool(
      'buscar_tabla',
      {
        title: 'Buscar tabla',
        description:
          'Las tablas de una operación (por su código, como IPC o EPA), filtradas por palabras del nombre.',
        inputSchema: z.object({
          operacion: z
            .string()
            .regex(/^[\w:]+$/)
            .max(20),
          q: z.string().max(100).optional(),
        }),
        annotations: READ_ONLY_EXTERNAL,
      },
      ({ operacion, q }) => run(SOURCE, () => buscarTabla(fetchImpl, operacion, q)),
    );
    s.registerTool(
      'datos_tabla',
      {
        title: 'Datos de una tabla',
        description:
          'Las series de una tabla con sus últimos valores. `q` filtra por palabras del nombre de la serie, como «nacional variación anual».',
        inputSchema: z.object({
          tabla: z.number().int().positive().describe('Id de la tabla, de buscar_tabla.'),
          q: z.string().max(200).optional(),
          ultimos,
        }),
        annotations: READ_ONLY_EXTERNAL,
      },
      ({ tabla, q, ultimos }) => run(SOURCE, () => datosTabla(fetchImpl, tabla, ultimos, q)),
    );
    s.registerTool(
      'datos_serie',
      {
        title: 'Datos de una serie',
        description:
          'Los últimos valores de una serie por su código, como IPC290751. Si el INE sigue publicando la estadística pero esta serie se ha quedado atrás (por un cambio de base, por ejemplo), `aviso` lo dice; si se dejó de publicar la estadística entera, no hay aviso.',
        inputSchema: z.object({ codigo: z.string().regex(/^\w+$/).max(30), ultimos }),
        annotations: READ_ONLY_EXTERNAL,
      },
      ({ codigo, ultimos }) => run(SOURCE, () => datosSerie(fetchImpl, codigo, ultimos)),
    );
  });
}
