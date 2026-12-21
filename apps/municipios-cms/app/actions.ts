'use server';
import { headers } from 'next/headers';
import { sql } from 'kysely';
import { redirect, notFound } from 'next/navigation';
import { randomUUID } from 'node:crypto';
import { APIError } from 'better-auth/api';
import sharp from 'sharp';
import { z } from 'zod';
import { mediaSchema, pageSchema } from '@reforma-digital/municipios';
import { auth } from '../auth';
import { saveRevision, EditorialError } from '../db';
import { withAccess } from '../session';

const edit = z.object({
  page: pageSchema,
  version: z.int().nonnegative(),
  action: z.enum(['publicar', 'retirar', 'borrador']),
});
export async function save(municipio: string, input: unknown) {
  try {
    const outcome = await withAccess(municipio, async (client, { user, origen }) => {
      const result = edit.safeParse(input);
      if (!result.success)
        return (
          'Revisa los datos de la página. ' +
          result.error.issues.map((i) => i.path.join(' · ')).join(', ')
        );
      const { page, version, action } = result.data;
      if (
        (page.slug === 'inicio') !== Boolean(page.settings) ||
        page.settings?.image?.filename.endsWith('.pdf')
      )
        return 'Revisa la configuración y la imagen de portada.';
      await saveRevision(
        client,
        municipio,
        origen,
        { ...page, updated: new Date().toISOString().slice(0, 10) },
        version,
        action,
        user.name,
      );
      return { action };
    });
    if (typeof outcome === 'string') return outcome;
    redirect('/m/' + municipio + '?estado=' + outcome.action);
  } catch (error) {
    if (error instanceof EditorialError) return error.message;
    throw error;
  }
}
export async function upload(municipio: string, form: FormData) {
  const path = '/m/' + municipio + '/medios';
  await withAccess(municipio, async (client) => {
    const file = form.get('archivo');
    if (!(file instanceof File) || !file.size || file.size > 10 * 1024 * 1024)
      redirect(path + '?error=tamano');
    const pdf = file.type === 'application/pdf';
    const metadata = mediaSchema.safeParse({
      filename: randomUUID() + (pdf ? '.pdf' : '.webp'),
      alt: form.get('alt'),
      credit: form.get('credit'),
      source: form.get('source'),
    });
    if (!metadata.success) redirect(path + '?error=datos');
    let bytes = Buffer.from(await file.arrayBuffer());
    if (pdf) {
      if (bytes.subarray(0, 5).toString() !== '%PDF-') redirect(path + '?error=formato');
    } else {
      const image = sharp(bytes, { limitInputPixels: 40000000 });
      try {
        if (!['jpeg', 'webp', 'png'].includes((await image.metadata()).format))
          redirect(path + '?error=formato');
        bytes = await image
          .rotate()
          .resize({ width: 1920, height: 1920, fit: 'inside', withoutEnlargement: true })
          .webp()
          .toBuffer();
      } catch (error) {
        if (
          error instanceof Error &&
          /Input (buffer|image)|corrupt|invalid image/i.test(error.message)
        )
          redirect(path + '?error=formato');
        throw error;
      }
    }
    await sql`INSERT INTO archivos(filename,metadata,data) VALUES (${metadata.data.filename},${metadata.data},${bytes})`.execute(
      client,
    );
  });
  redirect(path);
}
export async function account(municipio: string, form: FormData) {
  const path = '/m/' + municipio + '/usuarios';
  try {
    await withAccess(municipio, async (client, { user, rol }) => {
      if (rol !== 'admin') notFound();
      const target = form.get('cuenta');
      const api = auth(client, municipio).api;
      const request = await headers();
      if (typeof target === 'string') {
        if (target === user.id) notFound();
        if (form.get('accion') === 'activar')
          await api.unbanUser({ headers: request, body: { userId: target } });
        else
          await api.banUser({
            headers: request,
            body: { userId: target, banReason: 'Cuenta desactivada' },
          });
        return;
      }
      const data = z
        .object({
          name: z.string().trim().min(1),
          email: z.email(),
          password: z.string().min(12).max(128),
          role: z.enum(['admin', 'user']),
        })
        .safeParse(Object.fromEntries(form));
      if (!data.success) redirect(path + '?error=datos');
      await api.createUser({ headers: request, body: data.data });
    });
  } catch (error) {
    if (error instanceof APIError) redirect(path + '?error=cuenta');
    throw error;
  }
  redirect(path);
}
