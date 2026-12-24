import { useRef, useState } from 'react';
import { MagnifyingGlassIcon } from '@phosphor-icons/react/dist/ssr/MagnifyingGlass';
import { Input } from '@reforma-digital/design/ui/input';
import { Button } from '@reforma-digital/design/ui/button';

type Match = { url: string; meta: { title: string } };
type Pagefind = {
  search: (value: string) => Promise<{ results: { data: () => Promise<Match> }[] }>;
};
const script = '/pagefind/pagefind.js';

export default function Search() {
  const [hits, setHits] = useState<Match[]>([]);
  const [status, setStatus] = useState('');
  const current = useRef(0);
  async function search(value: string) {
    const n = ++current.current;
    setHits([]);
    setStatus('Buscando…');
    try {
      const engine: Pagefind = await import(/* @vite-ignore */ script);
      const { results } = await engine.search(value);
      const matches = await Promise.all(results.slice(0, 8).map((r) => r.data()));
      if (n !== current.current) return;
      setHits(matches);
      setStatus(
        matches.length
          ? `Resultados mostrados: ${matches.length}`
          : 'Sin resultados. Prueba con otra palabra.',
      );
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      if (n === current.current) setStatus('La búsqueda ha fallado. Vuelve a intentarlo.');
    }
  }
  return (
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        const q = new FormData(e.currentTarget).get('q');
        if (typeof q === 'string' && q.trim()) void search(q.trim());
      }}
    >
      <div data-slot="municipal-search">
        <Input
          name="q"
          type="search"
          required
          aria-label="Buscar en la web municipal"
          placeholder="Buscar en el municipio"
          onChange={() => {
            current.current++;
            setHits([]);
            setStatus('');
          }}
        />
        <Button type="submit" size="icon-lg" aria-label="Buscar">
          <MagnifyingGlassIcon aria-hidden />
        </Button>
      </div>
      <div role="status">{status}</div>
      {hits.map((hit) => (
        <a href={hit.url} key={hit.url}>
          {hit.meta.title}
        </a>
      ))}
    </form>
  );
}
