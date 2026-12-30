import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@reforma-digital/design/ui/table';
import { Header } from '../../../../components/brand/header';
import { Footer } from '../../../../components/brand/footer';
import { CodeBlock, type Sample } from '../../../../components/code-block';
import { ApiFrame, TryIt, type ApiGroup } from '../../../../components/developers/api-reference';
import { JsonLd } from '../../../../components/json-ld';
import { breadcrumbs, pageMetadata, webPage } from '../../../../lib/seo';
import {
  apiBase,
  auth,
  cache,
  curl,
  description,
  endpoints,
  errors,
  intro,
  license,
  pagination,
  title,
  type Endpoint,
} from '../../../../lib/developers/api';
import { Texto } from '../../../../components/developers/texto';

export const metadata: Metadata = pageMetadata({
  title,
  description,
  path: '/developers/api',
  og: 'api',
});

const graph = [
  webPage({ name: title, description, path: '/developers/api' }),
  breadcrumbs('API', '/developers/api'),
];

function request(endpoint: Endpoint): Sample[] {
  const url = `${apiBase}${endpoint.example}`;
  if (endpoint.download) return [{ label: 'curl', lang: 'bash', code: curl(endpoint) }];
  return [
    { label: 'curl', lang: 'bash', code: curl(endpoint) },
    {
      label: 'JavaScript',
      lang: 'javascript',
      code: `const res = await fetch('${url}');\nconst datos = await res.json();`,
    },
    {
      label: 'Python',
      lang: 'python',
      code: `import requests\n\ndatos = requests.get('${url}').json()`,
    },
  ];
}

const response = (code: string): Sample[] => [{ label: 'Respuesta 200', lang: 'json', code }];

const groups: ApiGroup[] = [
  {
    title: 'Empezar',
    links: [
      ['introduccion', 'Introducción'],
      ['autenticacion', 'Autenticación'],
      ['paginacion', 'Paginación'],
    ],
  },
  { title: 'Endpoints', links: endpoints.map(({ id, title: label }) => [id, label]) },
  {
    title: 'Referencia',
    links: [
      ['errores', 'Errores'],
      ['cache', 'Caché'],
      ['licencia', 'Licencia y atribución'],
    ],
  },
];

const mono = 'font-mono text-em-90';
const subheading = 'mt-8 mb-3 text-sm font-semibold';

function EndpointSection({ endpoint }: { endpoint: Endpoint }) {
  return (
    <section id={endpoint.id} className="scroll-mt-24 border-t border-border py-12">
      <TryIt
        endpoint={endpoint}
        intro={
          <>
            <h2 className="mb-4 font-heading text-3xl leading-tight">{endpoint.title}</h2>
            <p className="max-w-[65ch] text-muted-foreground">
              <Texto text={endpoint.text} />
            </p>
          </>
        }
        response={
          endpoint.response ? (
            <>
              <h3 className={subheading}>Respuesta</h3>
              <CodeBlock fill samples={response(endpoint.response)} />
            </>
          ) : undefined
        }
      >
        <CodeBlock samples={request(endpoint)} />
      </TryIt>
    </section>
  );
}

function Doc({ id, title, children }: { id: string; title: ReactNode; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-24 border-t border-border py-12">
      <h2 className="mb-4 font-heading text-3xl leading-tight">{title}</h2>
      {children}
    </section>
  );
}

export default function Api() {
  const votaciones = endpoints.find(({ id }) => id === 'votaciones');
  return (
    <>
      <JsonLd graph={graph} />
      <Header current="/developers/api" />
      <ApiFrame groups={groups}>
        <section id="introduccion" className="scroll-mt-24 pb-12">
          <h1 className="mb-6 font-heading text-fluid-36-60 leading-1.1">{title}</h1>
          <p className="mb-8 max-w-[65ch] text-lg leading-relaxed text-muted-foreground">{intro}</p>
          <CodeBlock samples={[{ label: 'URL base', lang: 'text', code: apiBase }]} />
        </section>

        <Doc id="autenticacion" title="Autenticación">
          <p className="max-w-[65ch] text-muted-foreground">
            <Texto text={auth} />
          </p>
          {votaciones && <CodeBlock samples={request(votaciones)} />}
        </Doc>

        <Doc id="paginacion" title="Paginación">
          <p className="max-w-[65ch] text-muted-foreground">
            <Texto text={pagination.text} />
          </p>
          <CodeBlock samples={response(pagination.example)} />
          <p className="max-w-[65ch] text-muted-foreground">
            <Texto text={pagination.after} />
          </p>
        </Doc>

        {endpoints.map((endpoint) => (
          <EndpointSection key={endpoint.id} endpoint={endpoint} />
        ))}

        <Doc id="errores" title="Errores">
          <p className="max-w-[65ch] text-muted-foreground">
            <Texto text={errors.text} />
          </p>
          <Table variant="muted" className="my-4">
            <TableHeader>
              <TableRow>
                <TableHead>Código</TableHead>
                <TableHead className="w-full">Descripción</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {errors.codes.map(([code, text]) => (
                <TableRow key={code}>
                  <TableCell>
                    <code className={mono}>{code}</code>
                  </TableCell>
                  <TableCell className="whitespace-normal">{text}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Doc>

        <Doc id="cache" title="Caché">
          <p className="max-w-[65ch] text-muted-foreground">
            <Texto text={cache.text} />
          </p>
          <CodeBlock samples={[{ label: 'curl', lang: 'bash', code: cache.example }]} />
        </Doc>

        <Doc id="licencia" title="Licencia y atribución">
          <p className="max-w-[65ch] text-muted-foreground">
            <Texto text={license} />
          </p>
        </Doc>
      </ApiFrame>
      <Footer />
    </>
  );
}
