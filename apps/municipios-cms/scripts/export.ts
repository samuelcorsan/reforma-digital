import { db } from '../db';
import { exportSite } from './backup';

try {
  await exportSite();
  console.log('Copia municipal cifrada.');
} finally {
  await db().end();
}
