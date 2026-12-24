# @reforma-digital/alicante

Servidor MCP con la cita previa del Ayuntamiento de Alicante, publicado por la web en
`https://reforma-digital.es/mcp/alicante`. No es oficial: usa la web pública de cita previa del
Ayuntamiento como la usan sus propias páginas.

Es un port a TypeScript de la parte de lectura de
[alicante-cli](https://github.com/aam9063/alicante-cli) (MIT, ver `data/LICENSE-alicante-cli`), a
partir del commit `d94f25c` (versión 0.2.0). Esta primera tanda es solo de cita previa; cada
herramienta corresponde a un comando de `alicante`:

| Herramienta      | Comando de alicante-cli          | Qué hace                                                         |
| ---------------- | -------------------------------- | ---------------------------------------------------------------- |
| `servicios_cita` | `alicante appointments services` | Gestiones del Ayuntamiento que se pueden pedir con cita en línea |
| `huecos_cita`    | `alicante appointments slots`    | Horas libres de un día para una gestión                          |
| `proximo_hueco`  | `alicante appointments next`     | Próximo hueco libre desde mañana                                 |

Cada módulo de `src/` dice de qué fichero de alicante-cli viene. Diferencias deliberadas:

- El contrato de salida va en español y con la forma del repo (`schema_version: 1`, `consulta`,
  `meta`, la lista de resultados y `atribucion`), no con las claves inglesas ni los códigos de
  salida de la CLI. `meta` lleva `consultado`, `edad_segundos`, `desde_cache`, `total`
  (coincidencias antes del límite) y `aviso` cuando hay nota.
- No hay `offline` ni `stale`: en la web no hay caché en disco que pueda servir un dato viejo como
  actual. La única caché es la de memoria del proceso y `desde_cache` lo dice.
- Solo lectura: la reserva y la cancelación (`appointments book`, `appointments cancel`) se quedan
  fuera, igual que `watch_*`, `tramitar_*` y la consulta de una cita ya reservada
  (`appointments show`), que pide documento. Para reservar o anular hay que ir a la web oficial de
  cita previa.
- Los mensajes de error nombran los argumentos de la herramienta (`antes_de`, `desde`, `manana`,
  `tarde`, `servicio`, `fecha`), no las opciones de la CLI (`--before`, `--morning`, `--code`…), que
  en un servidor MCP no existen.
- `oficina` no viaja en los huecos porque la fuente solo da la hora.
- `huecos_cita` comprueba que la gestión exista y rechaza fechas anteriores a hoy en Madrid; si la
  fecha supera el horizonte de la gestión (`dias_anticipacion`), lo avisa en `meta.aviso`.
- `proximo_hueco` empieza mañana y recorre como máximo 31 días por llamada; si no encuentra hueco,
  el aviso dice hasta qué fecha ha mirado y con qué `desde` seguir. Si la gestión es
  `solo_telefono`, avisa de que no se reserva en línea. No admite `refrescar`: los huecos se cachean
  2 minutos. `servicios_cita` y `huecos_cita` sí conservan `refrescar`.
- La caché en memoria es por URL y tiene tope (500 respuestas): el endpoint es público y la URL
  lleva la fecha que pida quien llama, así que sin tope crecería sin límite.

## Qué queda por portar

Quedan las demás herramientas de lectura de alicante-cli: trámites y carpeta ciudadana
(`procedures_search`, `procedure_show` y `access_link`), normativa, transporte, vivienda, deportes
y dinero.

## Mantenerlo al día

alicante-cli se sigue desde el submódulo `clis/alicante/upstream` (PR 374), donde vive la CLI con su
propio README y su servidor MCP; este paquete es el port a TypeScript de su parte de lectura.
Para traer un cambio de la CLI, compara su diff desde el commit `d94f25c` con el módulo equivalente
de `src/` y actualiza ese commit aquí.

## Despliegue

Va dentro de la web, como Renfe. Como allí, hay que revisar en Vercel que una regla del cortafuegos
deje pasar `/mcp/alicante` sin el desafío anti-bots, con límite de peticiones.
