# Reforma Digital · Sistema de diseño

Versión 3.0 · 2026‑10‑13

Toda la UI propia de la web, extensión y playground usa shadcn/ui con Base UI (`base-nova`) y Tailwind v4. La marca y la composición conservan su identidad. Las primitivas usan los estilos generados por el CLI, con el tema neutral de shadcn; no se retocan globalmente para reproducir Sol.

| Qué                             | Fuente de verdad                                                                 |
| ------------------------------- | -------------------------------------------------------------------------------- |
| Tokens y movimiento             | [`packages/design/styles/theme.css`](packages/design/styles/theme.css)           |
| Primitivas shadcn/Base UI       | [`packages/design/ui`](packages/design/ui)                                       |
| Composición de trámites         | [`packages/design/src/ui/components.tsx`](packages/design/src/ui/components.tsx) |
| Campos sincronizados            | [`packages/react`](packages/react/src/index.tsx)                                 |
| Adaptación de contenido oficial | `sites/<portal>/src/styles/*.ts`, utilidades retiradas al restaurar              |

Los controles oficiales de seguridad y los originales de las fixtures se conservan nativos. La frontera Shadow DOM mantiene su hoja de entrada; las pantallas propias se componen con utilidades Tailwind y los componentes compartidos.

---

## 1. Principios

1. **La web oficial manda.** Toda la información sale de la página oficial y todas las acciones ejecutan controles oficiales. El diseño lo deja claro: etiqueta «Interfaz comunitaria · sitio oficial», dominio visible y bloques de «Información oficial».
2. **Una sola voz visual.** Mientras la mejora está activa, toda la página (panel, contenido oficial, cabecera, pie) usa los mismos tokens y componentes. No hay «islas» con estilos distintos.
3. **Claridad antes que decoración.** Una acción principal por pantalla, jerarquía tipográfica corta, mucho aire y nada de ornamentos.
4. **Nada importante se oculta.** Los avisos legales, errores, condiciones y requisitos se re‑maquetan, pero nunca se esconden, se acortan ni se reordenan.
5. **Accesible por defecto.** Todo cumple WCAG 2.2 AA: contraste, foco visible, objetivos de 44 px y controles nativos.
6. **Privado por diseño.** La extensión no carga fuentes, imágenes ni scripts remotos: todo va dentro del paquete. Las dependencias externas de la web pública se describen en §8 y en `/privacy`.

## 2. Tokens

### 2.1 Color

Los valores están en `packages/design/styles/theme.css` como canales RGB (`--bg-brand-600: 20 20 20`). El contraste está medido sobre blanco salvo que se indique otra cosa.

| Token              | Hex                               | Uso                                                                      | Contraste             |
| ------------------ | --------------------------------- | ------------------------------------------------------------------------ | --------------------- |
| `ink`              | `#141414`                         | Texto principal, títulos                                                 | 18.4:1 sobre blanco   |
| `ink-muted`        | `#555555`                         | Texto secundario, ayudas                                                 | 7.5:1 sobre blanco    |
| `ink-subtle`       | `#696969`                         | Metadatos, eyebrow                                                       | 5.5:1 sobre blanco    |
| `canvas`           | `#F7F7F8`                         | Fondo de página                                                          | —                     |
| `surface`          | `#FFFFFF`                         | Tarjetas, campos                                                         | —                     |
| `surface-muted`    | `#F4F4F5`                         | Zonas secundarias, avisos neutros                                        | —                     |
| `line`             | `#EBEBEB`                         | Bordes de tarjeta, separadores                                           | decorativo            |
| `line-strong`      | `#DCDCDC`                         | Borde de opciones seleccionables                                         | decorativo            |
| `line-control`     | `#808080`                         | Borde de campos y botón secundario                                       | 3.9:1 sobre blanco    |
| `brand-600`        | `#141414`                         | **Acción principal**, enlaces, foco                                      | 18.4:1 sobre blanco   |
| `brand-700`        | `#2D2D2D`                         | Hover de acción/enlace                                                   | 13.8:1 sobre blanco   |
| `brand-50/100/200` | `#F7F7F7` `#EEEEEE` `#CDCDCD`     | Badge, selección y paso actual (`100`), anillo de foco de campos (`200`) | —                     |
| `brand-900`        | `#141414`                         | Texto sobre `brand-50`                                                   | 17.2:1 sobre brand-50 |
| `info-*`           | `#EFF6FF` · `#BFDBFE` · `#1E3A8A` | Aviso informativo (fondo · borde · texto)                                | 9.5:1                 |
| `warning-*`        | `#FFFBEB` · `#FCD34D` · `#78350F` | «Lee esto antes de continuar»                                            | 8.8:1                 |
| `danger-*`         | `#FEF2F2` · `#FCA5A5` · `#991B1B` | Errores y énfasis rojo de la web oficial                                 | 7.6:1                 |
| `success-*`        | `#ECFDF3` · `#A6F4C5` · `#05603A` | Confirmaciones                                                           | 7.3:1                 |

Reglas:

- Solo hay **un color de acción**: `brand-600`. No hay botones rojos, verdes ni del color corporativo de la web oficial.
- El color nunca es el único indicador: la selección lleva borde, fondo **y** peso de fuente; el estado del paso lleva número o ✓ **y** texto oculto para lectores de pantalla.
- Modo oscuro: **no** en la v1. El contenido oficial (tablas, imágenes, estilos inline) no se puede invertir con garantías.

### 2.2 Tipografía

Fuente: Helvetica Neue, Helvetica y Arial como alternativa. No se cargan fuentes remotas (§1.6).

| Clase                  | Tamaño / interlineado       | Peso | Uso                                                 |
| ---------------------- | --------------------------- | ---- | --------------------------------------------------- |
| `bg-h1`                | 28/1.2 (24 en móvil)        | 500  | Título del panel, uno por página                    |
| `bg-h2`                | 20/1.3                      | 650  | Secciones, títulos oficiales re‑maquetados          |
| `bg-h3`                | 17/1.4                      | 600  | Subsecciones, grupos de opciones                    |
| `bg-lead`              | 17/1.6                      | 400  | Entradilla bajo el título                           |
| `bg-text`              | 16/1.6                      | 400  | Cuerpo. **Mínimo absoluto para lectura**            |
| `bg-small` / `bg-hint` | 14/1.5                      | 400  | Ayudas y metadatos. Nunca para información esencial |
| `bg-eyebrow`           | 12/1.4, mayúsculas, +0.06em | 600  | Rótulos («Información oficial», «Paso 2 de 5»)      |

- Las líneas de lectura no pasan de unos 75 caracteres (`max-width: 70ch` en el cuerpo).
- Los textos oficiales en MAYÚSCULAS se muestran tal cual: no se reescriben.

### 2.3 Espaciado, forma y elevación

- Retícula de **4 px**. Escala habitual: 4, 8, 12, 16, 20, 24, 32, 48.
- Entre bloques de un panel: 20 px. Relleno de tarjeta: 16 px en móvil y 24 px desde 640 px.
- `--bg-radius-control`: **16 px** (campos, opciones, avisos, pasos). `--bg-radius-card`: **24 px** (tarjetas y panel). Píldora (`999px`) para botones, buscador y badge.
- Tarjetas **sin borde ni sombra**: una superficie blanca sobre el `canvas` gris. La línea (`line`) solo separa elementos dentro de una tarjeta. `shadow-raised` queda para el aviso flotante de fallback; nada más flota.
- Ancho máximo del contenido: **1120 px** (`--bg-content-max`).
- Puntos de corte: `sm` 640 px (una a varias columnas) y `lg` 1024 px (aparece la barra lateral oficial). Todo se diseña primero a **375 px**.

### 2.4 Movimiento

- Solo transiciones de color de 150 ms en hover. Sin animaciones de entrada.
- `prefers-reduced-motion: reduce` desactiva todas las transiciones y el desplazamiento suave.

## 3. Componentes

Los nombres de clase son los del preset. En React se usan los componentes que exporta `@reforma-digital/design`.

| Componente               | Clases                                                                             | React                                   | Reglas                                                                                                                                                                                                                                                             |
| ------------------------ | ---------------------------------------------------------------------------------- | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Barra superior**       | `bg-badge` + `bg-btn-secondary`                                                    | `Shell` (runtime) + `CommunityBadge`    | La pinta el runtime en toda página mejorada: «Interfaz comunitaria · sitio oficial», el dominio actual y el botón «Ver original». Ningún portal la repite.                                                                                                         |
| **Panel**                | `bg-card`                                                                          | `Panel`                                 | Uno por página, justo después del título oficial. Contiene: `bg-h1` → `bg-lead` → progreso → contenido.                                                                                                                                                            |
| **Campo conectado**      | `bg-bound` + `bg-label` + `bg-field` + `bg-hint`                                   | `BoundField` (`@reforma-digital/react`) | Sustituye un control oficial en su sitio (slot) y lo sincroniza mediante `DomBridge`.                                                                                                                                                                              |
| **Progreso**             | `bg-step` (+`bg-step-current`, `bg-step-done`, `bg-step-todo`) + `bg-step-num`     | `ProgressSteps`                         | Fichas sin borde con `aria-current="step"` desde 640 px: el paso actual lleva fondo `brand-100`, número en negro y peso 600; los hechos, ✓. En móvil, una barra segmentada más «Paso N de M: nombre». Los pasos fuera del alcance llevan «solo en la web oficial». |
| **Botón principal**      | `bg-btn bg-btn-primary` (+`bg-btn-lg`)                                             | `PrimaryAction`                         | Uno por pantalla. Verbo más destino («Continuar con Madrid»). Deshabilitado solo con una ayuda que diga por qué. Si la web oficial ofrece opciones equivalentes (p. ej. con o sin Cl@ve), **ninguna** se destaca: todas van como secundarias.                      |
| **Botón secundario**     | `bg-btn bg-btn-secondary`                                                          | `SecondaryAction`                       | «Volver» y acciones alternativas.                                                                                                                                                                                                                                  |
| **Enlace**               | `bg-link`                                                                          | `LinkButton`, `ExternalLink`            | Siempre subrayado. Los externos llevan ↗ y «(se abre en una pestaña nueva)» para lectores de pantalla.                                                                                                                                                             |
| **Campo**                | `bg-label` + `bg-field` + `bg-hint`                                                | —                                       | Etiqueta visible siempre; el placeholder solo pone ejemplos.                                                                                                                                                                                                       |
| **Buscador**             | `bg-field bg-field-search`                                                         | `SearchField`                           | El mismo campo en píldora. Busca sin tildes ni símbolos («clave» encuentra «Cl@ve») y dice cuántos resultados hay.                                                                                                                                                 |
| **Opción seleccionable** | `bg-choice` (+`bg-choice-checked`)                                                 | `Choice`                                | `radio` nativo dentro de `label`. Seleccionada: borde `brand-600`, fondo `brand-100` y peso 600. Se usa en listas largas con buscador; con menos de 7 opciones, radios sin buscador.                                                                               |
| **Aviso**                | `bg-callout bg-callout-{info,warning,danger,success,neutral}` + `bg-callout-title` | `Callout`                               | `warning` = «lee esto antes de seguir»; `danger` = errores (con `role="alert"`); `neutral` = texto legal.                                                                                                                                                          |
| **Bloque oficial**       | `bg-eyebrow`                                                                       | `OfficialDivider`                       | Separa el panel del contenido oficial: «Información oficial de esta página».                                                                                                                                                                                       |
| **Aviso de fallback**    | `bg-card shadow-raised`                                                            | `FallbackNotice`                        | Esquina inferior izquierda, se puede cerrar y no bloquea nada.                                                                                                                                                                                                     |

## 4. Cómo se viste la web oficial

Mientras la interfaz está activa, el runtime (`packages/runtime`) añade `data-bg-site="<portal>"` y `data-bg-page="<pantalla>"` al `<html>` e inyecta los `pageStyles` de la pantalla. Al pulsar «Ver original», desactivar el portal o si falla un control oficial, **se quita todo** y la página vuelve a ser la original.

### 4.1 Qué se re‑estiliza

| Zona oficial                                                                 | Se muestra como                                                                                        |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Fondo, tipografía y color del texto                                          | `canvas`, `bg-text`, `ink`                                                                             |
| Cabecera (logotipos oficiales, título de la sede y menú)                     | Barra blanca con borde; los **logotipos oficiales se mantienen** intactos y el menú pasa a texto `ink` |
| Migas de pan y rótulos                                                       | `bg-small` / `bg-eyebrow`                                                                              |
| Título oficial de la página («CITA PREVIA EXTRANJERÍA»)                      | `bg-eyebrow`: queda como rótulo sobre el panel                                                         |
| Contenedor principal y barra lateral                                         | `bg-card`                                                                                              |
| Títulos oficiales (`h2`, `h3`, `.mf-paragraph-header`)                       | `bg-h2` / `bg-h3`                                                                                      |
| Párrafos y listas                                                            | `bg-text`, `max-width: 70ch`                                                                           |
| Enlaces                                                                      | `bg-link`                                                                                              |
| Notas (`.mf-note`) y listas de avisos                                        | `bg-callout-warning` o `bg-callout-neutral`                                                            |
| Aviso de protección de datos (`fieldset` con estilo inline)                  | `bg-callout-neutral`                                                                                   |
| Texto en rojo inline (`style="color: red"`)                                  | `danger-fg`: **se mantiene el énfasis**                                                                |
| Errores oficiales (`.error_list`, `.mf-msg__error`)                          | `danger-fg`                                                                                            |
| Botones oficiales (`.mf-button`, `input[type=submit]`, `input[type=button]`) | `bg-btn` primario o secundario                                                                         |
| Campos oficiales (`select`, `input`)                                         | `bg-field`                                                                                             |
| Opciones con/sin Cl@ve (`.mf-button__primary/secondary` en `acInfo`)         | `bg-card` interactiva                                                                                  |
| Barra de cookies                                                             | Tarjeta fija abajo con botones `bg-btn`. **No se oculta ni se acepta.**                                |
| Pie                                                                          | `bg-small` sobre `surface`                                                                             |

### 4.2 Controles oficiales duplicados

Si un panel ofrece un control sincronizado con uno oficial (el desplegable de provincias, el de oficinas, el de trámites o el botón «Aceptar»), el tema puede ocultar **solo ese control oficial** mientras el panel está montado. Nunca se ocultan:

- mensajes de error ni sus contenedores,
- avisos, notas, textos legales ni requisitos,
- controles oficiales que el panel no replica (p. ej. `#divSubTramites`),
- nada en pantallas que el portal no tenga registradas.

«Ver original» (barra comunitaria o popup) y «Desactivar en este portal» los recuperan al instante.

### 4.3 Lo que nunca hace un tema

- `display: none`, `visibility: hidden` u `opacity: 0` sobre contenido informativo (solo se permite en controles duplicados, §4.2).
- Truncar texto (`line-clamp`, `text-overflow`), cambiar el orden del contenido oficial o bajar de 14 px.
- Cambiar o tapar los logotipos institucionales, o imitar la identidad de la Administración en elementos propios.
- Pintar botones propios con apariencia de botón oficial fuera del panel.

## 5. Contenido y tono

- **Tú**, frases cortas y verbos en imperativo amable: «Elige la provincia», «Lee los avisos oficiales».
- Atribuye siempre: «según la web oficial», «la web oficial indica».
- No prometas nada: nunca digas «hay citas», «es rápido» ni «tendrás cita». Tampoco inventes requisitos, plazos ni documentos.
- Nombra las cosas como la web oficial («Presentación sin Cl@ve»), aunque suenen raro, para que la persona las reconozca.
- Los números de paso, en cifras: «Paso 2 de 5».

## 6. Accesibilidad (lista de comprobación)

- [ ] Contraste AA en texto (4.5:1) y bordes de controles (3:1).
- [ ] Foco visible: contorno de 3 px `brand-600` con separación de 2 px en botones y enlaces, y anillo de 3 px `brand-200` más borde `brand-600` en campos.
- [ ] Objetivos táctiles de al menos 44 × 44 px.
- [ ] Controles nativos (`button`, `select`, `input[type=radio]`, `fieldset`/`legend`).
- [ ] Un solo `h1` visual por panel; en el HTML el panel usa `h2`, porque la página oficial ya tiene su `h1`.
- [ ] Cambios dinámicos anunciados con `aria-live` o `role="alert"` (errores oficiales).
- [ ] Sin scroll horizontal a 375 px.
- [ ] Se respeta `prefers-reduced-motion`.

## 7. Cómo añadir o cambiar algo

1. ¿Existe ya un token o componente? Úsalo.
2. Si no existe, añádelo **aquí primero** (tabla correspondiente), después en `styles/theme.css` o en un componente compartido, y por último úsalo.
3. Revisa el resultado con `npm run site:preview -- <portal>`, que reproduce una visita grabada con `site:record` sin conexión y guarda capturas a 1280 y 390 px en `.cache/preview/<portal>/`. Para los campos conectados, usa el laboratorio (`npm run dev`).
4. Un PR que cambie el diseño debe incluir capturas y, si toca tokens de color, el contraste medido.

## 8. Web pública: sistema Sol

Sol es el diseño definitivo de `apps/web`, no una variante de portada. Las rutas públicas son `/` (iniciativa y proyectos), `/congreso` (actividad parlamentaria y datos electorales), `/developers/api` (documentación de la API) y `/developers/mcp` (biblioteca de servidores MCP), `/equipo` y `/privacy`. Las páginas de error usan el mismo sistema. No se mantienen catálogos de variantes ni demos de chat con respuestas simuladas.

Las primitivas viven en `packages/design/ui` y la marca en `apps/web/components/brand`. El layout importa `@reforma-digital/design/web.css` y monta las fuentes una sola vez. Las páginas componen las primitivas con utilidades Tailwind; no añaden hojas de estilos propias.

### 8.1 Tipografía y retícula

- Titulares y cifras grandes en `--font-brand-heading`: Host Grotesk Medium, sin espaciado añadido; nunca va en botones, menús ni texto corrido. Solo se carga el grosor 500, así que los titulares no usan otro aunque pidan `font-normal`. Todo lo demás (cuerpo, entradillas `.t-texto-l`, interfaz, botones y menús) en `--font-texto` (Geist 400 y 500). Datos, números y etiquetas en `--font-mono` (Geist Mono 400 y 500). El logotipo no usa ninguna fuente: «Reforma Digital» va contorneado en Cassette SemiBold (`Logotipo`, de `@reforma-digital/design/ui/logotipo`). Host Grotesk, Geist y Geist Mono son OFL; Next las empaqueta y las sirve desde la propia web, y las imágenes OG (`og/template.html`) usan las mismas.
- Portada: titular centrado de 36–72 px; páginas informativas, de 36–60 px. Titulares de sección de 32–52 px, tarjetas de 24–30 px. Texto de lectura desde 16 px; ayudas y metadatos desde 14 px. Solo las etiquetas cortas en mayúsculas pueden medir 12 px.
- Retícula común de 1200 px, con márgenes laterales de 20–24 px. Los artículos informativos limitan la lectura a 760 px y los párrafos a unas 65 letras de ancho. Las rejillas de colaboradores se separan con bordes compartidos, sin huecos ni sombras por celda. El equipo conserva cinco tarjetas por fila en escritorio.
- En la portada (`/`), bajo el hero, los proyectos van en una sola fila de tarjetas con scroll horizontal nativo y ajuste (`scroll-snap`), sin JavaScript: la primera empieza en el margen de la retícula de 1200 px y la siguiente tarjeta asoma para avisar de que hay más. La barra de scroll queda visible: con un ratón sin trackpad es el único modo de llegar a las últimas tarjetas. Hasta 1280 px la fila llega a los bordes de la ventana; desde ahí se corta en el ancho de la retícula, con 48 px más por cada lado en los que las tarjetas se funden. Cada tarjeta mide 344 px de ancho (el 80 % de la ventana en móvil), con 24 px de separación. Al recorrerlas con el teclado, la que recibe el foco entra en la vista. Cada tarjeta tiene radio 20 y borde `--linea`, sin sombra: arriba su imagen en 4:3 (la web oficial con la extensión, el hemiciclo de 350 escaños como un sol que sale sobre blanco, teñido de rojo a amarillo de dentro afuera por filas y no por cuñas, para que no parezca un reparto (la única excepción a §8.7, donde los colores de un hemiciclo son datos), una papeleta del 29N con casillas sin nombres y una respuesta de la API) y debajo el nombre del proyecto (24 px), qué hace y el enlace, sin rótulo encima ni eslogan. Toda la tarjeta es el enlace y la imagen es decorativa; el foco es un contorno de tinta de 2 px con una banda blanca por dentro, visible sobre cualquier fondo. «La iniciativa» es una sección de texto. «Cómo contribuir» es un titular, una frase y un compositor (`prompt-composer.tsx`) en una columna de 760 px. El compositor sigue al de Cursor: una pieza blanca de radio 20 con borde `--linea` (se oscurece al pasar el ratón y con el foco, sin anillo), el texto arriba en dos líneas que crecen con lo escrito y, mientras está vacío, un ejemplo en gris que cambia cada 3,4 s. Los ejemplos son casos reales de lo que cubre el proyecto (la extensión en Extranjería, DNI y Hacienda, El Congreso y los MCP): algo que falla, algo que no se entiende, una pantalla sin adaptar y una idea. Cambia como el compositor de QuiverAI, palabra a palabra y escalonado a lo largo de 320 ms: el ejemplo viejo sube 6 px, se desenfoca 5 px y se apaga en 480 ms mientras el nuevo entra desde 8 px más abajo, enfocándose, en 720 ms, con la curva `cubic-bezier(.22, 1, .36, 1)` (utilidades de `tw-animate-css`, sin hoja propia). Con `prefers-reduced-motion` se queda el primero. Abajo a la derecha, un botón redondo de 32 px en tinta con la flecha de píxel, apagado mientras no hay texto. Intro envía y Mayús + Intro salta de línea. Al enviar, el mensaje para el agente (en Markdown) se copia directamente al portapapeles, sin mostrarlo: el atardecer (`--atardecer`) cubre toda la pieza, sin borde, con un ✓ rojo en un círculo blanco de 48 px y, en blanco, «¡Copiado en tu portapapeles!» como titular (20–26 px) y «Pégalo en tu agente para empezar.» debajo. Entra con un fundido y una escala corta (el ✓, un poco después); con `prefers-reduced-motion` aparece sin moverse. Se quita a los 4 s o al volver a escribir, deja pasar el clic al texto y lo anuncia un aviso oculto. Al enviar, abre una issue con el problema y copia el mensaje para el agente. Si el navegador no deja copiar, lo dice con el icono de aviso. Por ahora el mensaje sale de una plantilla con el problema y el contexto del repositorio, no de un modelo.
- La cabecera es la misma en todas las páginas: una caja fija al bajar, con el mismo margen lateral que el hero (`m-2`) y esquinas redondeadas. Toda la barra, logo incluido, es blanca opaca (`bg-background`), con borde y sin desenfoque. El logo y los enlaces comparten el eje, con el mismo aire arriba y abajo. Los destinos («El Congreso», «API», «MCP» y «Equipo») son enlaces de texto, sin borde ni fondo propio: subrayados, y con el subrayado en tinta en la página actual y al pasar el ratón. «Cómo contribuir» es la única acción, un `ButtonLink` `sunset` de tamaño `xl` que lleva a la sección de contribuir de la portada (`/#participar`). El foco usa `--ring` en tinta, visible sobre blanco y sobre el rojo. El logo muestra siempre «Reforma Digital» entero y lleva a la portada. Con el botón derecho (o pulsación larga) abre un menú con iconos de píxel: «Copiar el logo» (la R en SVG) (`ContextMenu` de `@reforma-digital/design`). La cabecera no lleva `view-transition-name`: en `/equipo` queda fuera del `ViewTransition`. Los destinos de sección reservan sus 80 px, y la columna de El Congreso se pega a 96 px. Hasta 800 px, la navegación crece desde la propia cabecera (`mobile-menu.tsx`): el mismo recuadro blanco se estira hacia abajo (altura y opacidad, 200 ms, `--ease-brand`) y el «+» pasa a «×». Filas separadas por línea fina, sin números, y «Cómo contribuir» en `sunset` al pie. El menú móvil añade Elecciones (`/elecciones`), que no va en la barra de escritorio. En el menú móvil, objetivos de al menos 44 px. La barra de escritorio no cambia.

### 8.2 Color y superficies

- Marca roja `--rojo`, tinta `--tinta`, fondo blanco, superficie neutra `--superficie` y bordes `--linea`. Rojo, naranja y amarillo se combinan en `--atardecer` para el hero y las ilustraciones; el pie invierte ese recorrido con texto en tinta. El naranja no se usa como texto ni color de acción aislado. El logo lleva el doblez a la vista siempre que se pueda: R roja con doblez `--brand-dark` en la cabecera, el menú móvil y el pie; negro o blanco planos solo para imprimir a una tinta.
- Texto blanco sobre rojo; tinta sobre amarillo y naranja. El color no sustituye la etiqueta de un estado. La guía registra los pares de contraste medidos.
- Acciones principales en tinta, con el degradado de Sol al pasar el ratón; al pulsar, todos los controles se encogen a 0,96. El foco usa `--foco`; los controles desactivados, `--apagado` y `--apagado-texto`, sin reducir la opacidad de todo el control. Errores y estados conservan texto e icono.
- Los botones nunca se subrayan; el subrayado queda para los enlaces de texto. Punto abierto: en la extensión, `LinkButton` (§3) es un `<button>` subrayado; Sol no lo cubre y queda sin decidir si se alinea.
- Los campos (`.campo`) miden al menos 44 px, con radio 12, borde `--tinta-3` (`--linea` no llega a 3:1) y texto de 16 px.
- Radios de 12, 16, 20 y 28 px. El hero tiene 28 px y un margen exterior de 8 px. Solo las superficies flotantes llevan `--sombra-suave` o `--sombra-flota`.
- La marca se pinta con `Logo`: la R de esquina doblada (3 × 4 módulos) y, a un módulo, «Reforma Digital» en dos líneas, de la mayúscula de «Reforma» a la base de «Digital» con el mismo alto que la R. La versión de una línea (mayúsculas de 3 módulos, base en la de la R) es para espacios anchos y bajos. La caja del logo es la de la R: la «g» sobresale por debajo. Con la R roja, el doblez va en `--brand-dark`; con la R blanca, es translúcido al 15 % para adaptarse al fondo: negro sobre color (rojo, degradados, fotos) y blanco sobre negro. Los contornos de Cassette necesitan licencia de logotipo de Displaay antes de publicarse. Los chevrons son pixelados; los demás iconos son Nucleo UI Essential outline 18, a través de `Icon`. Nucleo es la única familia: ni Feather ni Lucide, tampoco en páginas nuevas.

### 8.3 Imágenes y privacidad

- Las imágenes oficiales conservan sus colores. Los retratos del core team vienen de X y los avatares de quienes contribuyen, de GitHub, ambos a través del optimizador de imágenes (`/_next/image`), así que el navegador no contacta con X ni con GitHub. Los contributors se consultan en el servidor con caché y validación. El fallo de esa consulta se muestra; no se inventan perfiles.

### 8.4 Movimiento

- Nada se anima al ritmo del scroll ni al entrar en pantalla: sin parallax, sin animaciones ligadas a la posición y sin escenas que cambien al bajar. En `#proyectos`, al pasar el ratón o al enfocar, cada miniatura anima su escena; con `prefers-reduced-motion` solo funde y no sube.
- Animar solo `transform` y `opacity`, con los tiempos y curvas de Sol. Las secuencias decorativas de más de cinco segundos tienen pausa; con `prefers-reduced-motion`, quedan quietas.
- En el pie, la R del logo mide 48 px y es un puzle (`logo-puzle.tsx`): al pasar el ratón, sus ocho fichas se separan (escala 0,86), dan diez deslizamientos al azar a casillas vecinas vacías y, tras una pausa, vuelven a la R por el camino más corto (un paso cada 400 ms). Al salir, la R termina de ordenarse y las fichas se juntan. Solo reacciona al ratón; con `prefers-reduced-motion` se queda quieta.
- Lo que alterna usa transiciones interrumpibles, no animaciones: ir abajo, enviar/detener y copiar/copiado (los glifos se cruzan con escala y desenfoque, 180 ms). Escribir y enviar con Intro no se animan.
- Con `prefers-reduced-motion` quedan los fundidos y desaparecen desplazamientos, escalas, desenfoques y el brillo.

### 8.5 Tailwind y componentes React

- Sigue [la instalación de monorrepo](https://ui.shadcn.com/docs/monorepo) y [la instalación manual](https://ui.shadcn.com/docs/installation/manual). Ejecuta `pnpm --filter @reforma-digital/design exec shadcn add <componente> --cwd ../../apps/web`. El tema compartido importa `shadcn/tailwind.css`; `dark` depende de la clase `.dark`, no del modo del sistema.
- No alteres colores, radios o tamaños de las primitivas generadas. Usa sus variantes y tamaños. Las clases de los usos se limitan a composición; una excepción visual debe resolver un caso concreto, como contraste en un hero o información semántica. `shadcn/no-restyle` lo comprueba: en el uso de una primitiva solo admite layout (posición, tamaño, márgenes, rejilla). No hay contratos por componente ni archivos de la web eximidos; las salvedades son `Collapsible`, que viene sin estilo y cada uso lo viste, y el formulario del laboratorio (`apps/playground`), que imita un portal oficial. El espacio, el texto o el color de lo que va dentro se ponen en el contenido (un elemento propio dentro de `CardContent` o de `TableCell`), no en la primitiva. Las primitivas son las de shadcn (`base-nova`) y solo se apartan de ellas donde casi todos los usos lo pedían: `Card` lleva 24 px de espacio y texto de 16 px, y responde al ratón y al foco cuando es un enlace; `TabsTrigger` lleva `px-3`; `Table`, `tabular-nums`. `Table` con `variant="muted"` (documentación de la API) separa las filas con `bg-muted`, `rounded-xl` y `border-spacing`; las filas no llevan `border-b` ni el `thead` aplica `[&_tr]:border-b`. `Card` se compone con sus piezas: el título en `CardHeader` y `CardTitle`, el contenido en `CardContent`, que es quien pone el margen lateral. `shadcn/require-static-classes` pide que las clases de una primitiva se puedan leer: un valor que depende de un dato va en una variable (`md:col-span-(--span)`), no en una tabla de clases. Una variante nueva solo entra en la primitiva si el diseño la pide y se va a repetir.
- No escribas valores a mano en las clases (`text-[15px]`, `[line-height:1.3]`): `shadcn/no-arbitrary-values` los rechaza, salvo en layout. Una transición usa las de Tailwind (`transition`, `transition-opacity`, `transition-transform`), no una lista a mano. Los que no están en la escala de Tailwind son tokens de `theme.css` con el valor en el nombre: `text-15`, `text-fluid-36-72`, `leading-1.3`, `rounded-12`, `font-650`. A diferencia de `text-sm`, esos tamaños no traen interlineado. Lo que no cabe en un token (un fondo con imagen, una animación) es un `@utility` en `theme.css` o, si solo lo usa la web, en `web.css`.
- No uses `style` para dar estilo ni un `<style>` en el JSX: `shadcn/no-inline-styles` los rechaza. Un valor que se calcula al pintar (el ancho de una barra, el color de un partido) viaja en una variable y lo lee una clase: `className="w-(--w) bg-(--bg)"` con `style={{ '--w': '40%', '--bg': color }}`. Una longitud lleva unidad en la variable (`'12px'`, no `12`) y no un color escrito a mano: los colores fijos de los gráficos son variables `--dato-*` de `web.css`.
- Excepción compartida: `secondary` usa el fondo al 30 % y al 40 % con `backdrop-blur` en hover, sin reducir la opacidad del texto.
- Excepción de la extensión: sus hojas de entrada (`shadow.css` y `popup.css`) dan un `min-height` de 44 px a `Button`, `Input`, `Select` y `Collapsible`, cuyos tamaños generados se quedan en 24–36 px. Los enlaces sueltos de «Portales incluidos» ganan el área con un `::after`; los enlaces dentro de una frase siguen siendo texto.
- Toda la UI usa Tailwind v4 y shadcn/Base UI. `Button` admite `default`, `sunset`, `outline`, `secondary`, `ghost`, `destructive` y `link`; un botón que se queda pulsado es un `Toggle`. `sunset` es la acción principal, en tinta con el sol al pasar el ratón: entra y se pone con el mismo ritmo, bajando antes de apagarse (una excepción buscada a las salidas rápidas: es un adorno de hover, no una respuesta). Los tamaños incluyen `icon` e `icon-lg`; en la web, las acciones principales y las que las acompañan usan `xl`: 36 px de alto a la vista y 15 px de texto, con un `::after` invisible que lleva la zona de clic a 44 px (en `sunset` lo recorta su `overflow-hidden`, así que se queda en 36 px) y los controles de menús y herramientas se quedan en 14 px.
- Para navegar con aspecto de botón, usa `ButtonLink` (`@reforma-digital/design/ui/button-link`), con `href` o con `render={<Link href="…" />}` para `next/link`. Es un enlace, no un `Button` renderizado como enlace: conserva la semántica de navegación. Al ser una primitiva, `shadcn/no-restyle` revisa sus clases como las de las demás; `buttonVariants` no se importa desde `@reforma-digital/design/ui/button` (`no-restricted-imports`): es de las primitivas.
- Usa `Input`, `Textarea`, `Select`, `Checkbox`, `RadioGroup`, `Card`, `Collapsible`, `Sheet`, `Drawer`, `Popover` y `Table` desde `@reforma-digital/design/ui/*`. Los selects de formularios conservan `name`, valores reales y la opción vacía. Una fecha de la documentación de la API es `DateField` (`Popover` + rejilla en español), no `input type="date"`.
- Los menús de la extensión se montan en el Shadow DOM mediante `PortalContainerContext`. La página oficial no recibe Preflight. El runtime retira únicamente las clases que añadió al restaurar.

### 8.6 Cambios posteriores

Antes de añadir otro valor o componente, consulta `GUIA.md` y reutiliza los tokens y piezas existentes. Documenta aquí las decisiones de sistema y en la guía los detalles de uso. Comprueba móvil, teclado, contraste y reducción de movimiento. Incluye capturas comparables antes/después cuando cambies una pantalla existente.

### 8.7 El Congreso

El Congreso (`/congreso`) es una sección pública de Reforma Digital y usa Sol sin tokens propios. Conserva el diseño de Pablo de la PR #127. Sus estilos están en [`congreso.css`](apps/web/components/congreso/congreso.css). Aquí solo se recoge lo que decide por su cuenta.

- La página es blanca de arriba abajo, también la portada. El rojo a caja completa (`--atardecer` como fondo de un hero) queda para la portada de Reforma Digital (`/`).
- La portada conserva la silueta del hero de Sol (8 px de margen, radio 28, titular centrado de 36–72 px), en blanco y con un anillo de 1 px en `--linea`. La cabecera y la barra de la sección van encima, no dentro.
- El sol pixelado es el atardecer de Sol tramado en celdas cuadradas. Usa `--rojo`, `--naranja` y `--amarillo`, de dentro afuera, con tramado ordenado de Bayer 4 × 4 entre tintas vecinas, y es transparente fuera. Las imágenes guardan una celda por píxel y se amplían con `image-rendering: pixelated`; la celda (`--celda`) mide siempre un número entero de píxeles, porque con decimales la trama se emborrona.
- Hay dos dibujos. `sol-horizonte.png` (360 × 32 celdas) es un arco bajo y ancho, solo para la portada: celda de 8 px, y de 6 px hasta 560 px de ancho. `sol-disco.png` (120 × 44 celdas) es un sol que asoma, para la cabecera de cada vista: celda de 4 px, y de 3 px cuando la columna de contenido mide menos de 1090 px.
- El sol va pegado al borde inferior de su pieza y recortado por su radio: centrado en la portada y a la derecha en las cabeceras. Nunca lleva texto encima. En la portada, el relleno inferior reserva su alto; en las cabeceras, el texto no pasa del 52 % del ancho y, cuando la columna mide menos de 820 px, ocupa todo el ancho con el sol debajo, centrado, en un hueco reservado. Encima solo van piezas opacas, como el botón claro con `--sombra-flota`. Hay uno por pantalla, no se anima y no se usa como textura de tarjetas.
- La cabecera de cada vista (`Intro` con `h1`) es una pieza blanca de radio 28 con el mismo anillo. La de la portada, con `h2`, no lleva pieza ni sol: allí ya está el horizonte.
- Para cambiarlo se editan los números de [`sol-pixel.mjs`](apps/web/scripts/sol-pixel.mjs) y se ejecuta `node apps/web/scripts/sol-pixel.mjs`. El PNG no se retoca a mano.
- La cabecera de Reforma Digital lleva «El Congreso» como un enlace más, marcado como actual dentro de la sección. Desde 1100 px, las vistas van en una columna a la izquierda de 232 px, agrupadas y todas a la vista, con la actual sobre `--superficie`; se queda pegada al bajar y una ficha mantiene marcada la vista de la que sale. Por debajo de 1100 px, las vistas están en una barra con desplegables bajo la cabecera.
- Los colores de un hemiciclo o de un resultado son datos (sí, no, abstención). Detrás no va el sol ni otro fondo de color.

### 8.8 Las entrevistas

Las entrevistas (`/elecciones/entrevistas`) usan las piezas de los informes de Elecciones (`Cell`, `Grid`, `ReportSection`) y Sol sin tokens propios. Aquí solo se recoge lo que deciden por su cuenta.

- Cada calificación (Cierto, Con matices, Engañoso, Falso y Sin fuente, en gris porque no califica) y cada marca de la línea de tiempo se pinta con `MarkIcon` ([`mark-icon.tsx`](apps/web/components/elecciones/mark-icon.tsx)): un icono Nucleo en un círculo tintado con el color de la calificación, siempre junto a su nombre. Nunca un punto de color ni el nombre solo. El icono es el mismo en la línea de tiempo, en la leyenda, en las tarjetas y en los filtros.
- Lo que aún no ha pasado la segunda revisión de IA se publica marcado: atenuado (50 %) en la línea de tiempo, con «· sin revisar» en su etiqueta y una insignia «Sin revisar» en las tarjetas. La atenuación nunca va sola.
- Cómo responde a cada pregunta lleva un icono y un color por clase, con los colores de las calificaciones: verde si contesta a lo preguntado, amarillo en parte, naranja si contesta a otra pregunta, rojo si ataca la pregunta o cambia de tema y gris si no le dejan contestar. El icono distingue la clase sin el color; en la tira compacta de cada tema, un cuadrado del color, con la clase escrita al desplegar. El análisis de comunicación conserva su trama de cuadrados.
- La línea de tiempo tiene filas fijas: Intensidad (curva suave), Tiene la palabra, Temas y una fila por tipo de marca. Las marcas que se solapan se apilan en tres filas como mucho. Una línea vertical continua marca lo que suena y otra, discontinua, dónde está el puntero. Al señalar una marca, su ficha sale junto a ella (encima, o debajo si no cabe), no al pie de la línea de tiempo; al pulsarla o tocarla, se queda mientras tenga el foco. El zoom (Entera y ventanas de minutos) es un `TabsList` segmentado. Con zoom, debajo hay un minimapa: la ventana se centra donde se pulsa, se arrastra y se mueve con el teclado.
- Las marcas de tiempo, los ticks del eje, la etiqueta del puntero y los nombres de «Tiene la palabra» miden 12 px, aunque no sean mayúsculas: van dentro de filas de la línea de tiempo y a 14 px se pisan.
- Reproducir y pausa son glifos de píxel, como los chevrons.
- El vídeo de YouTube no se carga hasta pulsar (youtube-nocookie). Sin vídeo, el reproductor recorre la entrevista con su propio reloj.
- Las fotos de los candidatos se encuadran por la cara (`Portrait`), con el mismo tamaño y altura en los cuatro, y se funden por abajo. Los créditos van enlazados al original.
- Los filtros de una lista son enlaces con su dirección, no estado de la página: la vista filtrada se puede compartir y funciona sin JavaScript.
- El análisis de comunicación de una entrevista (`/elecciones/entrevistas/<entrevista>/comunicacion`) usa las mismas piezas. El color del candidato marca lo suyo y el gris, lo del entrevistador, siempre con su nombre al lado. Cómo se responde a cada pregunta usa la trama de los cuadrados de la entrevista revisada, más un hueco con canto para las que no le dejan contestar. La línea de la entrevista es un dibujo sin JavaScript, con todas sus filas en el eje del vídeo: los temas, uno por fila con su nombre, y debajo las marcas. Su leyenda va siempre a la vista, con una muestra de cada marca, no en un desplegable. Por debajo de 820 px el dibujo se desplaza de lado dentro de su tarjeta. El índice de la página agrupa secciones para caber entero; cuando no cabe (`PageIndex`, también en la entrevista revisada), se funde por el lado por el que sigue. El texto va en tarjetas a dos columnas que se leen de arriba abajo, y cada minuto citado enlaza al reproductor. La cara se nombra solo con unidades de acción FACS, nunca con emociones, y no se publican fotogramas.

### 8.9 Desarrolladores

- «API» y «MCP» son enlaces de la cabecera, no un desplegable. «API» lleva a `/developers/api`, donde están la introducción y los endpoints; «MCP» lleva a `/developers/mcp` (la biblioteca: los servidores no se listan en la cabecera, porque irán creciendo). En el menú móvil son dos filas, como el resto de destinos. `/developers` lleva a `/developers/api`; `/api`, `/mcp` y `/mcp/servidores/<id>` redirigen a su ruta nueva.
- Cada página de la sección tiene su versión en Markdown para agentes, con la misma ruta y `.md` (`/developers/api.md`, `/developers/mcp.md`, `/developers/mcp/<id>.md`). Sale de los mismos datos que la página, nunca se escribe aparte. Las de MCP son guías para que el agente se conecte solo, con las prácticas de `vercel.com/get-started.md`: frontmatter (`name`, `title`, `description`, `url`), «Cómo seguir esta guía» (hacer él los pasos, una vía por cliente, leer la configuración y añadir sin pisar, usar la URL exacta, parar solo para pedir permiso, anotar lo que falle y seguir), «1. Conecta» con las órdenes de cada cliente y `mcp-remote` para los que solo admiten stdio, «2. Comprueba que funciona» con una herramienta de solo lectura, y «Al terminar» con un informe de solo lo comprobado.
- La documentación de la API vive como datos en [`lib/developers/api.ts`](apps/web/lib/developers/api.ts): los textos marcan el código con comillas invertidas y el énfasis con dos asteriscos, y `Texto` los pinta.

### 8.10 La biblioteca MCP

- `/developers/mcp` lista los servidores MCP que aloja la web y cada uno tiene su ficha en `/developers/mcp/<id>`. Abrir el endpoint (`/mcp/<id>`, que no cambia) en un navegador lleva a su ficha; los clientes MCP lo usan con POST.
- Las herramientas se le piden al propio servidor (`tools/list`, en el mismo proceso); a mano solo van el nombre, la categoría, el resumen, el logo, la escena y los ejemplos ([`catalog.ts`](apps/web/lib/mcp/catalog.ts)). La ficha no copia lo que dice el servidor.
- El índice, inspirado en cursor.directory pero con los colores y las letras de Sol, va en una columna centrada de 960 px. Arriba, el titular centrado, una frase sobre qué son (sin cifras, que cambian) centrados y con `text-balance`, para que ninguna línea quede con una palabra suelta. Mientras haya pocos servidores no hay filtro de categorías: el orden (Destacados, A–Z, Más herramientas) son pestañas subrayadas, con el número de servidores a su derecha, y va en la URL.
- Encima de la lista, un buscador por pregunta: un `InputGroup` de 44 px a todo el ancho, con la chispa a la izquierda y «Escribe qué quieres saber y te decimos qué servidor lo responde». Busca solo, 450 ms después de la última tecla (lo nuevo cancela lo anterior), con un modelo de decisión del AI Gateway (`/api/mcp/preguntar`); la respuesta filtra la lista al servidor que responde y la × la deja entera. Si el modelo duda, debajo dice «Puede que lo responda este servidor.»; si ninguno sirve, en vez de filas, «Ningún servidor responde a eso todavía» («Parece que…» si duda) y la píldora «Créalo con tu agente», que copia un prompt para crear el servidor y proponerlo al repositorio. Al empezar cada búsqueda la lista vuelve a estar entera: un resultado anterior no se queda como respuesta a la pregunta nueva. Mientras espera (como mínimo 1 s), a la derecha «Comprobando…» y la píldora hace `.comprobando` (en `theme.css`): manchas de `brand-yellow` que la cruzan por dentro, sin tocar el borde, como el «Filtering…» de Vercel; con `prefers-reduced-motion` se queda quieto.
- Los servidores son una lista numerada de filas separadas por una línea fina, sin tarjetas: la posición, el logo del servidor en una pieza blanca de 36 px con borde, el nombre, la descripción en una línea y, a la derecha y en mono, cuántas herramientas tiene. Toda la fila es el enlace. Renfe lleva su isotipo oficial (`public/organismos/renfe.png`, con su origen en `sources.json`); el Congreso, el hemiciclo de la portada (`public/congreso/hemiciclo.svg`: los 350 escaños con sus colores resueltos y algo más gruesos, para que se lean a 36 px).
- «Conecta tu agente» es una píldora con los logos de Claude, Cursor y Codex (Lobe Icons, MIT) superpuestos en círculos blancos, el texto y el icono de copiar. Mide 36 px, como `xl`. Al pulsarlo, los logos crecen un 10 % uno tras otro con un muelle (60 ms entre ellos), sin salirse de la píldora, y Claude y Cursor se tiñen de su color (Codex queda negro sobre blanco, con su borde), «Conecta tu agente» sube y deja paso a «¡Copiado!», y el icono de copiar gira hasta un ✓; a los 2,2 s vuelve. Solo se animan transform, opacidad y color, y con `prefers-reduced-motion` cambia sin moverse. Copia una sola frase, como el «Fetch … and follow it» de Vercel: «Conecta Reforma Digital a tu agente. Lee https://…/developers/mcp.md y sigue sus instrucciones.» (en la ficha, con su `.md`). Las órdenes de cada cliente viven en ese Markdown. Sirve a los agentes con terminal o ficheros. Claude.ai y ChatGPT no pueden configurarse solos, así que la ficha les da su propia vía con la URL del servidor, para que no se pegue la de la guía como conector. A su lado va «Para Instinct», la misma píldora con un solo logo, la «I» del logotipo de Instinct, que al copiar queda negra sobre blanco como Codex. Instinct no admite MCP ni sigue instrucciones de una web, así que copia otra frase: la orden de consultar las URL de `/developers/instinct.md`, que la persona le manda.
- La ficha va en dos columnas desde 1024 px. A la izquierda, lo que se lee bajando: logo y nombre, la descripción y, sin caja alrededor, las dos vías de conexión, cada una titulada en peso 500 con los clientes a los que sirve. La primera, para agentes con terminal (Claude Code, Codex, Cursor y VS Code) e Instinct, lleva la píldora, «Para Instinct», «Añadir a Cursor» y «Añadir a VS Code», y la orden o el JSON de cada cliente en un `CodeBlock`. La segunda, para Claude.ai y ChatGPT, explica en una frase dónde se añade el conector personalizado, avisa de que la frase de la píldora no sirve ahí, y da la URL del conector en su propio `CodeBlock` con botón de copiar. Después, las herramientas, como `Collapsible` con sus parámetros en una lista sobre `muted` (nombre y tipo a la izquierda, qué es y su valor por defecto a la derecha, separados por una línea fina, sin cabecera de tabla), y los ejemplos. A la derecha, fija al bajar y de 440 px, la escena del servidor: una imagen PNG a 3x en `lib/mcp/escenas/` (un asistente que pregunta, las herramientas que ha usado y la respuesta con datos ilustrativos), sin sombra y servida tal cual (`unoptimized`), porque el optimizador emborrona el texto. Las escenas no son código de la web: salen de [`escenas-mcp/template.html`](apps/web/escenas-mcp/template.html) (HTML y CSS propios con los colores de Sol, como las imágenes OG) que es la fuente: para cambiarlas se edita ese HTML y se captura cada `[data-escena]` a 3x y sin fondo en `lib/mcp/escenas/<id>.png`. En móvil, la escena va debajo de la descripción.
