import { sql } from 'kysely';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { files } from '@reforma-digital/municipios';
import { id, directory, loadPortal } from '@reforma-digital/municipios/project';
import { enqueue, db, transaction } from '../db';

if (!process.env.MUNICIPIO) throw Error('Indica el municipio');
const { pages } = loadPortal();
try {
  await transaction(id, async (client) => {
    if (
      !(await sql`SELECT 1 FROM portales WHERE municipio=${id} FOR UPDATE`.execute(client)).rows
        .length
    )
      throw Error('Primero registra el municipio');
    if (
      (await sql`SELECT 1 FROM revisiones UNION ALL SELECT 1 FROM archivos LIMIT 1`.execute(client))
        .rows.length
    )
      throw Error('La importación inicial necesita una biblioteca y un catálogo vacíos.');
    const seen = new Set<string>();
    for (const page of pages) {
      for (const file of files(page)) {
        if (seen.has(file.filename)) continue;
        const bytes = await readFile(resolve(directory, 'assets', file.filename));
        await sql`INSERT INTO archivos(filename,metadata,data) VALUES (${file.filename},${file},${bytes})`.execute(
          client,
        );
        seen.add(file.filename);
      }
      await sql`INSERT INTO revisiones(slug,version,action,body,author) VALUES (${page.slug},1,'publicar',${page},'Importación inicial')`.execute(
        client,
      );
    }
    await enqueue(client);
  });
  console.log(`${pages.length} páginas importadas.`);
} finally {
  await db().end();
}
