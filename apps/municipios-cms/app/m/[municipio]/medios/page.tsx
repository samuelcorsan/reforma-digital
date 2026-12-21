import { Portal } from '../portal';
import { Button } from '@reforma-digital/design/ui/button';
import { Input } from '@reforma-digital/design/ui/input';
import { withAccess, type PortalParams } from '../../../../session';
import { media } from '../../../../db';
import { upload } from '../../../actions';
export default async function Library({
  params,
  searchParams,
}: PortalParams & {
  searchParams: Promise<{ error?: string }>;
}) {
  const { municipio } = await params;
  const base = '/m/' + municipio;
  return withAccess(municipio, async (client, { origen }) => {
    return (
      <>
        <Portal municipio={municipio} origen={origen} />
        <a href={base}>← Contenidos</a>
        <h1>Imágenes y documentos</h1>
        <p>
          Solo se mostrarán al incluirlos en una página publicada. Comprueba los derechos, los datos
          personales y los metadatos de los PDF.
        </p>
        {(await searchParams).error && (
          <p role="alert">Revisa el formato, el tamaño y los datos del archivo.</p>
        )}
        <form action={upload.bind(null, municipio)}>
          <label>
            Imagen JPG, PNG, WebP o PDF de hasta 10 MB
            <Input
              name="archivo"
              required
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf"
            />
          </label>
          <label>
            Descripción accesible o título del documento
            <Input name="alt" required />
          </label>
          <label>
            Autor y licencia
            <Input name="credit" required />
          </label>
          <label>
            Fuente HTTPS
            <Input name="source" required type="url" pattern="https://.+" />
          </label>
          <Button type="submit">Subir archivo</Button>
        </form>
        <h2>Biblioteca</h2>
        {(await media(client)).map((m) => (
          <a key={m.filename} href={base + '/archivos/' + m.filename} data-item="">
            <strong>{m.alt}</strong>
            <span>{m.credit}</span>
            <span>{m.filename.endsWith('.pdf') ? 'PDF' : 'Imagen'}</span>
          </a>
        ))}
      </>
    );
  });
}
