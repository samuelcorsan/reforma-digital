import { staff } from '../../../session';
import { fileData } from '../../../db';
export async function GET(_: Request, { params }: { params: Promise<{ name: string }> }) {
  await staff();
  const { name } = await params;
  const file = await fileData(name);
  if (!file) return new Response(null, { status: 404 });
  const pdf = name.endsWith('.pdf');
  const type = pdf
    ? 'application/pdf'
    : name.endsWith('.webp')
      ? 'image/webp'
      : name.endsWith('.png')
        ? 'image/png'
        : 'image/jpeg';
  return new Response(new Uint8Array(file), {
    headers: {
      'Content-Type': type,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Disposition': pdf ? 'attachment' : 'inline',
    },
  });
}
