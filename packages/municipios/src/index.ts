import { z } from 'zod';

export const slug = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);
const route = z
  .string()
  .max(240)
  .regex(/^[a-z0-9]+(?:[-/][a-z0-9]+)*$/)
  .refine((v) => !/^(index|pagefind|media)(?:\/|$)/.test(v), 'Ruta reservada');
const text = z.string().trim().min(1);
const url = z.url({ protocol: /^https$/ });
export const link = z.object({
  label: text,
  href: z.union([url, z.string().regex(/^\/(?:[a-z0-9]+(?:[-/][a-z0-9]+)*)?$/)]),
});
export const identity = z.object({
  name: text,
  province: text,
  official: url,
  office: url,
  crest: link.optional(),
  origin: z.url({ protocol: /^https?$/ }).refine((v) => new URL(v).origin === v),
});
export const kinds = {
  pagina: 'Página',
  tramite: 'Trámite',
  noticia: 'Noticia',
  bando: 'Bando',
  evento: 'Evento',
  turismo: 'Turismo',
  persona: 'Corporación',
  servicio: 'Directorio',
};
export const icons = [
  'documento',
  'edificio',
  'calendario',
  'empleo',
  'aviso',
  'mapa',
  'telefono',
  'carpeta',
  'personas',
  'tramite',
] as const;
export const mediaSchema = z.object({
  filename: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]*\.(?:jpg|jpeg|png|webp|pdf)$/i),
  alt: text,
  credit: text,
  source: url,
});
export type Media = z.infer<typeof mediaSchema>;
const listKind = z.custom<keyof typeof kinds>(
  (value) => typeof value === 'string' && Object.hasOwn(kinds, value),
);
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => (v === '' ? null : v), schema.nullish());
const destination = link.extend({ icon: z.enum(icons).nullish() });
const blocks = z.discriminatedUnion('blockType', [
  z.object({ blockType: z.literal('texto'), heading: optional(text), body: text }),
  z.object({ blockType: z.literal('aviso'), heading: text, body: text }),
  z.object({
    blockType: z.literal('enlaces'),
    heading: text,
    featured: z.boolean().optional(),
    items: z.array(destination).min(1),
  }),
  z.object({
    blockType: z.literal('guia'),
    heading: text,
    options: z
      .array(
        z.object({
          title: text,
          fact: optional(text),
          body: text,
          items: z.array(destination),
        }),
      )
      .min(1),
  }),
  z.object({ blockType: z.literal('listado'), heading: text, category: listKind }),
  z.object({ blockType: z.literal('archivo'), media: mediaSchema }),
]);
export const contact = z.object({
  address: optional(text),
  phone: optional(z.string().regex(/^\+?[0-9 ]{6,20}$/)),
  email: optional(z.email()),
  hours: optional(text),
  menu: z.array(link).min(1),
  image: mediaSchema.nullish(),
});
export const pageSchema = z
  .object({
    slug: route,
    title: text,
    summary: text,
    kind: listKind,
    source: url,
    date: z.iso.date(),
    updated: z.iso.date().optional(),
    until: optional(z.iso.date()),
    settings: contact.nullish(),
    blocks: z.array(blocks).nullish(),
  })
  .refine((p) => !p.until || p.until >= p.date, 'La vigencia termina antes de la fecha inicial');
export type Page = z.infer<typeof pageSchema>;
export const pathOf = (p: Page) => (p.slug === 'inicio' ? '/' : '/' + p.slug);
export const mdPath = (p: Page) => (p.slug === 'inicio' ? '/index' : pathOf(p)) + '.md';
export const fecha = (date: string) =>
  new Intl.DateTimeFormat('es-ES', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(date));
export function portal(config: unknown, input: unknown) {
  const site = identity.parse(config);
  const pages = pageSchema
    .safeExtend({
      _status: z.literal('published').optional(),
      validation: z.literal('verified').optional(),
    })
    .array()
    .parse(input);
  const home = pages.find((p) => p.slug === 'inicio');
  if (pages.some((p) => p.slug !== 'inicio' && p.settings))
    throw Error('Solo la portada admite configuración');
  if (!home?.settings) throw Error('Falta la portada publicada o su configuración');
  const settings = home.settings;
  const routes = new Set(pages.map(pathOf));
  if (routes.size !== pages.length) throw Error('Hay rutas repetidas');
  for (const p of pages) {
    const links =
      p.blocks?.flatMap((b) => {
        if (b.blockType === 'guia') return b.options.flatMap((o) => o.items);
        return b.blockType === 'enlaces' ? b.items : [];
      }) ?? [];
    for (const l of [...links, ...(p.settings?.menu ?? [])]) {
      if (l.href.startsWith('/') && !routes.has(l.href))
        throw Error(`Enlace roto en ${p.slug}: ${l.href}`);
    }
    if (p.slug.includes('/') && !routes.has(pathOf(p).slice(0, pathOf(p).lastIndexOf('/'))))
      throw Error('Falta la sección de ' + p.slug);
  }
  if (settings.image?.filename.toLowerCase().endsWith('.pdf'))
    throw Error('La portada necesita una fotografía');
  return { site, pages, settings };
}
export type Portal = ReturnType<typeof portal>;
export function entries(pages: Page[], category: Page['kind'], page: Page) {
  return pages
    .filter((p) => p.kind === category && p.slug !== page.slug && p.slug !== 'inicio')
    .sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title, 'es'));
}
export function files(p: Page) {
  return [
    ...(p.settings?.image ? [p.settings.image] : []),
    ...(p.blocks ?? []).flatMap((b) => (b.blockType === 'archivo' ? [b.media] : [])),
  ];
}
export function highlight(pages: Page[], href: string) {
  const page = pages.find((candidate) => pathOf(candidate) === href);
  if (!page) return;
  const image = files(page).find((file) => !file.filename.toLowerCase().endsWith('.pdf'));
  return { summary: page.summary, image };
}
// Los créditos importados se conservan intactos en la biblioteca y en el historial.
export const mediaCredit = (m: Media) => m.credit.replaceAll(' · ', ', ');
export const contactLines = (s: Portal['settings']) =>
  [s.address, s.phone, s.email, s.hours].filter(Boolean).join('\n\n');
export function markdown({ pages, site, settings }: Portal, page: Page) {
  const absolute = (href: string) => new URL(href, site.origin).href;
  const clean = (s: string) => s.replace(/[\\[\]<>*_`]/g, '\\$&');
  const anchor = (label: string, href: string) => `[${clean(label)}](<${absolute(href)}>)`;
  const media = (m: Media) =>
    anchor(m.alt, '/media/' + m.filename) + ' (' + anchor(mediaCredit(m), m.source) + ')';
  const lines = [
    '# ' + clean(page.title),
    site.name + ' (propuesta independiente)',
    clean(page.summary),
    'Fecha: ' + page.date,
    ...(page.until ? ['Vigencia hasta ' + page.until] : []),
    'Actualización: ' + (page.updated ?? page.date),
    anchor('Fuente oficial', page.source),
  ];
  if (page.settings?.image) lines.push(media(page.settings.image));
  for (const b of page.blocks ?? []) {
    if ('heading' in b && b.heading) lines.push('## ' + clean(b.heading));
    switch (b.blockType) {
      case 'texto':
      case 'aviso':
        lines.push(clean(b.body));
        break;
      case 'archivo':
        lines.push(media(b.media));
        break;
      case 'guia':
        for (const o of b.options) {
          lines.push('### ' + clean(o.title), ...(o.fact ? [clean(o.fact)] : []), clean(o.body));
          if (o.items.length)
            lines.push(o.items.map((l) => '- ' + anchor(l.label, l.href)).join('\n'));
        }
        break;
      case 'listado':
        lines.push(
          entries(pages, b.category, page)
            .map(
              (item) =>
                '- ' +
                item.date +
                ' – ' +
                anchor(item.title, pathOf(item)) +
                '  \n  ' +
                clean(item.summary),
            )
            .join('\n') || 'Sin entradas publicadas.',
        );
        break;
      case 'enlaces':
        lines.push(
          b.items
            .map((i) => {
              const feature = b.featured && highlight(pages, i.href);
              const line = '- ' + anchor(i.label, i.href);
              if (!feature) return line;
              return (
                line +
                '  \n  ' +
                clean(feature.summary) +
                (feature.image ? '  \n  ' + media(feature.image) : '')
              );
            })
            .join('\n'),
        );
        break;
    }
  }
  lines.push(
    '## Ayuntamiento',
    clean(contactLines(settings)),
    anchor('Sede electrónica', site.office),
    anchor('Web municipal', site.official),
    ...settings.menu.map((l) => anchor(l.label, l.href)),
  );
  return lines.join('\n\n') + '\n';
}
