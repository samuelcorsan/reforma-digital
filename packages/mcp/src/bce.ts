// Servidor MCP del Banco Central Europeo: tipos oficiales, Euríbor, rentabilidad de la deuda a 10
// años y cualquier serie del ECB Data Portal (https://data.ecb.europa.eu), con su API SDMX pública
// y sin clave. Cada valor sale con su periodo y con los atributos de observación que da el BCE
// (estado, confidencialidad…), tal cual.
import { z } from 'zod';
import { get, READ_ONLY_EXTERNAL, run, server, SourceError, type Fetch } from './comun';

const API = 'https://data-api.ecb.europa.eu/service/data';
const SOURCE = 'Fuente: Banco Central Europeo (ECB Data Portal, data.ecb.europa.eu).';
const MAX_OBSERVACIONES = 120;
const MAX_SERIES = 30;

const EURIBOR = {
  '1m': 'EURIBOR1MD_',
  '3m': 'EURIBOR3MD_',
  '6m': 'EURIBOR6MD_',
  '12m': 'EURIBOR1YD_',
} as const;
type Plazo = keyof typeof EURIBOR;

// Los 27 de la UE y la zona del euro (U2). Los que no usan el euro publican en su moneda.
const PAISES = [
  'AT',
  'BE',
  'BG',
  'CY',
  'CZ',
  'DE',
  'DK',
  'EE',
  'ES',
  'FI',
  'FR',
  'GR',
  'HR',
  'HU',
  'IE',
  'IT',
  'LT',
  'LU',
  'LV',
  'MT',
  'NL',
  'PL',
  'PT',
  'RO',
  'SE',
  'SI',
  'SK',
  'U2',
] as const;
type Pais = (typeof PAISES)[number];

// El tipo de interés a largo plazo con fines de convergencia: la rentabilidad del bono a 10 años.
const bono = (paises: string, moneda: string) => `M.${paises}.L.L40.CI.0000.${moneda}.N.Z`;
const PRIMA_ES = `IRS.${bono('ES', 'EUR')}`;
const PRIMA_DE = `IRS.${bono('DE', 'EUR')}`;

const INSTRUCTIONS = `Datos del Banco Central Europeo (BCE): tipos de interés oficiales, Euríbor, rentabilidad de la deuda pública a 10 años de los países de la UE y cualquier serie del ECB Data Portal.
- tipos_bce da los tres tipos oficiales: DFR (facilidad de depósito, el que el BCE usa para orientar su política desde 2024), MRR_FR (operaciones principales de financiación) y MLFR (facilidad marginal de crédito). Cada observación es la fecha desde la que se aplica el tipo, que sigue vigente hasta el siguiente cambio: no hay un dato por día.
- euribor da la media mensual de los valores diarios del Euríbor (1, 3, 6 y 12 meses). El índice oficial para hipotecas en España lo publica el Banco de España; si hay diferencia, es de decimales.
- bono_10_anos da la rentabilidad media mensual del bono a 10 años («tipo de interés a largo plazo con fines de convergencia»), por país. prima_de_riesgo resta la de Alemania a la de España, en puntos básicos: ese cálculo es de reforma-digital, no lo publica el BCE; dilo así.
- serie da cualquier serie por su conjunto de datos y su clave SDMX, como en data.ecb.europa.eu: EXR D.USD.EUR.SP00.A (dólares por euro, diario), HICP M.ES.N.000000.4D0.ANR (inflación armonizada de España, tasa anual), FM B.U2.EUR.4F.KR.MRR_MBR.LEV (tipo mínimo de puja de las operaciones principales, hasta octubre de 2008).
- Los periodos van como los da el BCE: 2026-10 es octubre de 2026, 2026-Q3 el tercer trimestre, 2026-09-16 un día. Di siempre a qué periodo corresponde cada dato y que el último mes puede no estar publicado aún. Si la última observación de una serie es antigua, puede que el BCE la haya dejado de publicar (como ICP, sustituida por HICP en 2026): dilo y no la des como actual.
- OBS_STATUS es el estado de cada observación: A es normal; E, estimado; P, provisional; M, falta el dato. Si no es A, dilo.
${SOURCE}`;

const valor = z.object({ id: z.string().optional(), name: z.string() });
const componente = z.object({ id: z.string(), values: z.array(valor) });
// Las dimensiones, a diferencia de los atributos, siempre tienen un código por valor.
const dimension = z.object({
  id: z.string(),
  values: z.array(z.object({ id: z.string(), name: z.string() })),
});
const indices = z.array(z.number().int().nullable());
const respuesta = z.object({
  dataSets: z
    .array(
      z.object({
        series: z.record(
          z.string(),
          z.object({
            attributes: indices,
            observations: z.record(
              z.string(),
              z.tuple([z.number().nullable()], z.number().int().nullable()),
            ),
          }),
        ),
      }),
    )
    .length(1),
  structure: z.object({
    dimensions: z.object({ series: z.array(dimension), observation: z.tuple([dimension]) }),
    attributes: z.object({ series: z.array(componente), observation: z.array(componente) }),
  }),
});
type Componente = z.infer<typeof componente>;

const formato = () =>
  new SourceError('El BCE ha respondido con un formato que no se reconoce. Prueba más tarde.');

function en<T>(lista: T[], i: number) {
  const x = lista[i];
  if (x === undefined) throw formato();
  return x;
}

/** El código y el nombre de un valor codificado («A: Normal value»), o el texto, si es libre. */
const texto = ({ id, name }: z.infer<typeof valor>) =>
  id === undefined || id === name ? name : `${id}: ${name}`;

/** Los atributos que vienen con valor, por su id: el BCE da un índice por atributo, o null. */
const atributos = (componentes: Componente[], valores: (number | null)[]) =>
  Object.fromEntries(
    valores.flatMap((i, n) => {
      if (i === null) return [];
      const c = en(componentes, n);
      return [[c.id, texto(en(c.values, i))]];
    }),
  );

type Observacion = {
  periodo: string;
  valor: number | null;
  atributos: Record<string, string>;
};
type Rango = { desde?: string; hasta?: string; ultimos?: number };

/**
 * Las series de un conjunto de datos que casan con la clave, cada una con sus últimas `ultimos`
 * observaciones en el rango, de la más antigua a la más reciente. Sin `ultimos`, todo lo que haya
 * desde `desde` hasta el tope, o las `porDefecto` más recientes.
 */
async function consultar(
  fetchImpl: Fetch,
  conjunto: string,
  clave: string,
  rango: Rango,
  porDefecto = 12,
) {
  const ultimos = rango.ultimos ?? (rango.desde ? MAX_OBSERVACIONES : porDefecto);
  // Una de más, para saber si el rango tenía más observaciones de las que se dan.
  const params = new URLSearchParams({
    format: 'jsondata',
    lastNObservations: String(ultimos + 1),
  });
  if (rango.desde) params.set('startPeriod', rango.desde);
  if (rango.hasta) params.set('endPeriod', rango.hasta);
  let response: Response;
  try {
    response = await get(fetchImpl, `${API}/${conjunto}/${clave}?${params}`);
  } catch (error) {
    if (!(error instanceof SourceError)) throw error;
    // El BCE responde 404 cuando ninguna serie casa con la consulta, y 400 a una clave mal formada.
    throw new SourceError(
      error.status === 404
        ? `El BCE no tiene datos de ${conjunto} ${clave} en ese periodo. Comprueba la clave y las fechas.`
        : error.status === 400
          ? `El BCE no acepta la consulta ${conjunto} ${clave} (respondió 400): revisa el conjunto de datos y que la clave tenga una parte por dimensión.`
          : error.status
            ? `El BCE no está disponible ahora (respondió ${error.status}). Prueba más tarde.`
            : 'El BCE no responde. Prueba más tarde.',
    );
  }
  // Con una clave válida y un periodo sin datos (futuro, o un día en una serie mensual) el BCE no
  // responde 404 sino 200 con el cuerpo vacío.
  let cuerpo: string;
  try {
    cuerpo = await response.text();
  } catch {
    throw new SourceError('El BCE no ha terminado de responder. Prueba más tarde.');
  }
  if (cuerpo.trim() === '') {
    const pedido = [rango.desde && `desde ${rango.desde}`, rango.hasta && `hasta ${rango.hasta}`];
    throw new SourceError(
      `El BCE no tiene datos de ${conjunto} ${clave} ${pedido.filter(Boolean).join(' ') || 'en ese periodo'}. Las series mensuales se piden como AAAA-MM y las anuales como AAAA; el último mes puede no estar publicado aún.`,
    );
  }
  let body: unknown;
  try {
    body = JSON.parse(cuerpo);
  } catch {
    throw formato();
  }
  const parsed = respuesta.safeParse(body);
  if (!parsed.success) throw formato();
  const { dataSets, structure } = parsed.data;
  const [tiempo] = structure.dimensions.observation;
  if (tiempo.id !== 'TIME_PERIOD') throw formato();
  const series = Object.entries(en(dataSets, 0).series).map(([posiciones, s]) => {
    // «0:1:0…» es la posición del valor de cada dimensión en la estructura.
    const partes = posiciones.split(':').map(Number);
    if (partes.length !== structure.dimensions.series.length) throw formato();
    const observaciones: Observacion[] = Object.entries(s.observations)
      .map(([i, [valor, ...resto]]) => ({
        periodo: en(tiempo.values, Number(i)).id,
        valor,
        atributos: atributos(structure.attributes.observation, resto),
      }))
      .sort((a, b) => a.periodo.localeCompare(b.periodo));
    return {
      clave: [
        conjunto,
        ...partes.map((p, n) => en(en(structure.dimensions.series, n).values, p).id),
      ].join('.'),
      atributos: atributos(structure.attributes.series, s.attributes),
      observaciones,
    };
  });
  if (series.length === 0)
    throw new SourceError(`El BCE no tiene datos de ${conjunto} ${clave} en ese periodo.`);
  const nota = [
    series.length > MAX_SERIES &&
      `La clave casa con ${series.length} series: solo se dan las ${MAX_SERIES} primeras. Afina la clave.`,
    rango.desde &&
      series.some((s) => s.observaciones.length > ultimos) &&
      `Hay más observaciones desde ${rango.desde} que las ${ultimos} que se dan, las más recientes de cada serie. Acorta el periodo para ver las anteriores.`,
  ].filter(Boolean);
  return {
    nota: nota.length ? nota.join(' ') : undefined,
    series: series
      .slice(0, MAX_SERIES)
      .map((s) => ({ ...s, observaciones: s.observaciones.slice(-ultimos) })),
  };
}

export const euribor = (fetchImpl: Fetch, plazos: Plazo[], rango: Rango) =>
  consultar(
    fetchImpl,
    'FM',
    `M.U2.EUR.RT.MM.${[...new Set(plazos)].map((p) => EURIBOR[p]).join('+')}.HSTA`,
    rango,
  );

const tiposBce = (fetchImpl: Fetch, rango: Rango) =>
  consultar(fetchImpl, 'FM', 'B.U2.EUR.4F.KR.DFR+MRR_FR+MLFR.LEV', rango, 1);

// La moneda queda libre: los países fuera del euro publican la suya (Bulgaria, ambas en 2025).
export const bono10Anos = (fetchImpl: Fetch, paises: Pais[], rango: Rango) =>
  consultar(fetchImpl, 'IRS', bono([...new Set(paises)].join('+'), ''), rango);

export async function primaDeRiesgo(fetchImpl: Fetch, rango: Rango) {
  const { nota, series } = await consultar(fetchImpl, 'IRS', bono('ES+DE', 'EUR'), rango);
  const valores = (clave: string) => {
    const s = series.find((x) => x.clave === clave);
    const primera = s?.observaciones[0];
    if (!s || !primera)
      throw new SourceError(`El BCE no ha devuelto la serie ${clave}: no se puede calcular.`);
    return {
      desde: primera.periodo,
      valores: new Map(s.observaciones.map((o) => [o.periodo, o.valor])),
    };
  };
  const espana = valores(PRIMA_ES);
  const alemania = valores(PRIMA_DE);
  // Cada serie trae sus `ultimos` periodos: si una llega a un mes más reciente, la otra empieza un
  // mes antes, y ese mes no le falta, solo queda fuera de su ventana. Se cuenta desde el más tardío.
  const inicio = espana.desde > alemania.desde ? espana.desde : alemania.desde;
  const prima: { periodo: string; puntos_basicos: number }[] = [];
  const sinCalcular: { periodo: string; motivo: string }[] = [];
  const periodos = [...new Set([...espana.valores.keys(), ...alemania.valores.keys()])].filter(
    (p) => p >= inicio,
  );
  for (const periodo of periodos.sort()) {
    const es = espana.valores.get(periodo);
    const de = alemania.valores.get(periodo);
    // Sin uno de los dos datos no hay diferencia: no se rellena con el periodo de al lado.
    if (es === undefined || es === null || de === undefined || de === null) {
      const faltan = [
        (es === undefined || es === null) && 'España',
        (de === undefined || de === null) && 'Alemania',
      ];
      sinCalcular.push({
        periodo,
        motivo: `Falta el dato de ${faltan.filter(Boolean).join(' y de ')}.`,
      });
    } else prima.push({ periodo, puntos_basicos: Number(((es - de) * 100).toFixed(1)) });
  }
  if (prima.length === 0)
    throw new SourceError(
      'El BCE no tiene ningún periodo con los dos datos (España y Alemania): no hay prima que calcular.',
    );
  return {
    calculo:
      'Cálculo de reforma-digital, no publicado por el BCE: rentabilidad del bono español a 10 años menos la del alemán, en puntos básicos (1 punto porcentual = 100), con las medias mensuales de las dos series de abajo.',
    claves: { minuendo: PRIMA_ES, sustraendo: PRIMA_DE },
    prima,
    sin_calcular: sinCalcular.length ? sinCalcular : undefined,
    nota,
    series,
  };
}

const periodo = z
  .string()
  .regex(/^\d{4}(-(0[1-9]|1[0-2])(-\d{2})?)?$/, 'AAAA, AAAA-MM o AAAA-MM-DD')
  // Un día que no existe (2026-02-31) lo daría el BCE por vacío: mejor decir aquí que está mal.
  .refine(
    (p) =>
      p.length < 10 || (!Number.isNaN(Date.parse(p)) && new Date(p).toISOString().startsWith(p)),
    'Esa fecha no existe.',
  );
const rango = {
  desde: periodo.optional().describe('Primer periodo: AAAA, AAAA-MM o AAAA-MM-DD.'),
  hasta: periodo.optional().describe('Último periodo: AAAA, AAAA-MM o AAAA-MM-DD.'),
  ultimos: z
    .number()
    .int()
    .min(1)
    .max(MAX_OBSERVACIONES)
    .optional()
    .describe(
      `Cuántas observaciones por serie, de la más reciente hacia atrás (máximo ${MAX_OBSERVACIONES}). Con \`desde\`, por defecto todas las del periodo; sin él, las 12 últimas (en tipos_bce, la vigente).`,
    ),
};

export function createBceMcp(fetchImpl: Fetch = fetch) {
  return server(
    { name: 'reforma-digital-bce', title: 'Banco Central Europeo' },
    INSTRUCTIONS,
    (s) => {
      s.registerTool(
        'euribor',
        {
          title: 'Euríbor',
          description:
            'El Euríbor, media mensual de los valores diarios, en % anual. Por defecto, el de 12 meses (el de las hipotecas) en los últimos 12 meses.',
          inputSchema: z.object({
            plazos: z
              .array(z.enum(Object.keys(EURIBOR) as [Plazo, ...Plazo[]]))
              .min(1)
              .default(['12m'])
              .describe('Plazos: 1m, 3m, 6m o 12m.'),
            ...rango,
          }),
          annotations: READ_ONLY_EXTERNAL,
        },
        ({ plazos, ...r }) => run(SOURCE, () => euribor(fetchImpl, plazos, r)),
      );
      s.registerTool(
        'tipos_bce',
        {
          title: 'Tipos oficiales del BCE',
          description:
            'Los tipos de interés oficiales del BCE (facilidad de depósito, operaciones principales de financiación y facilidad marginal de crédito), con la fecha desde la que se aplica cada uno. Por defecto, los vigentes; con `desde`, los cambios desde entonces.',
          inputSchema: z.object(rango),
          annotations: READ_ONLY_EXTERNAL,
        },
        (r) => run(SOURCE, () => tiposBce(fetchImpl, r)),
      );
      s.registerTool(
        'bono_10_anos',
        {
          title: 'Bono a 10 años',
          description:
            'La rentabilidad media mensual de la deuda pública a 10 años de uno o varios países de la UE, en %. Países por su código ISO (ES, DE, IT, FR…) o U2 para la zona del euro.',
          inputSchema: z.object({
            paises: z.array(z.enum(PAISES)).min(1).default(['ES']),
            ...rango,
          }),
          annotations: READ_ONLY_EXTERNAL,
        },
        ({ paises, ...r }) => run(SOURCE, () => bono10Anos(fetchImpl, paises, r)),
      );
      s.registerTool(
        'prima_de_riesgo',
        {
          title: 'Prima de riesgo',
          description:
            'La prima de riesgo española por mes: el bono a 10 años de España menos el de Alemania, en puntos básicos. La resta la calcula reforma-digital con las dos series del BCE, que van en la respuesta con sus claves. Un mes sin uno de los dos datos no se calcula.',
          inputSchema: z.object(rango),
          annotations: READ_ONLY_EXTERNAL,
        },
        (r) => run(SOURCE, () => primaDeRiesgo(fetchImpl, r)),
      );
      s.registerTool(
        'serie',
        {
          title: 'Serie del BCE',
          description: `Cualquier serie del ECB Data Portal por su conjunto de datos y su clave SDMX, como EXR y D.USD.EUR.SP00.A. Una parte vacía de la clave vale cualquier valor y «+» une varios (M.ES+DE…); como mucho salen ${MAX_SERIES} series.`,
          inputSchema: z.object({
            conjunto: z
              .string()
              .regex(/^[A-Z0-9_]{1,20}$/)
              .describe('Conjunto de datos (dataflow), como FM, IRS, EXR o HICP.'),
            clave: z
              .string()
              .max(200)
              .min(1)
              .regex(/^[A-Z0-9_+]*(\.[A-Z0-9_+]*)*$/)
              .describe('Clave de la serie sin el conjunto, como M.U2.EUR.RT.MM.EURIBOR1YD_.HSTA.'),
            ...rango,
          }),
          annotations: READ_ONLY_EXTERNAL,
        },
        ({ conjunto, clave, ...r }) => run(SOURCE, () => consultar(fetchImpl, conjunto, clave, r)),
      );
    },
  );
}
