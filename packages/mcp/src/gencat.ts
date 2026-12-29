// Servidor MCP de los trámites de la Generalitat de Catalunya: el catálogo de la Sede electrónica
// publicado como datos abiertos (Socrata, sin clave), con una fila por trámite, idioma, modalidad,
// paso y enlace. La fuente dice que se actualiza cada día, pero en diciembre de 2026 pasó casi dos
// semanas sin hacerlo: cada respuesta lleva la fecha de los datos. La fecha de inicio de los plazos
// sale a menudo un día antes de la que dice el texto oficial («Del 7 al 28 de septiembre» llega como
// 6 de septiembre), y no siempre: aquí nunca se da como exacta.
import { z } from 'zod';
import {
  decode,
  fold,
  get,
  READ_ONLY_EXTERNAL,
  run,
  server,
  SourceError,
  type Fetch,
} from './comun';

const API = 'https://analisi.transparenciacatalunya.cat/resource/mpt8-vn6c.json';
const SOURCE =
  'Fuente: Generalitat de Catalunya, catálogo de trámites de la Sede electrónica (datos abiertos, analisi.transparenciacatalunya.cat).';
// El catálogo entero tiene unas 33.000 filas: llegar al límite es que la respuesta está cortada.
const MAX_FILAS = 50_000;
// Hay requisitos y documentación de más de 20.000 caracteres: el resto se lee en la ficha oficial.
const MAX_TEXTO = 4000;

const INSTRUCTIONS = `Los trámites de la Generalitat de Catalunya (unos 2.400): ayudas, becas, carnés, licencias, registros, oposiciones, autorizaciones… con sus requisitos, documentación, tasas, plazos, pasos y canales, tal como los publica su Sede electrónica.
- buscar_tramite encuentra el trámite; ver_tramite da su ficha. Un trámite tiene modalidades (solicitar, renovar, justificar, recurrir…), cada una con sus requisitos y plazos: si hay varias, ver_tramite las lista y se pide una por su nombre.
- El plazo que vale es el texto oficial (campo «plazo»). Las fechas de cada paso ayudan a saber si está abierto, pero la de apertura puede ser el día indicado o el siguiente. Si el texto y las fechas no cuadran, dilo y remite a la ficha oficial. Un trámite sin fechas no está cerrado: muchos se pueden pedir todo el año.
- Con solo_abiertos, buscar_tramite deja fuera los plazos de justificar, aportar documentación o recurrir. En ver_tramite salen todos: mira de qué modalidad y paso es cada uno.
- Una modalidad con sin_titulo es una fase que la fuente no nombra: no digas de qué son sus plazos y remite a la ficha oficial.
- No digas a nadie que tiene derecho a una ayuda: da los requisitos publicados y el enlace a la ficha. Este servidor no presenta solicitudes ni consulta expedientes.
- catalogo_actualizado es el día de los datos, que puede no ser hoy. Si hay «aviso», dilo siempre que hables de plazos o de qué se puede pedir.
- No están los trámites del Estado (DNI, NIE, permiso de conducir, pensiones, paro, renta) y apenas los de los ayuntamientos (padrón, obras).
- Las fichas en castellano pueden traer partes en catalán, y algunos trámites solo están en catalán (solo_en_catalan).
${SOURCE}`;

const texto = z.string().optional();
const enlace = z.object({ url: texto }).optional();

const ilegible = () =>
  new SourceError('El catálogo de trámites no tiene el formato esperado. Prueba más tarde.');

async function filas<T>(fetchImpl: Fetch, fila: z.ZodType<T>, params: Record<string, string>) {
  const query = new URLSearchParams({ ...params, $limit: String(MAX_FILAS) });
  const response = await get(fetchImpl, `${API}?${query}`);
  const rows = z.array(fila).safeParse(await response.json());
  if (!rows.success || rows.data.length === MAX_FILAS) throw ilegible();
  // Sin la cabecera queda NaN: la fecha no se sabe.
  return { rows: rows.data, modificado: Date.parse(response.headers.get('last-modified') ?? '') };
}

function agrupar<T>(items: T[], clave: (item: T) => string) {
  const grupos = new Map<string, T[]>();
  for (const item of items) {
    const grupo = grupos.get(clave(item));
    if (grupo) grupo.push(item);
    else grupos.set(clave(item), [item]);
  }
  return grupos;
}

const madrid = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Madrid' });

const MAX_ATRASO = 3 * 24 * 60 * 60 * 1000;
/** De cuándo son los datos, con un aviso si no son recientes. De varias consultas, la más antigua. */
function frescura(...modificados: number[]) {
  const modificado = Math.min(...modificados);
  const riesgo =
    'Pueden faltar convocatorias nuevas y haber cambiado plazos: compruébalo en la Sede electrónica.';
  if (Number.isNaN(modificado))
    return {
      catalogo_actualizado: 'La fuente no indica la fecha.',
      aviso: `No se sabe de cuándo es el catálogo. ${riesgo}`,
    };
  const dia = madrid.format(modificado);
  return {
    catalogo_actualizado: dia,
    aviso:
      Date.now() - modificado > MAX_ATRASO
        ? `Los datos del catálogo son del ${dia}, no de hoy. ${riesgo}`
        : undefined,
  };
}

// Las fechas se comparan como texto: con otro formato saldrían estados falsos.
const fecha = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T/)
  .transform((f) => f.slice(0, 10))
  .optional();
const plazos = {
  pas_termini1_inici: fecha,
  pas_termini1_fi: fecha,
  pas_termini2_inici: fecha,
  pas_termini2_fi: fecha,
  pas_termini3_inici: fecha,
  pas_termini3_fi: fecha,
  pas_termini4_inici: fecha,
  pas_termini4_fi: fecha,
};
type FilaPlazos = z.infer<z.ZodObject<typeof plazos>>;

/** Los plazos de un paso y su estado hoy en Madrid, según sus fechas: manda el texto oficial. */
function leerPlazos(f: FilaPlazos) {
  const hoy = madrid.format(new Date());
  const estado = (inicio?: string, cierra?: string) => {
    if (cierra && cierra < hoy) return 'cerrado';
    if (!inicio) return 'apertura_desconocida';
    if (inicio < hoy) return 'abierto';
    return inicio === hoy ? 'abre_hoy_o_manana' : 'aun_no_abierto';
  };
  return [
    [f.pas_termini1_inici, f.pas_termini1_fi],
    [f.pas_termini2_inici, f.pas_termini2_fi],
    [f.pas_termini3_inici, f.pas_termini3_fi],
    [f.pas_termini4_inici, f.pas_termini4_fi],
  ]
    .filter(([inicio, cierra]) => inicio ?? cierra)
    .map(([inicio, cierra]) => ({
      segun_fechas: estado(inicio, cierra),
      abre: inicio && `${inicio} o el día siguiente`,
      cierra,
    }));
}

const filaIndice = z.object({
  id: z.string(),
  idioma: z.string(),
  t_tol: z.string(),
  que_es: z.string(),
  tipus: z.string(),
  perfils: z.string(),
  categories: z.string(),
  organisme_promotor_nom: z.string(),
  urls: z.object({ url: z.string() }),
});

// Palabras que no distinguen un trámite de otro, en castellano y en catalán.
const VACIAS = new Set(
  'a al amb con como com d de del dels el els en es i l la las les lo los o para per pel por que s se si sin su un una y'.split(
    ' ',
  ),
);
/** Las palabras de un texto sin tildes, plural ni vocal final: «ayudas» y «ayuda» son la misma. */
const raices = (text: string) =>
  new Set(
    fold(text.replaceAll('·', ''))
      .split(/[^\p{L}\p{N}]+/u)
      .filter((w) => w && !VACIAS.has(w))
      .map((w) => (w.length > 3 ? w.replace(/s$/, '').replace(/(?<=...)[aeo]$/, '') : w)),
  );

async function cargarIndice(fetchImpl: Fetch) {
  const campos = Object.keys(filaIndice.shape).join(',');
  const { rows, modificado } = await filas(fetchImpl, filaIndice, {
    $select: campos,
    $where: "idioma in('es','ca')",
    $group: campos,
  });
  // Un catálogo vacío es que la fuente ha cambiado, no que no haya trámites.
  if (!rows.length) throw ilegible();
  const porId = agrupar(rows, (f) => f.id);
  const tramites = [...porId.values()].map((idiomas) => {
    const f = idiomas.find((x) => x.idioma === 'es') ?? idiomas[0]!;
    // Se busca en los dos idiomas, se muestre el que se muestre.
    return {
      titulo: raices(idiomas.map((x) => x.t_tol).join(' ')),
      resto: raices(
        idiomas.map((x) => `${x.que_es} ${x.tipus} ${x.perfils} ${x.categories}`).join(' '),
      ),
      ficha: {
        id: f.id,
        nombre: decode(f.t_tol),
        solo_en_catalan: f.idioma === 'ca' ? true : undefined,
        tipo: f.tipus,
        dirigido_a: f.perfils.split('|'),
        organismo: f.organisme_promotor_nom,
        url: f.urls.url,
      },
    };
  });
  const frecuencia = new Map<string, number>();
  for (const t of tramites)
    for (const w of new Set([...t.titulo, ...t.resto]))
      frecuencia.set(w, (frecuencia.get(w) ?? 0) + 1);
  return { tramites, frecuencia, modificado };
}

// El índice es una petición de unos 2 s y el catálogo no cambia cada hora: vale una hora.
const TTL = 60 * 60 * 1000;
const indices = new WeakMap<Fetch, { at: number; data: ReturnType<typeof cargarIndice> }>();
function indice(fetchImpl: Fetch) {
  const hit = indices.get(fetchImpl);
  if (hit && Date.now() - hit.at < TTL) return hit.data;
  const data = cargarIndice(fetchImpl);
  indices.set(fetchImpl, { at: Date.now(), data });
  data.catch(() => indices.delete(fetchImpl));
  return data;
}

const filaPlazo = z.object({
  id: z.string(),
  idioma: z.string(),
  modalitat_titol: texto,
  modalitat_terminis: texto,
  pas_titol: texto,
  ...plazos,
});

// Lo que se hace después de pedir algo: justificar, aportar documentación, recurrir… Son la mayoría
// de los plazos abiertos y taparían las ayudas que aún se pueden pedir.
const POSTERIOR =
  /justific|aport|adjunt|alleg|alega|desist|renunci|recurs|recorr|recurr|reclam|\bpag|esmen|subsan|respuesta|resposta|recib|rebre|consult/;

/** Los plazos de solicitud abiertos hoy, por trámite. Los que no publican fechas no salen. */
async function abiertos(fetchImpl: Fetch) {
  const campos = Object.keys(filaPlazo.shape).join(',');
  const { rows, modificado } = await filas(fetchImpl, filaPlazo, {
    $select: campos,
    $where: `idioma in('es','ca') and pas_termini1_inici is not null`,
    $group: campos,
  });
  if (!rows.length) throw ilegible();
  const deSolicitud = rows.filter(
    (f) =>
      // Sin ningún título no se sabe de qué es el plazo.
      (f.modalitat_titol ?? f.pas_titol) &&
      !POSTERIOR.test(fold(`${f.modalitat_titol ?? ''} ${f.pas_titol ?? ''}`).replaceAll('·', '')),
  );
  const abiertas = deSolicitud.flatMap((f) =>
    leerPlazos(f)
      .filter((p) => p.segun_fechas === 'abierto' && p.cierra)
      .map((p) => ({
        clave: `${f.id} ${f.idioma}`,
        datos: {
          modalidad: f.modalitat_titol,
          paso: f.pas_titol,
          cierra: p.cierra,
          plazo: recortar(f.modalitat_terminis, 300),
        },
      })),
  );
  return { porClave: agrupar(abiertas, (a) => a.clave), modificado };
}

export async function buscarTramite(
  fetchImpl: Fetch,
  q: string,
  soloAbiertos: boolean,
  limite: number,
) {
  const buscadas = [...raices(q)];
  if (!buscadas.length) throw new SourceError(`«${q}» no tiene ninguna palabra que buscar.`);
  const [{ tramites, frecuencia, modificado }, plazosAbiertos] = await Promise.all([
    indice(fetchImpl),
    soloAbiertos ? abiertos(fetchImpl) : undefined,
  ]);
  // Una palabra rara («pesca») pesa más que una común («solicitud»), y más aún en el título.
  const peso = (w: string) => Math.log(1 + tramites.length / (frecuencia.get(w) ?? 1));
  const encontrados = tramites
    .map((t) => {
      const halladas = buscadas.filter((w) => t.titulo.has(w) || t.resto.has(w));
      return {
        ficha: t.ficha,
        completo: halladas.length === buscadas.length,
        puntos: halladas.reduce((n, w) => n + peso(w) * (t.titulo.has(w) ? 3 : 1), 0),
        plazos_abiertos: plazosAbiertos?.porClave
          .get(`${t.ficha.id} ${t.ficha.solo_en_catalan ? 'ca' : 'es'}`)
          ?.map((a) => a.datos),
      };
    })
    .filter((t) => t.puntos > 0 && (!soloAbiertos || (t.completo && t.plazos_abiertos)))
    .sort((a, b) => Number(b.completo) - Number(a.completo) || b.puntos - a.puntos);
  return {
    ...frescura(modificado, ...(plazosAbiertos ? [plazosAbiertos.modificado] : [])),
    nota: soloAbiertos
      ? 'Abiertos según las fechas publicadas. El plazo que vale es el texto oficial («plazo»): si no cuadran, dilo. No salen los trámites sin fechas o sin fecha de cierre, y alguno puede estar abierto: búscalos sin solo_abiertos.'
      : undefined,
    total_con_todas_las_palabras: encontrados.filter((t) => t.completo).length,
    tramites: encontrados.slice(0, limite).map((t) => ({
      ...t.ficha,
      coincidencia_parcial: t.completo ? undefined : true,
      plazos_abiertos: t.plazos_abiertos,
    })),
  };
}

const filaFicha = z.object({
  t_tol: z.string(),
  que_es: z.string(),
  a_qui_va_dirigit: texto,
  tipus: z.string(),
  organisme_promotor_nom: z.string(),
  organisme_promotor_departament_1: texto,
  urls: z.object({ url: z.string() }),
  modalitat_titol: texto,
  modalitat_terminis: texto,
  modalitat_taxes: texto,
  modalitat_requisits: texto,
  modalitat_documentacio: texto,
  modalitat_altres_informacions_1: texto,
  pas_id: texto,
  pas_titol: texto,
  pas_descripcio: texto,
  pas_avis: texto,
  ...plazos,
  canal_internet_descripcio: texto,
  canal_internet_platcorp_nom: texto,
  canal_internet_platcorp_url: texto,
  canal_internet_platdep_titol: texto,
  canal_internet_platdep_url: texto,
  canal_presencial_descripcio: texto,
  canal_presencial_avis: texto,
  canal_presencial_formulari: texto,
  canal_presencial_formulari_2: enlace,
  canal_telefonic_descripcio: texto,
  canal_telefonic_avis: texto,
  canal_videoatencio_descripcio: texto,
  canal_videoatencio_avis: texto,
  canal_videoatencio_formulari_titol: texto,
  canal_videoatencio_formulari_url: enlace,
  canal_correu_electronic: texto,
  canal_correu_electronic_avis: texto,
  canal_correu_postal_descripcio: texto,
  canal_correu_postal_avis: texto,
  canal_movil_descripcio: texto,
});
type Fila = z.infer<typeof filaFicha>;

function recortar(text: string | undefined, max = MAX_TEXTO) {
  if (!text) return undefined;
  const t = decode(text).replace(/\s+/g, ' ').trim();
  return t.length > max ? `${t.slice(0, max)}… [recortado: sigue en la ficha oficial]` : t;
}

type Enlace = [nombre: string | undefined, url: string | undefined];
/** Un canal con su texto y sus enlaces sin repetir, o nada si el paso no lo tiene. */
function canal(partes: (string | undefined)[], enlaces: Enlace[] = []) {
  const conUrl = enlaces.filter(([, url]) => url);
  const unicos = new Map(conUrl.map(([nombre, url]) => [`${nombre} ${url}`, { nombre, url }]));
  const texto = recortar(partes.filter(Boolean).join(' '));
  return texto || unicos.size ? { texto, enlaces: [...unicos.values()] } : undefined;
}

/** Un paso con sus canales. Sus filas de más solo añaden otro enlace u otro plazo. */
function paso(rows: Fila[]) {
  const f = rows[0]!;
  return {
    titulo: f.pas_titol,
    descripcion: recortar(f.pas_descripcio),
    aviso: recortar(f.pas_avis),
    plazos: rows.flatMap(leerPlazos),
    canales: {
      internet: canal(
        [f.canal_internet_descripcio],
        rows.flatMap((r): Enlace[] => [
          [r.canal_internet_platcorp_nom, r.canal_internet_platcorp_url],
          [r.canal_internet_platdep_titol, r.canal_internet_platdep_url],
        ]),
      ),
      presencial: canal(
        [f.canal_presencial_descripcio, f.canal_presencial_avis],
        rows.map((r) => [r.canal_presencial_formulari, r.canal_presencial_formulari_2?.url]),
      ),
      telefono: canal([f.canal_telefonic_descripcio, f.canal_telefonic_avis]),
      videoatencion: canal(
        [f.canal_videoatencio_descripcio, f.canal_videoatencio_avis],
        rows.map((r) => [
          r.canal_videoatencio_formulari_titol,
          r.canal_videoatencio_formulari_url?.url,
        ]),
      ),
      correo_electronico: canal([f.canal_correu_electronic, f.canal_correu_electronic_avis]),
      correo_postal: canal([f.canal_correu_postal_descripcio, f.canal_correu_postal_avis]),
      movil: canal([f.canal_movil_descripcio]),
    },
  };
}

/**
 * Las filas de cada modalidad. Alguna ficha repite el nombre con otros requisitos (la convocatoria
 * del año anterior): son dos, y se dan las dos. Otras no traen título (los procesos selectivos con
 * sus fases), y ahí empieza otra cuando los pasos vuelven atrás.
 */
function porModalidad(rows: Fila[]) {
  let fase = 0;
  const conClave = rows.map((fila, i) => {
    const anterior = rows[i - 1];
    if (anterior?.modalitat_titol || Number(fila.pas_id) < Number(anterior?.pas_id)) fase++;
    const nombre = fila.modalitat_titol ?? fase;
    return { fila, clave: [nombre, fila.modalitat_requisits, fila.modalitat_terminis].join('\n') };
  });
  return [...agrupar(conClave, (c) => c.clave).values()].map((g) => g.map((c) => c.fila));
}

export async function verTramite(
  fetchImpl: Fetch,
  id: string,
  idioma: 'es' | 'ca',
  modalidad?: string,
) {
  const pedir = (lengua: string) =>
    filas(fetchImpl, filaFicha, {
      $select: Object.keys(filaFicha.shape).join(','),
      $where: `id='${id}' and idioma='${lengua}'`,
      $order: ':id',
    });
  let { rows, modificado } = await pedir(idioma);
  const soloCatalan = !rows.length && idioma === 'es';
  if (soloCatalan) ({ rows, modificado } = await pedir('ca'));
  const f = rows[0];
  if (!f)
    throw new SourceError(`No hay ningún trámite con el id ${id}. Búscalo con buscar_tramite.`);

  const modalidades = porModalidad(rows).map((suyas) => ({
    nombre: decode(suyas[0]!.modalitat_titol ?? f.t_tol),
    sin_titulo: suyas[0]!.modalitat_titol ? undefined : true,
    m: suyas[0]!,
    filas: suyas,
  }));
  const elegidas = modalidad
    ? modalidades.filter((x) => fold(x.nombre) === fold(modalidad))
    : modalidades.length === 1
      ? modalidades
      : [];
  if (modalidad && !elegidas.length)
    throw new SourceError(
      `El trámite ${id} no tiene la modalidad «${modalidad}». Tiene: ${modalidades.map((x) => `«${x.nombre}»`).join(', ')}.`,
    );
  return {
    ...frescura(modificado),
    id,
    nombre: decode(f.t_tol),
    solo_en_catalan: soloCatalan ? true : undefined,
    url: f.urls.url,
    tipo: f.tipus,
    organismo: f.organisme_promotor_nom,
    departamento: f.organisme_promotor_departament_1,
    que_es: recortar(f.que_es),
    a_quien_va_dirigido: recortar(f.a_qui_va_dirigit),
    // Sin elegir una, la lista con lo justo para elegir: hay trámites con más de 20 modalidades.
    modalidades: elegidas.length
      ? elegidas.map(({ nombre, sin_titulo, m, filas: suyas }) => ({
          nombre,
          sin_titulo,
          plazo: recortar(m.modalitat_terminis),
          tasas: recortar(m.modalitat_taxes),
          requisitos: recortar(m.modalitat_requisits),
          documentacion: recortar(m.modalitat_documentacio),
          otra_informacion: recortar(m.modalitat_altres_informacions_1),
          pasos: [
            ...agrupar(
              suyas.filter((r) => r.pas_id),
              (r) => r.pas_id!,
            ),
          ]
            .sort(([a], [b]) => Number(a) - Number(b))
            .map(([, r]) => paso(r)),
        }))
      : modalidades.map(({ nombre, sin_titulo, m }) => ({
          nombre,
          sin_titulo,
          plazo: recortar(m.modalitat_terminis, 300),
        })),
    nota: elegidas.length
      ? undefined
      : 'Pide una modalidad por su nombre para ver sus requisitos, documentación, tasas y pasos.',
  };
}

export function createGencatMcp(fetchImpl: Fetch = fetch) {
  return server(
    { name: 'reforma-digital-gencat', title: 'Trámites de la Generalitat de Catalunya' },
    INSTRUCTIONS,
    (s) => {
      s.registerTool(
        'buscar_tramite',
        {
          title: 'Buscar trámite',
          description:
            'Los trámites de la Generalitat de Catalunya que más se parecen a `q`, por su título, descripción, tema y destinatarios, en castellano o en catalán. Usa de una a cuatro palabras del trámite («familia numerosa», «licencia pesca»), no la frase entera. Con `solo_abiertos`, solo los que tienen todas las palabras y publican un plazo de solicitud abierto hoy («ayudas autónomos»).',
          inputSchema: z.object({
            q: z.string().trim().min(2).max(100),
            solo_abiertos: z
              .boolean()
              .default(false)
              .describe(
                'Solo trámites con un plazo de solicitud abierto hoy y con fecha de cierre. Deja fuera los que se pueden pedir todo el año y los que no publican fechas.',
              ),
            limite: z.number().int().min(1).max(30).default(10),
          }),
          annotations: READ_ONLY_EXTERNAL,
        },
        ({ q, solo_abiertos, limite }) =>
          run(SOURCE, () => buscarTramite(fetchImpl, q, solo_abiertos, limite)),
      );
      s.registerTool(
        'ver_tramite',
        {
          title: 'Ver un trámite',
          description:
            'La ficha de un trámite: qué es, a quién va dirigido y sus modalidades. Con `modalidad` (o si solo hay una), sus requisitos, documentación, tasas, plazo y pasos, con los canales y enlaces de cada paso.',
          inputSchema: z.object({
            id: z.string().regex(/^\d+$/).describe('Id del trámite, de buscar_tramite, como 8624.'),
            modalidad: z
              .string()
              .trim()
              .min(1)
              .max(300)
              .optional()
              .describe('Nombre de la modalidad, tal como lo da esta herramienta en ese idioma.'),
            idioma: z.enum(['es', 'ca']).default('es').describe('Idioma de la ficha.'),
          }),
          annotations: READ_ONLY_EXTERNAL,
        },
        ({ id, modalidad, idioma }) =>
          run(SOURCE, () => verTramite(fetchImpl, id, idioma, modalidad)),
      );
    },
  );
}
