// @vitest-environment node
// Paridad del tablón con el contrato de origen: un feed truncado o mal cerrado no
// puede pasar por un listado completo, y la fecha corta RFC 822 que acepta Go
// (02 Jan 06 15:04 MST) se lee igual.
import { describe, expect, it } from 'vitest';
import { SourceError } from '@reforma-digital/mcp/comun';
import { parsearFeed } from './tablon-parse';

const enc = (s: string) => new TextEncoder().encode(s);
const CAMBIADO = /La web del Ayuntamiento ha cambiado/;
const item =
  '<item><title>t MEJD2026000007</title><link>https://x</link><guid>https://x</guid><category>Edictos Municipales</category></item>';

describe('Tablón: XML mal formado y pubDate de origen (S4, paridad Go)', () => {
  it('rechaza un feed truncado o mal cerrado en vez de devolver avisos parciales', () => {
    const casos = [
      `<?xml version="1.0" encoding="UTF-8"?><channel><title>Canal</title>${item}`, // sin </channel>
      `<?xml version="1.0" encoding="UTF-8"?><channel><title>Canal</title>${item}<item><title>cortado</title><link>https://y</link>`,
      `<?xml version="1.0" encoding="UTF-8"?><channel><title>Canal</title>${item}</chanel>`,
    ];
    for (const doc of casos) {
      let error: unknown;
      try {
        parsearFeed(enc(doc));
      } catch (e) {
        error = e;
      }
      expect(error, doc).toBeInstanceOf(SourceError);
      expect((error as Error).message, doc).toMatch(CAMBIADO);
    }
  });

  it('acepta el pubDate RFC822 corto que acepta Go (02 Jan 06 15:04 MST)', () => {
    const doc = `<?xml version="1.0" encoding="UTF-8"?><channel><title>Canal</title><item><title>t</title><link>https://x</link><guid>https://x</guid><category>Edictos Municipales</category><pubDate>10 Dec 26 00:00 GMT</pubDate></item></channel>`;
    const feed = parsearFeed(enc(doc));
    expect(feed.avisos).toHaveLength(1);
    expect(feed.avisos[0]?.publicado_en).toBe('2026-12-10T00:00:00Z');
  });
});
