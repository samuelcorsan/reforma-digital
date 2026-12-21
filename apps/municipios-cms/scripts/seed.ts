import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { files } from '@reforma-digital/municipios';
import { directory, loadPortal } from '@reforma-digital/municipios/project';
import { checkSite, db, transaction } from '../db';

const { pages } = loadPortal();
try {
  await transaction(async (client) => {
    await checkSite(client);
    if (
      (await client.query('SELECT 1 FROM revisiones UNION ALL SELECT 1 FROM archivos LIMIT 1'))
        .rowCount
    )
      throw Error('La importación inicial necesita una biblioteca y un catálogo vacíos.');
    const seen = new Set<string>();
    for (const page of pages) {
      for (const file of files(page)) {
        if (seen.has(file.filename)) continue;
        const bytes = await readFile(resolve(directory, 'assets', file.filename));
        await client.query('INSERT INTO archivos(filename,metadata,data) VALUES ($1,$2,$3)', [
          file.filename,
          file,
          bytes,
        ]);
        seen.add(file.filename);
      }
      await client.query(
        "INSERT INTO revisiones(slug,version,action,body,author) VALUES ($1,1,'publicar',$2,'Importación inicial')",
        [page.slug, page],
      );
    }
  });
  console.log(`${pages.length} páginas importadas.`);
} finally {
  await db().end();
}
