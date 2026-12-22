import { expect, it } from 'vitest';
import { markdown, portal } from './index';

const official = 'https://villa.example.org';
const config = { origin: official, official, office: official, province: 'Cáceres', name: 'Villa' };
const home = {
  slug: 'inicio',
  title: 'Villa',
  summary: 'Portal municipal',
  kind: 'pagina',
  source: official,
  date: '2026-01-15',
  settings: { menu: [{ label: 'Inicio', href: '/' }] },
};
it('rechaza rutas ambiguas, enlaces rotos, protocolos no públicos y archivos fuera de medios', () => {
  expect(() => portal(config, [home, home])).toThrow();
  expect(() =>
    portal(config, [home, { ...home, settings: null, slug: 'a'.repeat(253) }]),
  ).toThrow();
  for (const href of ['/inexistente', '//example.org', 'javascript:alert(1)']) {
    expect(() =>
      portal(config, [{ ...home, settings: { menu: [{ label: 'Enlace', href }] } }]),
    ).toThrow();
  }
  expect(() =>
    portal(config, [
      {
        ...home,
        settings: {
          ...home.settings,
          image: { filename: '../privado.jpg', alt: 'Foto', source: official, credit: 'Villa' },
        },
      },
    ]),
  ).toThrow();
});
it('mantiene avisos y enlaces absolutos sin proyectar datos internos', () => {
  const data = portal(config, [
    {
      ...home,
      owner: 'privado',
      blocks: [{ blockType: 'aviso', heading: 'Aviso', body: 'Cambio de horario' }],
    },
  ]);
  const page = data.pages[0];
  if (!page) throw Error('Falta la portada');
  expect(JSON.stringify(data)).not.toContain('privado');
  expect(markdown(data, page)).toContain('Cambio de horario');
  expect(markdown(data, page)).toContain(official + '/');
});

it('impide publicar borradores o material pendiente de contraste desde la semilla', () => {
  expect(() => portal(config, [{ ...home, _status: 'draft' }])).toThrow();
  expect(() => portal(config, [{ ...home, validation: 'pending' }])).toThrow();
});

it('los destacados leen la entradilla y la primera foto de la ficha enlazada', () => {
  const links = [{ label: 'Visita la plaza', href: '/plaza' }];
  const media = {
    filename: 'plaza.webp',
    alt: 'Vista de la plaza',
    source: official,
    credit: 'Villa',
  };
  const data = portal(config, [
    {
      ...home,
      blocks: [{ blockType: 'enlaces', heading: 'Turismo', items: links, featured: true }],
    },
    {
      ...home,
      slug: 'plaza',
      settings: null,
      title: 'Plaza',
      summary: 'Junto al mercado.',
      blocks: [
        { blockType: 'archivo', media: { ...media, filename: 'plano.pdf' } },
        { blockType: 'archivo', media },
      ],
    },
  ]);
  const [page] = data.pages;
  if (!page) throw Error('Falta la portada');
  const source = markdown(data, page);
  expect(source).toContain('Junto al mercado.');
  expect(source).toContain(official + '/media/plaza.webp');
  expect(source).not.toContain('plano.pdf');
});

it('publica las opciones de la guía con sus datos y valida los destinos internos', () => {
  const guide = (href: string) => ({
    ...home,
    blocks: [
      {
        blockType: 'guia',
        heading: 'Recorridos',
        options: [
          {
            title: 'La ruta',
            fact: '3 km',
            body: 'Parte de la plaza.',
            items: [{ label: 'Mapa', href }],
          },
        ],
      },
    ],
  });
  expect(() => portal(config, [guide('/inexistente')])).toThrow('Enlace roto');
  const data = portal(config, [guide('/')]);
  const [page] = data.pages;
  if (!page) throw Error('Falta la portada');
  const source = markdown(data, page);
  expect(source).toContain('### La ruta\n\n3 km\n\nParte de la plaza.');
  expect(source).toContain('[Mapa](<' + official + '/>)');
});
