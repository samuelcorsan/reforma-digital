import { cn } from '@reforma-digital/design/lib/utils';
import { ButtonLink } from '@reforma-digital/design/ui/button-link';

import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import type { ReactNode } from 'react';

import escenaCongreso from '../../lib/mcp/escenas/congreso.png';

import { Icon } from '../../components/brand/icon';
import { Historia } from '../../components/brand/historia';
import { Header } from '../../components/brand/header';
import { Footer } from '../../components/brand/footer';
import { ProjectScene } from '../../components/brand/project-scene';
import { links } from '../../lib/site';
import { congressBase } from '../../lib/congreso/routes';
import { semicircle } from '../../lib/elecciones/hemicycle';
import { electionsBase } from '../../lib/elecciones/pages';
import {
  absolute,
  organization,
  organizationId,
  pageMetadata,
  siteName,
  websiteId,
} from '../../lib/seo';
import { JsonLd } from '../../components/json-ld';
import { PromptComposer } from '../../components/prompt-composer';

const title = 'Reforma Digital · Lo público, a la altura de las personas';
const description =
  'Iniciativa abierta para hacer más sencillos los trámites con la Administración: extensión para Chrome, actividad del Congreso y código abierto.';

export const metadata: Metadata = pageMetadata({ title, description, path: '/', og: 'portada' });

const free = { '@type': 'Offer', price: '0', priceCurrency: 'EUR' };

const graph = [
  {
    '@type': 'WebSite',
    '@id': websiteId,
    url: absolute('/'),
    name: siteName,
    description,
    inLanguage: 'es-ES',
    publisher: { '@id': organizationId },
  },
  organization,
  {
    '@type': 'SoftwareApplication',
    name: 'Reforma Digital para Chrome',
    description:
      'Extensión que propone otra interfaz en pantallas de DNI, Extranjería, Hacienda y Registro de asociaciones. Los formularios y los envíos siguen en la sede oficial.',
    applicationCategory: 'BrowserApplication',
    operatingSystem: 'Google Chrome',
    downloadUrl: links.install,
    license: links.license,
    isAccessibleForFree: true,
    offers: free,
    publisher: { '@id': organizationId },
  },
];

const titularSeccion = 'm-0 font-heading text-fluid-32-52 leading-1.05 font-normal';
const entradilla = 'm-0 text-fluid-17-19 leading-1.6';
const enlaceTexto = 'flex min-h-11 w-fit items-center gap-2 underline underline-offset-em-25';
const aire = 'scroll-mt-20 pt-24 max-[480px]:pt-16';
const contenedor = 'mx-auto max-w-(--container-content) px-(--page-gutter)';
const seccion = `${aire} ${contenedor}`;
const amarillo =
  'bg-[radial-gradient(100%_100%_at_100%_0%,color-mix(in_oklch,var(--brand-yellow),var(--background)_60%)_0%,transparent_70%),linear-gradient(150deg,var(--brand-yellow)_35%,color-mix(in_oklch,var(--brand-yellow),var(--brand-orange)_55%)_100%)]';
const rojo = 'gradient-brand text-background';

/** Imagen decorativa arriba y texto debajo. `quieta` no sube la miniatura (la API). */
function Proyecto({
  titulo,
  texto,
  enlace,
  fondo,
  quieta = false,
  children,
}: {
  titulo: string;
  texto: string;
  enlace: { href: string; texto: string };
  fondo: string;
  quieta?: boolean;
  children: ReactNode;
}) {
  const interno = enlace.href.startsWith('/');
  return (
    <Historia className="group flex w-[min(80vw,344px)] shrink-0 snap-start flex-col overflow-hidden rounded-20 border border-border [--mov:1] [@media(prefers-reduced-motion:_reduce)]:[--mov:0]">
      <div className={cn('aspect-4/3 overflow-hidden select-none', fondo)} aria-hidden="true">
        <div
          className={cn(
            'h-full',
            !quieta &&
              'transition-transform duration-200 ease-(--ease-brand) group-focus-within:[transform:translateY(calc(var(--translate-6px)_*_-1_*_var(--mov)))] [@media(hover:_hover)_and_(pointer:_fine)]:group-hover:[transform:translateY(calc(var(--translate-6px)_*_-1_*_var(--mov)))]',
          )}
        >
          {children}
        </div>
      </div>
      <div className="flex flex-1 flex-col items-start gap-2 p-6">
        <h3 className="m-0 font-heading text-2xl leading-1.15 font-normal">{titulo}</h3>
        <p className="m-0 text-(--text-secondary)">{texto}</p>
        <ButtonLink
          variant="outline"
          size="xl"
          className="mt-auto"
          href={interno ? undefined : enlace.href}
          render={interno ? <Link href={enlace.href} /> : undefined}
        >
          {enlace.texto}
          {!interno && <Icon name="externo" size={16} />}
        </ButtonLink>
      </div>
    </Historia>
  );
}

/**
 * La historia del MCP sobre su escena: un fondo vacía el hilo y cada pieza vuelve recortada de la
 * misma imagen. Recorte en % de la miniatura (4:3 con `object-contain`: la escena, casi cuadrada,
 * ocupa el 75,6 % del ancho, centrada) y momento en que entra, en ms.
 */
const escenaMcp = [
  [9.69, 15.46, 80.49, 20.35, 500], // La pregunta.
  [21.9, 75.39, 71.58, 15.55, 1700], // «Ha usado»…
  [21.9, 50.48, 71.58, 25, 1760], // …buscar_votaciones…
  [21.9, 31.01, 71.58, 49.85, 1820], // …y ver_votacion.
  [30.81, 15.46, 24.87, 15.41, 2900], // La votación.
] as const;

const hemiciclo = semicircle();
// El radio de fuera, que es también el centro en x y la base en y; la fila de dentro está al 40 %.
const radio = hemiciclo.label.x;

/**
 * Los 350 escaños como un sol que sale: rojo, naranja y amarillo de dentro afuera. El color va por
 * filas, no por cuñas, para que no parezca el reparto de nadie.
 */
function Hemiciclo() {
  return (
    <svg viewBox={hemiciclo.box} className="block w-full">
      {hemiciclo.points.map(([x, y]) => {
        const fila = (Math.hypot(x - radio, y - radio) / radio - 0.4) / 0.6;
        const tono =
          fila < 0.5
            ? `color-mix(in oklch, var(--brand-orange) ${Math.round(fila * 200)}%, var(--brand))`
            : `color-mix(in oklch, var(--brand-yellow) ${Math.round(fila * 200 - 100)}%, var(--brand-orange))`;
        return (
          <circle
            key={`${x} ${y}`}
            cx={x}
            cy={y}
            r="6.5"
            fill={tono}
            className="miniatura-escano"
            style={{ '--retraso': fila.toFixed(4) }}
          />
        );
      })}
    </svg>
  );
}

function Papeleta() {
  return (
    <div className="grid h-full place-items-center">
      <div className="relative h-39 w-58">
        <div className="miniatura-papeleta-fondo absolute inset-0 translate-x-3 -translate-y-2 rotate-6 rounded-xl bg-background/60" />
        <div className="miniatura-papeleta absolute inset-0 flex -rotate-3 items-center gap-5 rounded-xl bg-background p-5 text-foreground shadow-(--shadow-overlay)">
          <p className="m-0 font-heading text-6xl leading-none">29N</p>
          <div className="grid flex-1 gap-3">
            {[1, 2, 3].map((casilla) => (
              <span key={casilla} className="flex items-center gap-2">
                <span
                  className={cn(
                    'grid size-4 shrink-0 place-items-center rounded-4 border border-foreground/30',
                    casilla === 2 && 'miniatura-marca border-brand bg-brand text-background',
                  )}
                >
                  {casilla === 2 && <Icon name="hecho" size={10} />}
                </span>
                <span className="h-1.5 flex-1 rounded-full bg-foreground/15" />
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function Peticion() {
  return (
    <pre className="m-0 h-full overflow-hidden rounded-t-2xl bg-foreground p-4 font-mono text-xs leading-1.7 text-background">
      <span className="flex items-center gap-2">
        <span>
          <span className="text-brand-yellow">GET</span> /api/congreso
        </span>
        <span className="miniatura-api-envio inline-flex text-brand-yellow">
          <Icon name="enviar" size={16} />
        </span>
      </span>
      <span className="miniatura-api-json block" style={{ '--i': 0 }}>{`
{
  "version": 1,`}</span>
      <span className="miniatura-api-json block" style={{ '--i': 1 }}>{`  "atribucion": {
    "origen": "Escaño Abierto",
    "licencia": "CC BY 4.0", …
  },`}</span>
      <span className="miniatura-api-json block" style={{ '--i': 2 }}>{`  "endpoints": [
    "votaciones",
    "preguntas",
    "sesiones", …
  ], …
}`}</span>
    </pre>
  );
}

export default function HomePage() {
  return (
    <>
      <JsonLd graph={graph} />
      <Header />
      <main id="main" tabIndex={-1} className="pb-24 max-[480px]:pb-16">
        <section
          className={cn(
            rojo,
            'relative m-2 flex min-h-152 flex-col items-center justify-center gap-6 rounded-28 px-(--page-gutter) pt-12 pb-31 text-center [--ring:var(--foreground)] max-[480px]:bg-size-portada-movil max-[480px]:bg-bottom max-[480px]:bg-no-repeat',
          )}
          aria-labelledby="in-titulo"
        >
          <h1
            id="in-titulo"
            className="m-0 max-w-[18ch] font-heading text-fluid-36-72 leading-1.06 font-normal"
          >
            Lo público, a la altura de las personas.
          </h1>
          <p className={cn(entradilla, 'max-w-[62ch]')}>
            Herramientas gratuitas y de código abierto: una extensión que hace más fáciles de usar
            las webs oficiales, y la actividad del Congreso y las elecciones con datos oficiales.
          </p>
          <ButtonLink
            href="#proyectos"
            variant="secondary"
            size="xl"
            className="absolute inset-x-0 bottom-6 mx-auto w-fit"
          >
            Conoce los proyectos <Icon name="abajo" size={16} />
          </ButtonLink>
        </section>

        <section id="proyectos" className={aire} aria-labelledby="in-proyectos-titulo">
          <header className={cn(contenedor, 'mb-12 grid justify-items-center gap-5 text-center')}>
            <h2 id="in-proyectos-titulo" className={titularSeccion}>
              Los proyectos
            </h2>
            <p className={cn(entradilla, 'max-w-[60ch] text-(--text-secondary)')}>
              Son experimentales: las probamos y las mejoramos en comunidad.
            </p>
          </header>
          <ul className="m-0 flex snap-x snap-mandatory list-none gap-6 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden pt-0 px-gutter-wide pb-4 [scroll-padding-inline:max(var(--page-gutter),_calc((100%_-_var(--container-content))_/_2_+_var(--page-gutter)))] xl:mx-auto xl:max-w-[calc(var(--container-content)+48px)] xl:scroll-px-12 xl:px-12 xl:[mask-image:linear-gradient(to_right,transparent,black_48px,black_calc(100%_-_48px),transparent)]">
            <Proyecto
              titulo="MCP"
              texto="Servidores MCP para que tu asistente consulte datos públicos de España: el Congreso, Renfe y más. De solo lectura y sin clave."
              enlace={{ href: '/developers/mcp', texto: 'Ver los servidores' }}
              fondo="bg-muted"
            >
              <div className="relative h-full">
                <Image
                  src={escenaCongreso}
                  alt=""
                  unoptimized
                  fill
                  sizes="344px"
                  className="object-contain"
                />
                <span className="miniatura-mcp-vacio absolute inset-[9.69%_15.46%_24.87%_15.41%] bg-muted opacity-0" />
                {escenaMcp.map(([arriba, derecha, abajo, izquierda, entra]) => (
                  <Image
                    key={entra}
                    src={escenaCongreso}
                    alt=""
                    unoptimized
                    fill
                    sizes="344px"
                    className="miniatura-mcp-capa origin-(--origen) object-contain [clip-path:var(--recorte)]"
                    style={{
                      '--recorte': `inset(${arriba}% ${derecha}% ${abajo}% ${izquierda}%)`,
                      '--origen': `${(izquierda + 100 - derecha) / 2}% ${(arriba + 100 - abajo) / 2}%`,
                      '--entra': `${entra}ms`,
                    }}
                  />
                ))}
              </div>
            </Proyecto>
            <Proyecto
              titulo="El Congreso"
              texto="Consulta qué se debate, cómo se vota y quién te representa, con enlaces a las fuentes oficiales."
              enlace={{ href: congressBase, texto: 'Abrir El Congreso' }}
              fondo="border-b border-border"
            >
              <div className="flex h-full items-end px-5">
                <Hemiciclo />
              </div>
            </Proyecto>
            <Proyecto
              titulo="API"
              texto="Votaciones, preguntas, Diarios de Sesiones y datasets del Congreso, en abierto."
              enlace={{ href: '/developers/api', texto: 'Leer la documentación' }}
              fondo={amarillo}
              quieta
            >
              <div className="h-full px-6 pt-6">
                <Peticion />
              </div>
            </Proyecto>
            <Proyecto
              titulo="Elecciones"
              texto="Las generales con datos oficiales: lo que deja la legislatura, cómo se reparten los 350 escaños, cuarenta y nueve años de elecciones y las encuestas."
              enlace={{ href: electionsBase, texto: 'Ver las elecciones' }}
              fondo={rojo}
            >
              <Papeleta />
            </Proyecto>
            <Proyecto
              titulo="Extensión para Chrome"
              texto="Prueba otra interfaz en pantallas de DNI, Extranjería, Hacienda y Registro de asociaciones. Los formularios y los envíos siguen en la sede oficial."
              enlace={{ href: links.install, texto: 'Descargar la extensión' }}
              fondo="bg-muted"
            >
              <div className="h-full px-6 pt-6">
                <ProjectScene />
              </div>
            </Proyecto>
          </ul>
        </section>

        <section id="iniciativa" className={seccion} aria-labelledby="in-idea">
          <div className="grid grid-cols-2 gap-16 max-[800px]:grid-cols-1 max-[800px]:gap-8">
            <div className="grid content-start justify-items-start gap-5">
              <h2 id="in-idea" className={titularSeccion}>
                La iniciativa
              </h2>
              <Link className={enlaceTexto} href="/equipo">
                Conoce al equipo
              </Link>
            </div>
            <div className="grid content-start gap-6 text-(--text-secondary)">
              <p className={entradilla}>
                Pedir una cita, buscar una ayuda o responder a una notificación empieza, muchas
                veces, con una pantalla que cuesta entender. Queremos que las webs públicas
                acompañen a quien las usa: qué necesitas, dónde estás y cuál es el siguiente paso.
              </p>
              <p className={entradilla}>
                Empezamos con herramientas que podemos probar y mejorar en comunidad. El horizonte
                es llevar esas mejoras a las propias sedes, con un sistema de diseño público y
                abierto que sus equipos puedan reutilizar. Somos un proyecto independiente, sin
                vinculación con la Administración.
              </p>
            </div>
          </div>
        </section>

        <section
          id="participar"
          className={cn(seccion, 'grid justify-items-center gap-5 text-center')}
          aria-labelledby="in-comunidad-titulo"
        >
          <h2 id="in-comunidad-titulo" className={titularSeccion}>
            Cómo contribuir
          </h2>
          <p className={cn(entradilla, 'max-w-[60ch] text-(--text-secondary)')}>
            Cuéntanos dónde te atascaste o qué cambiarías abriendo una issue en GitHub. No hace
            falta programar. Es pública: no incluyas datos personales.
          </p>
          <div className="mt-3 w-full max-w-[760px] min-w-0">
            <PromptComposer />
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
