'use server';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { randomUUID } from 'node:crypto';
import { APIError } from 'better-auth/api';
import sharp from 'sharp';
import { z } from 'zod';
import { mediaSchema, pageSchema } from '@reforma-digital/municipios';
import { auth } from '../auth';
import { db, saveRevision, EditorialError } from '../db';
import { staff } from '../session';

const edit = z.object({
  page: pageSchema,
  version: z.int().nonnegative(),
  action: z.enum(['publicar', 'retirar', 'borrador']),
});
export async function save(input: unknown) {
  const user = await staff();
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
  try {
    await saveRevision(
      { ...page, updated: new Date().toISOString().slice(0, 10) },
      version,
      action,
      user.name,
    );
  } catch (error) {
    if (error instanceof EditorialError) return error.message;
    throw error;
  }
  redirect('/?estado=' + action);
}
export async function upload(form: FormData) {
  await staff();
  const file = form.get('archivo');
  if (!(file instanceof File) || !file.size || file.size > 10 * 1024 * 1024)
    redirect('/medios?error=tamano');
  const pdf = file.type === 'application/pdf';
  const metadata = mediaSchema.safeParse({
    filename: randomUUID() + (pdf ? '.pdf' : '.webp'),
    alt: form.get('alt'),
    credit: form.get('credit'),
    source: form.get('source'),
  });
  if (!metadata.success) redirect('/medios?error=datos');
  let bytes = Buffer.from(await file.arrayBuffer());
  if (pdf) {
    if (bytes.subarray(0, 5).toString() !== '%PDF-') redirect('/medios?error=formato');
  } else {
    const image = sharp(bytes, { limitInputPixels: 40000000 });
    try {
      if (!['jpeg', 'webp', 'png'].includes((await image.metadata()).format))
        redirect('/medios?error=formato');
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
        redirect('/medios?error=formato');
      throw error;
    }
  }
  await db().query('INSERT INTO archivos(filename,metadata,data) VALUES ($1,$2,$3)', [
    metadata.data.filename,
    metadata.data,
    bytes,
  ]);
  redirect('/medios');
}
export async function account(form: FormData) {
  const user = await staff();
  if (user.role !== 'admin') redirect('/');
  const request = await headers();
  const target = form.get('cuenta');
  try {
    if (typeof target === 'string') {
      if (target === user.id) redirect('/usuarios');
      if (form.get('accion') === 'activar')
        await auth().api.unbanUser({ headers: request, body: { userId: target } });
      else
        await auth().api.banUser({
          headers: request,
          body: { userId: target, banReason: 'Cuenta desactivada' },
        });
    } else {
      const data = z
        .object({
          name: z.string().trim().min(1),
          email: z.email(),
          password: z.string().min(12).max(128),
          role: z.enum(['admin', 'user']),
        })
        .safeParse(Object.fromEntries(form));
      if (!data.success) redirect('/usuarios?error=datos');
      await auth().api.createUser({ headers: request, body: data.data });
    }
  } catch (error) {
    if (error instanceof APIError) redirect('/usuarios?error=cuenta');
    throw error;
  }
  redirect('/usuarios');
}
