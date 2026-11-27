import { notFound } from 'next/navigation';
import { ConsultaCnmv, type ConsultaParams } from '../../../../../../components/mcp/consulta-cnmv';

export default async function Page({ searchParams }: { searchParams: Promise<ConsultaParams> }) {
  if (process.env.NODE_ENV !== 'development') notFound();
  return (
    <main className="mx-auto max-w-xl px-4 py-12">
      <ConsultaCnmv params={await searchParams} />
    </main>
  );
}
