import { notFound } from 'next/navigation';
import { ConsultaCnmv, type ConsultaParams } from '../../../../../../components/mcp/consulta-cnmv';

export default async function Page({ searchParams }: { searchParams: Promise<ConsultaParams> }) {
  if (process.env.NODE_ENV !== 'development') notFound();
  return (
    <main id="main" tabIndex={-1} className="mx-auto max-w-5xl px-4 pt-4 pb-16 sm:px-8 sm:pt-6">
      <ConsultaCnmv params={await searchParams} />
    </main>
  );
}
