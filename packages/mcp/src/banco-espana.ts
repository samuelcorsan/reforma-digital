// Servidor MCP del Boletín Estadístico del Banco de España: sus cuadros, cada uno con un CSV de
// series temporales (https://www.bde.es/webbe/es/estadisticas/), sin clave. El Banco tiene también
// una API JSON (app.bde.es/bierest), pero solo sirve series sueltas por código, sin decir de qué
// cuadro son, y no admite las semestrales: el CSV del cuadro da las series y sus datos de una vez.
import { z } from 'zod';
import {
  decode,
  get,
  matches,
  READ_ONLY_EXTERNAL,
  run,
  server,
  SourceError,
  words,
  type Fetch,
} from './comun';

const WEB = 'https://www.bde.es/webbe/es/estadisticas';
const INDICE = `${WEB}/otras-clasificaciones/publicaciones/boletin-estadistico`;
const CSV = `${WEB}/compartido/datos/csv`;
const SOURCE = 'Fuente: Banco de España, Boletín Estadístico (bde.es).';
const MAX_SERIES = 60;

const INSTRUCTIONS = `Las series del Boletín Estadístico del Banco de España: deuda y déficit de las Administraciones Públicas, crédito y depósitos de los bancos, tipos de interés (Euríbor, hipotecas), balanza de pagos, mercados de valores (índices de la Bolsa de Madrid), cuentas financieras, economía internacional…
Se llega a un dato en tres pasos: buscar_cuadro (por palabras del título del cuadro, su capítulo o su apartado), ver_cuadro (sus series con su último dato) y datos_serie (la evolución de una serie).
El periodo va como «2026-10» (mes), «2026-T2» (trimestre), «2026-S1» (semestre) o «2026» (año). Di siempre a qué periodo corresponde cada dato y en qué unidades está: muchas series van en miles de euros. Un valor null es un dato que el Banco no publica para ese periodo, no un cero.
${SOURCE}`;

const formato = (motivo: string) =>
  new SourceError(
    `El Banco de España ha cambiado el formato de sus datos (${motivo}): no se pueden leer.`,
  );

/** El texto de un trozo de HTML, sin etiquetas, entidades ni espacios de más. */
const limpio = (html: string) =>
  decode(html.replace(/<[^>]+>/g, ''))
    .replace(/\s+/g, ' ')
    .trim();

type Cuadro = { id: string; numero: string; titulo: string; capitulo: string; seccion: string };

// Cada capítulo anida sus apartados en listas desplegables (`data-subcategory`) y, dentro, cada
// cuadro como «<strong>11.7 - Título</strong>» seguido de sus enlaces: el apartado de un cuadro es la
// pila de títulos de las listas que lo contienen.
const TOKEN =
  /class="js-showItemList"[\s\S]*?<strong>([\s\S]*?)<\/strong>|<ul[^>]*data-subcategory|<\/ul>|<strong>\s*(\d+\.\w+)\s*-\s*([\s\S]*?)<\/strong>|datos\/csv\/(\w+)\.csv/g;

/** Los cuadros de la página de un capítulo, con su CSV. */
export function leerCapitulo(html: string): Cuadro[] {
  const h1 = /<h1[^>]*>([\s\S]*?)<\/h1>/.exec(html);
  if (!h1) throw formato('capítulo sin título');
  const capitulo = limpio(h1[1]!);
  const apartados: string[] = [];
  let abierto = '';
  const cuadros: (Omit<Cuadro, 'id'> & { id?: string })[] = [];
  for (const [todo, apartado, numero, titulo, csv] of html.matchAll(TOKEN)) {
    if (apartado !== undefined) abierto = limpio(apartado);
    else if (todo.startsWith('<ul')) {
      apartados.push(abierto);
      abierto = '';
    } else if (todo === '</ul>') apartados.pop();
    else if (numero !== undefined)
      cuadros.push({
        numero,
        titulo: limpio(titulo!),
        capitulo,
        seccion: apartados.filter(Boolean).join(' · '),
      });
    else {
      const previo = cuadros.at(-1);
      if (previo && previo.id === undefined) previo.id = csv;
    }
  }
  // Unos pocos cuadros solo se publican en PDF: sin CSV no hay series que leer.
  const conCsv = cuadros.filter((c): c is Cuadro => c.id !== undefined);
  // Todos los capítulos tienen cuadros con CSV: uno vacío es un cambio de la página, y el índice
  // saldría incompleto.
  if (!conCsv.length) throw formato(`capítulo «${capitulo}» sin cuadros`);
  return conCsv;
}

const texto = async (fetchImpl: Fetch, url: string) =>
  (await get(fetchImpl, url, 'text/html')).text();

// El índice solo está en la web, repartido en una página por capítulo: se pide una vez por proceso.
let indice: Promise<Cuadro[]> | undefined;
const cargarIndice = async (fetchImpl: Fetch) => {
  const portada = await texto(fetchImpl, `${INDICE}/boletin-estadistico.html`);
  const numeros = [...new Set(Array.from(portada.matchAll(/capitulo-(\d+)\.html/g), (m) => m[1]))];
  if (!numeros.length) throw formato('índice sin capítulos');
  const paginas = await Promise.all(
    numeros.map((n) => texto(fetchImpl, `${INDICE}/capitulo-${n}.html`)),
  );
  return paginas.flatMap(leerCapitulo);
};

export async function buscarCuadro(fetchImpl: Fetch, q: string) {
  indice ??= cargarIndice(fetchImpl).catch((error: unknown) => {
    indice = undefined;
    throw error;
  });
  const w = words(q);
  const found = (await indice).filter((c) =>
    matches(`${c.numero} ${c.capitulo} ${c.seccion} ${c.titulo}`, w),
  );
  return {
    total: found.length,
    cuadros: found.slice(0, 30).map((c) => ({
      id: c.id,
      cuadro: c.numero,
      titulo: c.titulo,
      capitulo: c.capitulo,
      apartado: c.seccion || undefined,
    })),
  };
}

// Un campo entre comillas puede llevar comas; las comillas de dentro van dobladas.
const CAMPO = /(?<=^|,)(?:"((?:[^"]|"")*)"|[^,]*)/g;
const campos = (linea: string) =>
  Array.from(linea.matchAll(CAMPO), ([todo, citado]) =>
    citado === undefined ? todo : citado.replaceAll('""', '"'),
  );

const CABECERA = [
  'NÚMERO SECUENCIAL',
  'ALIAS DE LA SERIE',
  'DESCRIPCIÓN DE LA SERIE',
  'DESCRIPCIÓN DE LAS UNIDADES',
  'FRECUENCIA',
];
// Meses que abarca cada periodo.
const PASO: Record<string, number> = { MENSUAL: 1, TRIMESTRAL: 3, SEMESTRAL: 6, ANUAL: 12 };
const MESES = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'];

type Dato = { periodo: string; valor: number | string | null };
type Serie = {
  codigo: string;
  alias: string;
  descripcion: string;
  unidades: string;
  frecuencia: string;
  fuente?: string;
  notas?: string;
  /** Del más antiguo al más reciente; `fin` es el último mes del periodo, AAAA-MM. */
  datos: (Dato & { fin: string })[];
};

/**
 * Las filas van por mes («MAR 1995», el último mes del periodo) aunque en un mismo cuadro haya
 * series trimestrales o anuales: una fila es dato de una serie solo si cierra uno de sus periodos.
 * Los cuadros solo anuales van por año («1995»).
 */
function periodo(etiqueta: string, paso: number) {
  if (/^\d{4}$/.test(etiqueta)) {
    if (paso !== 12) throw formato(`periodo «${etiqueta}» en una serie no anual`);
    return { periodo: etiqueta, fin: `${etiqueta}-12` };
  }
  const m = /^([A-Z]{3}) (\d{4})$/.exec(etiqueta);
  const mes = m ? MESES.indexOf(m[1]!) + 1 : 0;
  if (!m || !mes) throw formato(`periodo «${etiqueta}»`);
  if (mes % paso) return undefined;
  const anio = m[2]!;
  const fin = `${anio}-${String(mes).padStart(2, '0')}`;
  const n = mes / paso;
  const letra = paso === 3 ? 'T' : 'S';
  return { periodo: paso === 1 ? fin : paso === 12 ? anio : `${anio}-${letra}${n}`, fin };
}

// «_» es un periodo sin dato y «...» un dato no disponible. Algún cuadro trae fechas como valor
// (el día de una subasta, en el 19.1): van como texto.
const valor = (campo: string) =>
  campo === '_' || campo === '...' ? null : /^-?\d+(\.\d+)?$/.test(campo) ? Number(campo) : campo;

/** Las series del CSV de un cuadro: seis filas de cabecera, una por periodo, y FUENTE y NOTAS. */
function leerCuadro(bytes: ArrayBuffer): Serie[] {
  // El CSV va en Latin-1 (Windows-1252 es su superconjunto, como en los Presupuestos).
  const filas = new TextDecoder('windows-1252')
    .decode(bytes)
    .split(/\r?\n/)
    .filter(Boolean)
    .map(campos);
  const [codigos, , alias, descripciones, unidades, frecuencias] = filas;
  if (
    !codigos ||
    !/^(CÓDIGO|NOMBRE) DE LA SERIE$/.test(codigos[0]!) ||
    CABECERA.some((nombre, i) => filas[i + 1]?.[0] !== nombre)
  )
    throw formato('cabecera del CSV');
  const ancho = codigos.length;
  if (filas.some((f) => f.length !== ancho)) throw formato('filas de distinto ancho');
  const pie = (nombre: string) => filas.find((f) => f[0] === nombre);
  const fuente = pie('FUENTE');
  const notas = pie('NOTAS');
  const periodos = filas.slice(6).filter((f) => f !== fuente && f !== notas);
  return codigos.slice(1).map((codigo, i) => {
    const col = i + 1;
    const frecuencia = frecuencias![col]!;
    const paso = PASO[frecuencia];
    if (!paso) throw formato(`frecuencia «${frecuencia}»`);
    const datos: Serie['datos'] = [];
    for (const fila of periodos) {
      const p = periodo(fila[0]!, paso);
      const v = valor(fila[col]!);
      // Antes del primer dato la serie aún no existía: esas filas no son periodos sin dato.
      if (p && (v !== null || datos.length)) datos.push({ ...p, valor: v });
      else if (!p && v !== null)
        throw formato(`dato de una serie ${frecuencia.toLowerCase()} en ${fila[0]}`);
    }
    // Lo mismo tras el último: una serie discontinuada o un periodo aún sin publicar. Los huecos
    // entre datos sí se quedan, como null.
    while (datos.at(-1)?.valor === null) datos.pop();
    return {
      codigo,
      alias: alias![col]!,
      descripcion: descripciones![col]!,
      unidades: unidades![col]!,
      frecuencia: frecuencia.toLowerCase(),
      fuente: fuente?.[col] || undefined,
      notas: notas?.[col]?.replace(/\s+/g, ' ').trim() || undefined,
      datos,
    };
  });
}

async function cuadro(fetchImpl: Fetch, id: string) {
  try {
    return leerCuadro(await (await get(fetchImpl, `${CSV}/${id}.csv`, 'text/csv')).arrayBuffer());
  } catch (error) {
    if (error instanceof SourceError && error.status === 404)
      throw new SourceError(`No hay ningún cuadro «${id}». Búscalo con buscar_cuadro.`, 404);
    throw error;
  }
}

// La serie empieza y acaba en un dato publicado (leerCuadro quita los periodos vacíos de los bordes).
const ultimo = (s: Serie) => {
  const d = s.datos.at(-1);
  return d ? { periodo: d.periodo, valor: d.valor } : null;
};

export async function verCuadro(fetchImpl: Fetch, id: string, q?: string) {
  const w = words(q);
  const series = (await cuadro(fetchImpl, id)).filter((s) =>
    matches(`${s.codigo} ${s.alias} ${s.descripcion}`, w),
  );
  return {
    cuadro: id,
    total: series.length,
    nota:
      series.length > MAX_SERIES
        ? `Solo las ${MAX_SERIES} primeras: afina con \`q\` para ver otras.`
        : undefined,
    series: series.slice(0, MAX_SERIES).map((s) => ({
      codigo: s.codigo,
      alias: s.alias,
      descripcion: s.descripcion,
      unidades: s.unidades,
      frecuencia: s.frecuencia,
      // null si la serie no tiene ningún dato publicado.
      ultimo: ultimo(s),
      notas: s.notas,
    })),
  };
}

export async function datosSerie(
  fetchImpl: Fetch,
  id: string,
  serie: string,
  limite: number,
  desde?: string,
  hasta?: string,
) {
  // Comparado como texto, «2020» ya va antes de «2020-01»; el año de `hasta` llega hasta diciembre.
  const final = hasta && (hasta.length === 4 ? `${hasta}-12` : hasta);
  if (desde && final && desde > final)
    throw new SourceError(`\`desde\` (${desde}) es posterior a \`hasta\` (${hasta}).`);
  const buscada = serie.toUpperCase();
  const series = await cuadro(fetchImpl, id);
  // El alias es único en el cuadro; el código no siempre: algún cuadro repite una serie.
  const porAlias = series.find((s) => s.alias.toUpperCase() === buscada);
  const porCodigo = series.filter((s) => s.codigo.toUpperCase() === buscada);
  if (!porAlias && porCodigo.length > 1)
    throw new SourceError(
      `El código «${serie}» está ${porCodigo.length} veces en el cuadro: pide la serie por su alias (${porCodigo.map((s) => s.alias).join(', ')}).`,
    );
  const s = porAlias ?? porCodigo[0];
  if (!s) throw new SourceError(`El cuadro «${id}» no tiene la serie «${serie}». Mira ver_cuadro.`);
  const [primero] = s.datos;
  if (!primero) throw new SourceError(`La serie «${serie}» no tiene ningún dato publicado.`);
  const enRango = s.datos.filter((d) => (!desde || d.fin >= desde) && (!final || d.fin <= final));
  if (!enRango.some((d) => d.valor !== null))
    throw new SourceError(
      `La serie no tiene datos en ese rango: los tiene de ${primero.periodo} a ${s.datos.at(-1)!.periodo}.`,
    );
  return {
    codigo: s.codigo,
    alias: s.alias,
    descripcion: s.descripcion,
    unidades: s.unidades,
    frecuencia: s.frecuencia,
    fuente: s.fuente,
    notas: s.notas,
    total: enRango.length,
    nota:
      enRango.length > limite
        ? `Solo los ${limite} periodos más recientes del rango: acota con \`desde\` y \`hasta\`.`
        : undefined,
    // Del más reciente al más antiguo, como el INE.
    datos: enRango
      .slice(-limite)
      .reverse()
      .map((d) => ({ periodo: d.periodo, valor: d.valor })),
  };
}

const id = z
  .string()
  .regex(/^be[0-9a-z]{2,8}$/i)
  .transform((s) => s.toLowerCase())
  .describe('Id del cuadro, de buscar_cuadro, como be1107.');
const mes = z
  .string()
  .regex(/^\d{4}(-(0[1-9]|1[0-2]))?$/)
  .optional();

export function createBancoEspanaMcp(fetchImpl: Fetch = fetch) {
  return server(
    { name: 'reforma-digital-banco-espana', title: 'Banco de España' },
    INSTRUCTIONS,
    (s) => {
      s.registerTool(
        'buscar_cuadro',
        {
          title: 'Buscar cuadro',
          description:
            'Los cuadros del Boletín Estadístico cuyo título, capítulo o apartado contiene las palabras de `q`, como «deuda PDE», «euribor» o «hipotecas».',
          inputSchema: z.object({ q: z.string().min(2).max(100) }),
          annotations: READ_ONLY_EXTERNAL,
        },
        ({ q }) => run(SOURCE, () => buscarCuadro(fetchImpl, q)),
      );
      s.registerTool(
        'ver_cuadro',
        {
          title: 'Ver un cuadro',
          description: `Las series de un cuadro (código, alias, descripción, unidades y frecuencia) con su último dato y su periodo. \`q\` filtra por palabras de la descripción. Como mucho ${MAX_SERIES} series.`,
          inputSchema: z.object({ cuadro: id, q: z.string().max(200).optional() }),
          annotations: READ_ONLY_EXTERNAL,
        },
        ({ cuadro, q }) => run(SOURCE, () => verCuadro(fetchImpl, cuadro, q)),
      );
      s.registerTool(
        'datos_serie',
        {
          title: 'Datos de una serie',
          description:
            'Los datos de una serie de un cuadro, del más reciente al más antiguo. `desde` y `hasta` (AAAA o AAAA-MM) dejan los periodos que terminan entre esas fechas.',
          inputSchema: z.object({
            cuadro: id,
            serie: z
              .string()
              .regex(/^[\w.#$%-]+$/)
              .max(80)
              .describe('Código (DTNPDE2010_P0000P_PS_APU) o alias (BE_11_7.1), de ver_cuadro.'),
            desde: mes.describe('Primer mes o año, como 2020 o 2020-01.'),
            hasta: mes.describe('Último mes o año, como 2025 o 2025-12.'),
            limite: z
              .number()
              .int()
              .min(1)
              .max(1000)
              .default(120)
              .describe('Cuántos periodos como mucho, los más recientes del rango.'),
          }),
          annotations: READ_ONLY_EXTERNAL,
        },
        ({ cuadro, serie, desde, hasta, limite }) =>
          run(SOURCE, () => datosSerie(fetchImpl, cuadro, serie, limite, desde, hasta)),
      );
    },
  );
}
