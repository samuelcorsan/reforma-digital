// Caché en memoria por URL compartida por los clientes del paquete: una descarga por URL y
// ventana de frescura, con tope de entradas. El endpoint de cita previa lleva la fecha que pide
// quien llama, así que sin tope la caché del proceso crecería sin límite.
const MAX_ENTRADAS_CACHE = 500;

export type Descarga<T = string> = {
  body: T;
  consultado: number;
  fromCache: boolean;
};

type Traer<T> = () => Promise<T>;

export class SinCache extends Error {}

export type Descargar<T = string> = (
  url: string,
  ttl: number,
  refrescar: boolean,
  traer: Traer<T>,
  offline?: boolean,
) => Promise<Descarga<T>>;

export function crearCache<T = string>(): Descargar<T> {
  const cache = new Map<string, { at: number; body: T; ttl: number }>();

  return async (url, ttl, refrescar, traer, offline = false) => {
    const ahora = Date.now();
    const guardada = cache.get(url);
    if (offline) {
      if (guardada === undefined) throw new SinCache();
      return { body: guardada.body, consultado: guardada.at, fromCache: true };
    }
    if (!refrescar && guardada !== undefined && ahora - guardada.at < ttl) {
      return { body: guardada.body, consultado: guardada.at, fromCache: true };
    }
    const consultado = Date.now();
    const body = await traer();
    cache.set(url, { at: consultado, body, ttl });
    for (const [clave, entrada] of cache) {
      if (consultado - entrada.at >= entrada.ttl) cache.delete(clave);
    }
    for (const clave of cache.keys()) {
      if (cache.size <= MAX_ENTRADAS_CACHE) break;
      cache.delete(clave);
    }
    return { body, consultado, fromCache: false };
  };
}
