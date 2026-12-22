// Parseo de las respuestas JSON del BOE y del DOGV: port de internal/source/boe/parse.go y
// internal/source/dogv/parse.go de alicante-cli (https://github.com/aam9063/alicante-cli,
// MIT, v0.2.0, commit d94f25c). Una respuesta con otra forma, un JSON truncado o unos bytes
// que no son UTF-8 lanzan un error de «la web del Ayuntamiento ha cambiado»; nunca se sirve
// una lista parcial como completa.
import { SourceError } from '@reforma-digital/mcp/comun';
import { fechaValida } from './validacion';

export const MENSAJE_CAMBIADO_BOE =
  'La web del Ayuntamiento ha cambiado: la API del BOE ya no responde como antes.';
export const MENSAJE_CAMBIADO_DOGV =
  'La web del Ayuntamiento ha cambiado: la API del DOGV ya no responde como antes.';

export type ItemBoe = {
  id: string;
  titulo: string;
  seccion: string;
  epigrafe: string;
  departamento: string;
  codigoDepartamento: string;
  url: string;
  urlPdf: string;
};

export type DiaBoe = {
  fecha: string;
  numero: string;
  items: ItemBoe[];
};

type ItemDogv = {
  id: string;
  titulo: string;
  organismo: string;
  tipo: string;
};

export type DiaDogv =
  | { noPublicacion: true; fecha: null; numero: null; items: ItemDogv[] }
  | { noPublicacion: false; fecha: string; numero: string; items: ItemDogv[] };

type Apoyo = Record<string, unknown>;

const esObjeto = (valor: unknown): valor is Apoyo =>
  typeof valor === 'object' && valor !== null && !Array.isArray(valor);

const esLista = (valor: unknown): valor is unknown[] => Array.isArray(valor);

// Un campo de texto ausente o null es la cadena vacía que Go deja; otro tipo es una forma que
// la API no documenta.
function texto(objeto: Apoyo, campo: string, roto: () => SourceError): string {
  const valor = objeto[campo];
  if (valor === undefined || valor === null) return '';
  if (typeof valor !== 'string') throw roto();
  return valor;
}

function objetoOpcional(objeto: Apoyo, campo: string, roto: () => SourceError): Apoyo | null {
  const valor = objeto[campo];
  if (valor === undefined || valor === null) return null;
  if (!esObjeto(valor)) throw roto();
  return valor;
}

function entero(objeto: Apoyo, campo: string, roto: () => SourceError): number | null {
  const valor = objeto[campo];
  if (valor === undefined || valor === null) return null;
  if (typeof valor !== 'number' || !Number.isInteger(valor)) throw roto();
  return valor;
}

// La API sirve una lista o un objeto único, como rawList de Go; una clave ausente o null es
// una lista vacía (hay secciones sin departamentos).
function lista(objeto: Apoyo, campo: string, roto: () => SourceError): unknown[] {
  const valor = objeto[campo];
  if (valor === undefined || valor === null) return [];
  if (esLista(valor)) return valor;
  if (esObjeto(valor)) return [valor];
  throw roto();
}

function codigoEstado(raiz: Apoyo, roto: () => SourceError): string {
  const status = raiz['status'];
  if (status === undefined || status === null) return '';
  if (!esObjeto(status)) throw roto();
  const code = status['code'];
  if (code === undefined || code === null) return '';
  if (typeof code !== 'string') throw roto();
  return code;
}

function normalizarDiaBoe(textoFecha: string): string | null {
  const match = /^(\d{4})(\d{2})(\d{2})$/.exec(textoFecha.trim());
  if (match === null) return null;
  const fecha = `${match[1] ?? ''}-${match[2] ?? ''}-${match[3] ?? ''}`;
  return fechaValida(fecha) === null ? null : fecha;
}

function normalizarDiaDogv(textoFecha: string): string | null {
  const match = /^(\d{2})-(\d{2})-(\d{4})$/.exec(textoFecha.trim());
  if (match === null) return null;
  const fecha = `${match[3] ?? ''}-${match[2] ?? ''}-${match[1] ?? ''}`;
  return fechaValida(fecha) === null ? null : fecha;
}

// Lee el sumario de un día del BOE: status 200, publicación BOE, fecha AAAAMMDD, diario,
// secciones, departamentos, epígrafes e items (con la forma de lista o de objeto único).
export function parsearSumarioBoe(bytes: Uint8Array): DiaBoe {
  const roto = () => new SourceError(MENSAJE_CAMBIADO_BOE);
  let crudo: unknown;
  try {
    crudo = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    throw roto();
  }
  if (!esObjeto(crudo)) throw roto();
  if (codigoEstado(crudo, roto) !== '200') throw roto();
  const data = objetoOpcional(crudo, 'data', roto);
  if (data === null) throw roto();
  const sumario = objetoOpcional(data, 'sumario', roto);
  if (sumario === null) throw roto();
  const metadatos = objetoOpcional(sumario, 'metadatos', roto);
  if (metadatos === null) throw roto();
  if (texto(metadatos, 'publicacion', roto) !== 'BOE') throw roto();
  const fecha = normalizarDiaBoe(texto(metadatos, 'fecha_publicacion', roto));
  if (fecha === null) throw roto();
  const diarios = lista(sumario, 'diario', roto);
  if (diarios.length === 0) throw roto();

  let numero = '';
  const items: ItemBoe[] = [];
  for (const elementoDiario of diarios) {
    if (!esObjeto(elementoDiario)) throw roto();
    if (numero === '') numero = texto(elementoDiario, 'numero', roto).trim();
    for (const elementoSeccion of lista(elementoDiario, 'seccion', roto)) {
      if (!esObjeto(elementoSeccion)) throw roto();
      const nombreSeccion = texto(elementoSeccion, 'nombre', roto);
      for (const elementoDepartamento of lista(elementoSeccion, 'departamento', roto)) {
        if (!esObjeto(elementoDepartamento)) throw roto();
        const codigoDepartamento = texto(elementoDepartamento, 'codigo', roto);
        const nombreDepartamento = texto(elementoDepartamento, 'nombre', roto);
        for (const elementoEpigrafe of lista(elementoDepartamento, 'epigrafe', roto)) {
          if (!esObjeto(elementoEpigrafe)) throw roto();
          const nombreEpigrafe = texto(elementoEpigrafe, 'nombre', roto);
          for (const elementoItem of lista(elementoEpigrafe, 'item', roto)) {
            if (!esObjeto(elementoItem)) throw roto();
            const id = texto(elementoItem, 'identificador', roto).trim();
            if (id === '') throw roto();
            const titulo = texto(elementoItem, 'titulo', roto).trim();
            if (titulo === '') throw roto();
            const url = texto(elementoItem, 'url_html', roto).trim();
            if (url === '') throw roto();
            const pdf = objetoOpcional(elementoItem, 'url_pdf', roto);
            const urlPdf = pdf === null ? '' : texto(pdf, 'texto', roto).trim();
            items.push({
              id,
              titulo,
              seccion: nombreSeccion,
              epigrafe: nombreEpigrafe,
              departamento: nombreDepartamento,
              codigoDepartamento,
              url,
              urlPdf,
            });
          }
        }
      }
    }
  }
  return { fecha, numero, items };
}

// Lee la tabla auxiliar de departamentos del BOE (código → nombre), que es la fuente de la
// verdad del emisor.
export function parsearDepartamentos(bytes: Uint8Array): Map<string, string> {
  const roto = () => new SourceError(MENSAJE_CAMBIADO_BOE);
  let crudo: unknown;
  try {
    crudo = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    throw roto();
  }
  if (!esObjeto(crudo)) throw roto();
  if (codigoEstado(crudo, roto) !== '200') throw roto();
  const data = objetoOpcional(crudo, 'data', roto);
  if (data === null) throw roto();
  const catalogo = new Map<string, string>();
  for (const [codigo, nombre] of Object.entries(data)) {
    if (typeof nombre !== 'string') throw roto();
    catalogo.set(codigo, nombre);
  }
  if (catalogo.size === 0) throw roto();
  return catalogo;
}

const CLAVES_DIA_VACIO = ['cabecera', 'disposiciones', 'fechaSumario'] as const;

// El DOGV responde 200 con las tres claves del documento literalmente null en un día sin
// publicación (fin de semana o festivo); cualquier otro documento sin número sigue siendo un
// cambio de forma.
function esDocumentoVacio(raiz: Apoyo): boolean {
  return CLAVES_DIA_VACIO.every((clave) => Object.hasOwn(raiz, clave) && raiz[clave] === null);
}

// Lee un número del DOGV: cabecera con numeroDogv, fechaSumario dd-mm-yyyy y disposiciones
// (lista u objeto único). Un día sin publicación se devuelve como dato, no como error.
export function parsearDiaDogv(bytes: Uint8Array): DiaDogv {
  const roto = () => new SourceError(MENSAJE_CAMBIADO_DOGV);
  let crudo: unknown;
  try {
    crudo = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    throw roto();
  }
  if (!esObjeto(crudo)) throw roto();
  const cabecera = objetoOpcional(crudo, 'cabecera', roto);
  const numeroDogv = cabecera === null ? null : entero(cabecera, 'numeroDogv', roto);
  if (numeroDogv === null || numeroDogv <= 0) {
    if (esDocumentoVacio(crudo))
      return { noPublicacion: true, fecha: null, numero: null, items: [] };
    throw roto();
  }
  const fecha = normalizarDiaDogv(texto(crudo, 'fechaSumario', roto));
  if (fecha === null) throw roto();
  const items: ItemDogv[] = [];
  for (const elemento of lista(crudo, 'disposiciones', roto)) {
    if (!esObjeto(elemento)) throw roto();
    const titulo = texto(elemento, 'titulo', roto).trim();
    if (titulo === '') throw roto();
    const id = texto(elemento, 'codigoInsercion', roto).trim();
    if (id === '') throw roto();
    const organismo = texto(elemento, 'organismo', roto).trim();
    const subseccion = objetoOpcional(elemento, 'subseccion', roto);
    const tipo = subseccion === null ? '' : texto(subseccion, 'descripcion', roto).trim();
    items.push({ id, titulo, organismo, tipo });
  }
  return { noPublicacion: false, fecha, numero: String(numeroDogv), items };
}
