// Servidor MCP de Eurostat, la oficina estadística de la Unión Europea: el índice de conjuntos, su
// estructura SDMX y los datos en JSON-stat de la API de difusión
// (https://ec.europa.eu/eurostat/api/dissemination), sin clave. Los textos solo existen en inglés,
// francés y alemán (`lang=ES` responde 400): se piden en inglés y el asistente los traduce.
import { XMLParser } from 'fast-xml-parser';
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

const API = 'https://ec.europa.eu/eurostat/api/dissemination';
const SOURCE =
  'Fuente: Eurostat, la oficina estadística de la Unión Europea (ec.europa.eu/eurostat), licencia CC BY 4.0. Cítala al usar los datos.';
// Un conjunto sin filtrar pasa de millones de datos (el PIB anual, 18 MB): más de 1.000 no le
// sirven al asistente.
const MAX_DATOS = 1000;
// Eurostat responde por trozos, sin Content-Length: el cuerpo se corta al pasar este tamaño, antes
// de juntar millones de datos. 1.000 datos ocupan menos de 100 kB, con nombres de regiones incluidos.
const MAX_BYTES = 1_000_000;
// El índice cambia cada día con las publicaciones: pasado un día se vuelve a pedir.
const DIA = 24 * 3600_000;
// De cada dimensión se listan los primeros: la de regiones NUTS pasa de 2.000 códigos.
const MAX_CODIGOS = 100;

const INSTRUCTIONS = `Estadísticas oficiales de Eurostat, la oficina estadística de la Unión Europea: PIB, deuda y déficit públicos, paro, inflación (IPCA), población, salarios, vivienda, energía… de España comparada con los demás países y con el conjunto de la UE.
Se llega a un dato en tres pasos: buscar_conjunto (por palabras en inglés del tema, como «unemployment monthly» o «government debt»: los títulos solo están en inglés), ver_dimensiones (las dimensiones de un conjunto y sus códigos) y datos (los valores, eligiendo un código por dimensión).
Por defecto los datos son de España (geo ES). Para comparar, pide varios códigos en geo: EU27_2020 es la UE de 27 países; la zona euro y los demás agregados salen en ver_dimensiones.
Eurostat da los nombres de conjuntos, dimensiones y códigos en inglés: tradúcelos al responder.
Cada dato lleva su periodo: 2025 (año), 2025-Q3 (trimestre), 2026-10 (mes). Di siempre a qué periodo corresponde. \`ultimos\` cuenta los periodos más recientes del conjunto entero, no de cada país: un null al principio de una serie puede ser un periodo que ese país aún no ha publicado (pide más periodos para ver su último dato); un null en medio, un dato que Eurostat no publica. El campo «estado» lleva la marca de Eurostat (provisional, estimated, break in time series, confidential…): menciónala al dar el dato.
${SOURCE}`;

type Conjunto = {
  codigo: string;
  nombre: string;
  actualizado: string;
  desde: string;
  hasta: string;
};
let indice: { at: number; conjuntos: Promise<Conjunto[]> } | undefined;

// El índice (toc/txt) es un TSV entrecomillado con una fila por carpeta, conjunto o tabla, con el
// título sangrado según la carpeta. Un mismo conjunto cuelga de varias carpetas: va una vez.
function leerIndice(text: string) {
  const conjuntos = new Map<string, Conjunto>();
  for (const linea of text.split('\n').slice(1)) {
    const campos = linea.split('\t').map((c) => c.trim().replace(/^"|"$/g, '').trim());
    if (campos.length !== 8) continue;
    const [nombre, codigo, tipo, actualizado, , desde, hasta] = campos as [
      string,
      string,
      string,
      string,
      string,
      string,
      string,
    ];
    if ((tipo !== 'dataset' && tipo !== 'table') || conjuntos.has(codigo)) continue;
    // «02.12.2026» → «2026-12-02».
    const [d, m, a] = actualizado.split('.');
    conjuntos.set(codigo, { codigo, nombre, actualizado: `${a}-${m}-${d}`, desde, hasta });
  }
  if (!conjuntos.size)
    throw new SourceError('El índice de Eurostat llegó vacío. Prueba más tarde.');
  return [...conjuntos.values()];
}

// El mes en que acaba un periodo, como número (202609), para comparar frecuencias distintas: como
// texto, «2026-Q3» quedaría después de «2026-10» y «2026» antes de «2026-01».
function fin(periodo: string) {
  const m = /^(\d{4})(?:-([QSW]?)(\d\d?))?/.exec(periodo);
  if (!m) return 0;
  const [, año, tipo, n] = m;
  const mes =
    n === undefined
      ? 12
      : tipo === 'Q'
        ? Number(n) * 3
        : tipo === 'S'
          ? Number(n) * 6
          : tipo === 'W'
            ? Math.min(12, Math.ceil(Number(n) / 4.35))
            : Number(n);
  return Number(año) * 100 + mes;
}

export async function buscarConjunto(fetchImpl: Fetch, q: string) {
  if (!indice || Date.now() - indice.at >= DIA) {
    const conjuntos = get(fetchImpl, `${API}/catalogue/toc/txt?lang=en`, 'text/plain').then(
      async (r) => leerIndice(await r.text()),
    );
    indice = { at: Date.now(), conjuntos };
    conjuntos.catch(() => {
      indice = undefined;
    });
  }
  const w = words(q);
  // Los conjuntos que ya no se actualizan siguen publicados: primero los que llegan más lejos.
  const found = (await indice.conjuntos)
    .filter((c) => matches(`${c.codigo} ${c.nombre}`, w))
    .sort((a, b) => fin(b.hasta) - fin(a.hasta));
  return { total: found.length, conjuntos: found.slice(0, 30) };
}

const demasiados = (cuantos: string, varias = '') =>
  new SourceError(
    `La consulta da ${cuantos} datos y el máximo es ${MAX_DATOS}: elige un código en más dimensiones con \`filtros\`${varias} o pide menos periodos. Mira ver_dimensiones.`,
  );

// Los 404, 400 y 413 de Eurostat son del conjunto o de los códigos que pidió el asistente: se le
// dice qué corregir en vez de solo el código.
async function pedir(fetchImpl: Fetch, conjunto: string, url: string, accept?: string) {
  try {
    return await get(fetchImpl, url, accept);
  } catch (error) {
    if (error instanceof SourceError && error.status === 404)
      throw new SourceError(
        `Eurostat no tiene el conjunto «${conjunto}». Búscalo con buscar_conjunto.`,
        404,
      );
    if (error instanceof SourceError && error.status === 400)
      throw new SourceError(
        `Eurostat rechazó la consulta: alguna dimensión de \`filtros\` no existe en «${conjunto}», o el conjunto no tiene dimensión geo (pasa geo: []). Mira ver_dimensiones.`,
        400,
      );
    // EXTRACTION_TOO_BIG: lo que se pide pasa del límite de Eurostat.
    if (error instanceof SourceError && error.status === 413) throw demasiados('demasiados');
    throw error;
  }
}

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  removeNSPrefix: true,
  ignoreDeclaration: true,
  parseTagValue: false,
  parseAttributeValue: false,
  isArray: (nombre) => ['Annotation', 'Name', 'Codelist', 'Code', 'Dimension'].includes(nombre),
});

const nombres = z
  .array(z.object({ '#text': z.string(), '@_lang': z.string() }))
  .transform((ns, ctx) => {
    const en = ns.find((n) => n['@_lang'] === 'en');
    if (!en) ctx.addIssue({ code: 'custom', message: 'sin nombre en inglés' });
    return en ? en['#text'] : '';
  });
const anotaciones = z
  .object({
    Annotation: z.array(
      z.object({ AnnotationTitle: z.string().optional(), AnnotationType: z.string() }),
    ),
  })
  .optional();
const ref = z.object({ Ref: z.object({ '@_id': z.string() }) });

// Lo que se usa de la respuesta de `dataflow/…?references=descendants&detail=referencepartial`:
// el nombre y los periodos del conjunto, sus dimensiones y, de cada lista de códigos, solo los que
// el conjunto usa.
const estructura = z.object({
  Structure: z.object({
    Structures: z.object({
      Dataflows: z.object({ Dataflow: z.object({ Annotations: anotaciones, Name: nombres }) }),
      Codelists: z.object({
        Codelist: z.array(
          z.object({
            '@_id': z.string(),
            Name: nombres,
            Code: z.array(z.object({ '@_id': z.string(), Name: nombres })).default([]),
          }),
        ),
      }),
      DataStructures: z.object({
        DataStructure: z.object({
          DataStructureComponents: z.object({
            DimensionList: z.object({
              Dimension: z.array(
                z.object({
                  '@_id': z.string(),
                  LocalRepresentation: z.object({ Enumeration: ref }),
                }),
              ),
            }),
          }),
        }),
      }),
    }),
  }),
});

export async function verDimensiones(fetchImpl: Fetch, conjunto: string, q?: string) {
  const response = await pedir(
    fetchImpl,
    conjunto,
    `${API}/sdmx/2.1/dataflow/ESTAT/${conjunto}/latest?references=descendants&detail=referencepartial`,
    'application/xml',
  );
  const parsed = estructura.safeParse(parser.parse(await response.text()));
  if (!parsed.success)
    throw new SourceError('La estructura que dio Eurostat no tiene el formato esperado.');
  const { Dataflows, Codelists, DataStructures } = parsed.data.Structure.Structures;
  const anotacion = (tipo: string) =>
    Dataflows.Dataflow.Annotations?.Annotation.find((a) => a.AnnotationType === tipo)
      ?.AnnotationTitle;
  const w = words(q);
  return {
    conjunto: conjunto.toUpperCase(),
    nombre: Dataflows.Dataflow.Name,
    periodos: {
      desde: anotacion('OBS_PERIOD_OVERALL_OLDEST'),
      hasta: anotacion('OBS_PERIOD_OVERALL_LATEST'),
    },
    dimensiones: DataStructures.DataStructure.DataStructureComponents.DimensionList.Dimension.map(
      (d) => {
        const lista = Codelists.Codelist.find(
          (c) => c['@_id'] === d.LocalRepresentation.Enumeration.Ref['@_id'],
        );
        if (!lista)
          throw new SourceError('La estructura que dio Eurostat no tiene el formato esperado.');
        // `q` busca un código; una dimensión donde no casa ninguno sigue entera, porque también
        // hay que elegir en ella.
        const casan = lista.Code.filter((c) => matches(`${c['@_id']} ${c.Name}`, w));
        const codigos = casan.length ? casan : lista.Code;
        return {
          id: d['@_id'],
          nombre: lista.Name,
          total: lista.Code.length,
          codigos: Object.fromEntries(
            codigos.slice(0, MAX_CODIGOS).map((c) => [c['@_id'], c.Name]),
          ),
          nota:
            codigos.length > MAX_CODIGOS
              ? `Solo los ${MAX_CODIGOS} primeros de ${codigos.length}: afina con \`q\`.`
              : undefined,
        };
      },
    ),
  };
}

const jsonStat = z
  .object({
    label: z.string(),
    updated: z.string(),
    id: z.array(z.string()),
    size: z.array(z.number().int().nonnegative()),
    dimension: z.record(
      z.string(),
      z.object({
        label: z.string(),
        category: z.object({
          index: z.record(z.string(), z.number().int().nonnegative()),
          label: z.record(z.string(), z.string()),
        }),
      }),
    ),
    // Eurostat da solo las celdas con dato (o con marca), por su posición en el cubo.
    value: z.record(z.string(), z.number().nullable()),
    status: z.record(z.string(), z.string()).optional(),
    extension: z.object({
      status: z.object({ label: z.record(z.string(), z.string()) }).optional(),
    }),
  })
  .refine(
    (d) =>
      d.id.length === d.size.length && d.id.includes('time') && d.id.every((id) => d.dimension[id]),
  );
type JsonStat = z.infer<typeof jsonStat>;

// Una serie por combinación de las dimensiones con más de un código, con sus datos del periodo
// más reciente al más antiguo; las de un solo código van una vez, en `fijas`.
function series(data: JsonStat) {
  const dims = data.id.map((id) => {
    const { index, label } = data.dimension[id]!.category;
    const codigos: string[] = [];
    for (const [codigo, pos] of Object.entries(index)) codigos[pos] = codigo;
    return { id, nombres: codigos.map((c) => label[c] ?? c) };
  });
  const estados = data.extension.status?.label ?? {};
  const total = data.size.reduce((n, s) => n * s, 1);
  const porNombre = new Map<string, { periodo: string; valor: number | null; estado?: string }[]>();
  for (let cell = 0; cell < total; cell++) {
    let rest = cell;
    const nombre: string[] = [];
    let periodo = '';
    let orden = 0;
    for (let d = dims.length - 1; d >= 0; d--) {
      const size = data.size[d]!;
      const pos = rest % size;
      rest = Math.floor(rest / size);
      const { id, nombres } = dims[d]!;
      if (id === 'time') [periodo, orden] = [nombres[pos]!, pos];
      else if (size > 1) nombre.unshift(nombres[pos]!);
    }
    const key = nombre.join(' · ') || data.label;
    const marca = data.status?.[cell];
    const datos = porNombre.get(key) ?? [];
    datos[orden] = {
      periodo,
      // Una celda que falta es un dato que Eurostat no publica, no un cero.
      valor: data.value[cell] ?? null,
      estado: marca && (estados[marca] ?? marca),
    };
    porNombre.set(key, datos);
  }
  return {
    conjunto: data.label,
    actualizado: data.updated,
    fijas: Object.fromEntries(
      dims.filter((d, i) => d.id !== 'time' && data.size[i] === 1).map((d) => [d.id, d.nombres[0]]),
    ),
    series: [...porNombre].map(([nombre, datos]) => ({ nombre, datos: datos.reverse() })),
  };
}

const codigo = z
  .string()
  .regex(/^[\w.-]+$/)
  .max(40);

export async function datos(
  fetchImpl: Fetch,
  conjunto: string,
  geo: string[],
  ultimos: number,
  filtros: Record<string, string | string[]> = {},
) {
  const pedidos: Record<string, string[]> = {};
  for (const [dim, codigos] of Object.entries(filtros)) {
    const id = dim.toLowerCase();
    if (id === 'geo') throw new SourceError('El territorio va en `geo`, no en `filtros`.');
    if (id === 'time')
      throw new SourceError('El periodo no se filtra: pide los últimos con `ultimos`.');
    pedidos[id] = [codigos].flat();
  }
  if (geo.length) pedidos.geo = geo;
  const params = new URLSearchParams({ format: 'JSON', lang: 'EN', lastTimePeriod: `${ultimos}` });
  for (const [id, codigos] of Object.entries(pedidos))
    for (const c of codigos) params.append(id, c);
  const response = await pedir(
    fetchImpl,
    conjunto,
    `${API}/statistics/1.0/data/${conjunto}?${params}`,
  );
  const parsed = jsonStat.safeParse(await leerConTope(response));
  if (!parsed.success)
    throw new SourceError('Los datos que dio Eurostat no tienen el formato esperado.');
  const data = parsed.data;
  // Eurostat deja fuera, sin avisar, los códigos que no existen: un país mal escrito faltaría de
  // la comparación como si no tuviera datos.
  for (const [id, codigos] of Object.entries(pedidos)) {
    const existen = Object.keys(data.dimension[id]?.category.index ?? {}).map((c) =>
      c.toUpperCase(),
    );
    const faltan = codigos.filter((c) => !existen.includes(c.toUpperCase()));
    if (faltan.length)
      throw new SourceError(
        `«${conjunto}» no tiene ${faltan.map((c) => `«${c}»`).join(', ')} en la dimensión ${id}. Mira ver_dimensiones.`,
      );
  }
  const total = data.size.reduce((n, s) => n * s, 1);
  if (total > MAX_DATOS) {
    const varias = data.id
      .map((id, i) => `${id} (${data.size[i]})`)
      .filter((_, i) => data.id[i] !== 'time' && data.size[i]! > 1);
    throw demasiados(`${total}`, ` (tienen varios: ${varias.join(', ')})`);
  }
  if (!Object.keys(data.value).length && !Object.keys(data.status ?? {}).length)
    throw new SourceError(
      `Eurostat no tiene datos de «${conjunto}» para esos códigos en los últimos ${ultimos} periodos del conjunto. Se cuentan en el conjunto entero, no en cada país: si alguno aún no ha publicado los más recientes, pide más periodos con \`ultimos\`.`,
    );
  return series(data);
}

// El cuerpo de los datos con un tope de tamaño: si lo pasa, se corta la descarga.
async function leerConTope(response: Response) {
  if (!response.body) throw new SourceError('Eurostat respondió sin datos. Prueba más tarde.');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let texto = '';
  let bytes = 0;
  for (;;) {
    let trozo: ReadableStreamReadResult<Uint8Array>;
    try {
      trozo = await reader.read();
    } catch {
      throw new SourceError('La descarga de Eurostat se ha cortado. Prueba más tarde.');
    }
    if (trozo.done) break;
    bytes += trozo.value.byteLength;
    if (bytes > MAX_BYTES) {
      await reader.cancel();
      throw demasiados('demasiados');
    }
    texto += decoder.decode(trozo.value, { stream: true });
  }
  try {
    return JSON.parse(texto + decoder.decode()) as unknown;
  } catch {
    throw new SourceError('Los datos que dio Eurostat no tienen el formato esperado.');
  }
}

const conjunto = z
  .string()
  .regex(/^\w+$/)
  .max(40)
  .describe('Código del conjunto, de buscar_conjunto, como une_rt_m o gov_10dd_edpt1.');

export function createEurostatMcp(fetchImpl: Fetch = fetch) {
  return server({ name: 'reforma-digital-eurostat', title: 'Eurostat' }, INSTRUCTIONS, (s) => {
    s.registerTool(
      'buscar_conjunto',
      {
        title: 'Buscar conjunto de datos',
        description:
          'Los conjuntos y tablas de Eurostat cuyo código o título (en inglés) contiene las palabras de `q`, primero los que tienen datos más recientes. Busca el tema, no el país: «unemployment monthly», «government deficit», «HICP annual rate».',
        inputSchema: z.object({ q: z.string().min(2).max(100) }),
        annotations: READ_ONLY_EXTERNAL,
      },
      ({ q }) => run(SOURCE, () => buscarConjunto(fetchImpl, q)),
    );
    s.registerTool(
      'ver_dimensiones',
      {
        title: 'Ver las dimensiones',
        description: `Las dimensiones de un conjunto y los códigos que usa en cada una (como mucho ${MAX_CODIGOS} por dimensión), con su nombre en inglés y los periodos que cubre. \`q\` deja, en cada dimensión, solo los códigos cuyo código o nombre contiene esas palabras, como «spain» o «andalucia»; una dimensión sin ninguno va entera.`,
        inputSchema: z.object({ conjunto, q: z.string().max(100).optional() }),
        annotations: READ_ONLY_EXTERNAL,
      },
      ({ conjunto, q }) => run(SOURCE, () => verDimensiones(fetchImpl, conjunto, q)),
    );
    s.registerTool(
      'datos',
      {
        title: 'Datos de un conjunto',
        description: `Los valores de un conjunto en sus últimos periodos, cada uno con su periodo y su marca de Eurostat. \`filtros\` elige los códigos de cada dimensión, como {"unit": "PC_GDP", "na_item": "B9", "sector": "S13"}; una dimensión sin filtro va entera. Como mucho ${MAX_DATOS} datos.`,
        inputSchema: z.object({
          conjunto,
          geo: z
            .array(codigo)
            .max(40)
            .default(['ES'])
            .describe(
              'Códigos de territorio: ES (España, por defecto), EU27_2020 (la UE), FR, DE… Vacío si el conjunto no tiene dimensión geo.',
            ),
          filtros: z
            .record(
              z.string().regex(/^\w+$/).max(40),
              z.union([codigo, z.array(codigo).min(1).max(50)]),
            )
            .optional()
            .describe('Dimensión (como la da ver_dimensiones) → código o lista de códigos.'),
          ultimos: z
            .number()
            .int()
            .min(1)
            .max(60)
            .default(1)
            .describe(
              'Cuántos periodos del conjunto, del más reciente hacia atrás. Se cuentan en el conjunto entero: un país que aún no ha publicado el último tiene null en él.',
            ),
        }),
        annotations: READ_ONLY_EXTERNAL,
      },
      ({ conjunto, geo, filtros, ultimos }) =>
        run(SOURCE, () => datos(fetchImpl, conjunto, geo, ultimos, filtros)),
    );
  });
}
