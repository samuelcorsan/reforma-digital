// Servidor MCP de CIMA (AEMPS): búsqueda de medicamentos por nombre o código ATC y ficha por
// número de registro. Solo metadatos y enlaces a los documentos oficiales: los PDF y el HTML no se
// descargan. La API devuelve hasta 200 resultados por página y acepta `pagina`; se expone el total
// y las páginas para no perder filas en búsquedas amplias.
import { z } from 'zod';
import { fold, READ_ONLY_EXTERNAL, run, server, SourceError, type Fetch } from './comun';

const BASE = 'https://cima.aemps.es/cima/rest/';
const FUENTE =
  'Fuente original: AEMPS (CIMA), cima.aemps.es. Información orientativa, no consejo médico: consulta siempre el prospecto y la ficha técnica oficiales.';

const INSTRUCCIONES = `El Centro de Información de Medicamentos de la AEMPS (CIMA) publica los medicamentos autorizados en España. Este servidor busca por nombre o código ATC y devuelve la ficha de cada medicamento con sus documentos oficiales.
- buscar_medicamentos admite nombre, código ATC o ambos, y pagina con \`pagina\` (200 resultados por página). La respuesta dice el total, la página y cuántas hay: si hay más, pide la siguiente.
- ver_medicamento consulta por número de registro (puede llevar letras o guiones) y devuelve principios activos, códigos ATC, forma farmacéutica, vías de administración, estado, comercialización, problemas de suministro y enlaces al prospecto y la ficha técnica.
- \`estado.revocado\` es la fecha de revocación y \`comercializado\` dice si el medicamento se comercializa; no son lo mismo: uno revocado puede no estar comercializado y viceversa.
- Cada respuesta lleva la fecha de última actualización que publica CIMA. La información es orientativa, no consejo médico: no sustituye al prospecto ni a la ficha técnica.
${FUENTE}`;

/** Los saltos de línea y demás controles no tienen sentido en un parámetro de búsqueda. */
const limpiar = (valor: string) =>
  valor
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const entradaBusqueda = z.object({
  nombre: z
    .string()
    .max(200)
    .transform(limpiar)
    .optional()
    .describe(
      'Nombre del medicamento o parte de él, por ejemplo «ibuprofeno». Opcional si se da atc.',
    ),
  atc: z
    .string()
    .max(20)
    .transform((valor) => limpiar(valor).toUpperCase())
    .optional()
    .describe('Código ATC, por ejemplo M01AE01. Opcional si se da nombre.'),
  pagina: z
    .number()
    .int()
    .min(1)
    .max(10_000)
    .default(1)
    .describe('Página de resultados, desde 1 (CIMA devuelve hasta 200 por página).'),
});

const entradaDetalle = z.object({
  nregistro: z
    .string()
    .max(32)
    .transform(limpiar)
    .refine((valor) => valor.length > 0, 'Introduce un número de registro de CIMA.')
    .describe(
      'Número de registro de CIMA, tal como sale en la búsqueda: dígitos, letras o guiones (por ejemplo 67939 o 20000836IP1).',
    ),
});

// CIMA publica autorizaciones anteriores a 1970 como timestamps negativos.
const marcaTiempo = z.number().int();
const estado = z.object({
  aut: marcaTiempo.optional(),
  rev: marcaTiempo.optional(),
  susp: marcaTiempo.optional(),
});

/** CIMA manda los documentos en `docs`: solo se aceptan enlaces HTTPS de su propio host. */
const enlace = z.string().transform((valor) => {
  const url = URL.parse(valor);
  if (
    !url ||
    url.protocol !== 'https:' ||
    url.hostname !== 'cima.aemps.es' ||
    url.port !== '' ||
    url.username !== '' ||
    url.password !== ''
  )
    return null;
  return url.toString();
});

const documento = z.object({
  tipo: z.number().int(),
  url: enlace,
  urlHtml: enlace.optional(),
  fecha: marcaTiempo.optional(),
});

const basico = z.object({
  nregistro: z.string().min(1).max(32),
  nombre: z.string(),
  labtitular: z.string(),
  labcomercializador: z.string(),
  cpresc: z.string(),
  receta: z.boolean(),
  generico: z.boolean(),
  conduc: z.boolean(),
  estado,
  comerc: z.boolean(),
  psum: z.boolean(),
  docs: z.array(documento),
});

const busquedaApi = z.object({
  totalFilas: z.number().int().nonnegative(),
  pagina: z.number().int().min(1),
  tamanioPagina: z.number().int().positive(),
  resultados: z.array(basico),
});

const detalleApi = basico.extend({
  principiosActivos: z.array(
    z.object({
      nombre: z.string(),
      cantidad: z.string().optional(),
      unidad: z.string().optional(),
    }),
  ),
  atcs: z.array(
    z.object({
      codigo: z.string(),
      nombre: z.string().optional(),
    }),
  ),
  formaFarmaceutica: z.object({ nombre: z.string() }),
  viasAdministracion: z.array(z.object({ nombre: z.string() })),
});

// Las respuestas de búsqueda pesan de 150 a 230 KB: guardarlas diez minutos evita repetir la
// misma llamada a CIMA cuando el asistente encadena preguntas.
const TTL = 10 * 60 * 1000;
type Cache = Map<string, { at: number; data: Promise<unknown> }>;
const ilegible = () =>
  new SourceError('CIMA respondió algo que no se puede leer. Prueba más tarde.');

async function descargar<T extends z.ZodType>(
  fetchImpl: Fetch,
  url: string,
  schema: T,
  ausente?: string,
): Promise<z.output<T>> {
  let response: Response;
  try {
    response = await fetchImpl(url, {
      headers: { Accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(20_000),
      cache: 'no-store',
    });
  } catch {
    throw new SourceError('CIMA no responde. Prueba más tarde.');
  }
  if (response.status === 204 && ausente) throw new SourceError(ausente, 204);
  if (response.status === 429)
    throw new SourceError('CIMA recibe demasiadas consultas. Prueba más tarde.', 429);
  if (!response.ok) throw new SourceError(`CIMA respondió ${response.status}.`, response.status);
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw ilegible();
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw ilegible();
  return parsed.data;
}

async function pedir<T extends z.ZodType>(
  fetchImpl: Fetch,
  cache: Cache,
  url: string,
  schema: T,
  ausente?: string,
): Promise<z.output<T>> {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < TTL) return hit.data as z.output<T>;
  const data = descargar(fetchImpl, url, schema, ausente);
  if (cache.size >= 500) cache.clear();
  cache.set(url, { at: Date.now(), data });
  data.catch(() => cache.delete(url));
  return data;
}

const iso = (ms: number) => new Date(ms).toISOString();
// CIMA manda las fechas de estado como medianoche de Madrid: en UTC caerían un día antes.
const madrid = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Madrid' });
const dia = (ms: number | undefined) => (ms === undefined ? null : madrid.format(new Date(ms)));

/** La fecha de actualización es la del documento más reciente; si CIMA no la da, no la inventa. */
function actualizacion(item: z.output<typeof basico>) {
  const fechas = item.docs
    .map((doc) => doc.fecha)
    .filter((fecha): fecha is number => fecha !== undefined);
  return fechas.length ? iso(Math.max(...fechas)) : null;
}

function documentos(docs: z.output<typeof documento>[]) {
  // Si CIMA repite el tipo, vale el primer enlace saneado: uno inválido no tapa al oficial.
  const deTipo = (tipo: number) =>
    docs.find((doc) => doc.tipo === tipo && doc.url !== null) ??
    docs.find((doc) => doc.tipo === tipo);
  const doc = (encontrado: z.output<typeof documento> | undefined) =>
    encontrado && {
      pdf: encontrado.url,
      html: encontrado.urlHtml ?? null,
      fecha: encontrado.fecha === undefined ? null : iso(encontrado.fecha),
    };
  return { ficha_tecnica: doc(deTipo(1)), prospecto: doc(deTipo(2)) };
}

function resumen(item: z.output<typeof basico>) {
  return {
    nregistro: item.nregistro,
    nombre: item.nombre,
    laboratorio_titular: item.labtitular,
    laboratorio_comercializador: item.labcomercializador,
    condicion_prescripcion: item.cpresc,
    receta: item.receta,
    generico: item.generico,
    advertencia_conduccion: item.conduc,
    estado: {
      autorizado: dia(item.estado.aut),
      revocado: dia(item.estado.rev),
      suspendido: dia(item.estado.susp),
    },
    comercializado: item.comerc,
    problemas_suministro: item.psum,
    fecha_actualizacion: actualizacion(item),
    documentos: documentos(item.docs),
  };
}

export function createCimaMcp(fetchImpl: Fetch = fetch) {
  const cache: Cache = new Map();

  async function buscar(args: z.infer<typeof entradaBusqueda>) {
    const { nombre, atc, pagina } = entradaBusqueda.parse(args);
    if (fold(nombre ?? '') === '' && fold(atc ?? '') === '')
      throw new SourceError('Indica al menos un filtro: nombre del medicamento o código ATC.');
    if (atc && !/^[A-Z]\d{2}[A-Z]{0,2}(?:\d{2})?$/.test(atc))
      throw new SourceError('El código ATC no es válido (por ejemplo M01AE01).');
    const query = new URLSearchParams();
    if (nombre) query.set('nombre', nombre);
    if (atc) query.set('atc', atc);
    if (pagina > 1) query.set('pagina', String(pagina));
    const url = `${BASE}medicamentos?${query}`;
    const { totalFilas, pagina: paginaApi, tamanioPagina, resultados } = await pedir(
      fetchImpl,
      cache,
      url,
      busquedaApi,
    );
    const filas = resultados.map(resumen);
    const paginas = Math.ceil(totalFilas / tamanioPagina);
    const hay_mas = paginaApi < paginas;
    const fechas = filas
      .map((fila) => fila.fecha_actualizacion)
      .filter((fecha): fecha is string => fecha !== null);
    const aviso = hay_mas
      ? `CIMA devuelve hasta ${tamanioPagina} resultados por página. Hay ${totalFilas} en ${paginas} páginas: pide la página ${paginaApi + 1} con «pagina».`
      : paginaApi > paginas && totalFilas > 0
        ? `La página ${paginaApi} no existe: esta búsqueda tiene ${paginas} ${paginas === 1 ? 'página' : 'páginas'}.`
        : undefined;
    return {
      filtros: { nombre: nombre || null, atc: atc || null },
      total: totalFilas,
      pagina: paginaApi,
      paginas,
      devueltos: resultados.length,
      hay_mas,
      fecha_actualizacion: fechas.length ? fechas.sort().at(-1) : null,
      aviso,
      resultados: filas,
    };
  }

  async function ver(args: z.infer<typeof entradaDetalle>) {
    const { nregistro } = entradaDetalle.parse(args);
    const query = new URLSearchParams({ nregistro });
    const url = `${BASE}medicamento?${query}`;
    const item = await pedir(
      fetchImpl,
      cache,
      url,
      detalleApi,
      'No se ha encontrado ese número de registro.',
    );
    if (item.nregistro !== nregistro)
      throw new SourceError('El registro recibido no coincide con el solicitado.');
    return {
      ...resumen(item),
      principios_activos: item.principiosActivos.map((activo) => ({
        nombre: activo.nombre,
        cantidad: activo.cantidad ?? null,
        unidad: activo.unidad ?? null,
      })),
      atcs: item.atcs.map((atc) => ({ codigo: atc.codigo, nombre: atc.nombre ?? null })),
      forma_farmaceutica: item.formaFarmaceutica.nombre,
      vias_administracion: item.viasAdministracion.map((via) => via.nombre),
    };
  }

  return server({ name: 'reforma-digital-cima', title: 'CIMA (AEMPS)' }, INSTRUCCIONES, (s) => {
    s.registerTool(
      'buscar_medicamentos',
      {
        title: 'Buscar medicamentos en CIMA',
        description:
          'Medicamentos autorizados en España por nombre o código ATC (al menos uno), 200 por página. Devuelve laboratorio, condición de prescripción, receta, genérico, advertencia de conducción, estado (autorizado, revocado, suspendido), comercializado, problemas de suministro, fecha de actualización y enlaces al prospecto y la ficha técnica. La respuesta dice el total y las páginas: usa `pagina` para ver las siguientes.',
        inputSchema: entradaBusqueda,
        annotations: READ_ONLY_EXTERNAL,
      },
      (args) => run(FUENTE, () => buscar(args)),
    );
    s.registerTool(
      'ver_medicamento',
      {
        title: 'Ver un medicamento de CIMA',
        description:
          'Ficha de un medicamento por su número de registro (dígitos, letras o guiones): principios activos, códigos ATC, forma farmacéutica, vías de administración, estado, comercialización, problemas de suministro y enlaces a los documentos oficiales. Información orientativa, no consejo médico.',
        inputSchema: entradaDetalle,
        annotations: READ_ONLY_EXTERNAL,
      },
      (args) => run(FUENTE, () => ver(args)),
    );
  });
}
