import { codeToTokens, type BundledLanguage } from 'shiki';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@reforma-digital/design/ui/tabs';
import { cn } from '@reforma-digital/design/lib/utils';
import { CopyButton } from './copy-button';

export type Sample = { label: string; lang: BundledLanguage | 'text'; code: string };

const frame = 'overflow-hidden rounded-2xl bg-foreground text-background';
const bar =
  'border-b border-background/15 px-4 font-mono text-xs uppercase tracking-wider text-background/70';

// Se resalta en el servidor: el navegador recibe HTML coloreado sin cargar Shiki.
async function Code({ label, lang, code, fill }: Sample & { fill?: boolean }) {
  const { tokens } = await codeToTokens(code, { lang, theme: 'vitesse-dark' });
  return (
    <div className={cn('flex items-start', fill && 'min-h-0 flex-1')}>
      <pre
        className={cn(
          'min-w-0 flex-1 overflow-x-hidden overflow-y-auto p-4 font-mono text-13 leading-relaxed whitespace-pre-wrap wrap-anywhere',
          fill ? 'min-h-0 max-h-[calc(100dvh-18rem)]' : 'max-h-48',
        )}
      >
        <code>
          {tokens.map((line, i) => (
            <span key={i}>
              {i > 0 && '\n'}
              {line.map((token, j) => (
                <span key={j} className="text-(--color)" style={{ '--color': token.color }}>
                  {token.content}
                </span>
              ))}
            </span>
          ))}
        </code>
      </pre>
      <CopyButton label={label} code={code} />
    </div>
  );
}

export function CodeBlock({ samples, fill }: { samples: Sample[]; fill?: boolean }) {
  const [first] = samples;
  if (samples.length === 1 && first)
    return (
      <figure className={cn('my-4', frame, fill && 'mb-0 flex min-h-0 flex-1 flex-col')}>
        <figcaption className={`${bar} py-3`}>{first.label}</figcaption>
        <Code {...first} fill={fill} />
      </figure>
    );
  return (
    // Las pestañas van fuera del marco en tinta: sobre él no se leerían sin retocarlas.
    <Tabs defaultValue={first?.label} className="my-4">
      <TabsList variant="line">
        {samples.map(({ label }) => (
          <TabsTrigger key={label} value={label}>
            {label}
          </TabsTrigger>
        ))}
      </TabsList>
      <div className="grid">
        {samples.map((sample) => (
          <TabsContent key={sample.label} value={sample.label} className="[grid-area:1/1]">
            <div className={frame}>
              <Code {...sample} />
            </div>
          </TabsContent>
        ))}
      </div>
    </Tabs>
  );
}
