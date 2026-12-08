import { prisma } from '@framelogic/database';
import { FilesService } from './files.service.js';
import { PrivateFileStore } from './private-file-store.js';

try {
  const result = await new FilesService(new PrivateFileStore()).reconcile();
  console.info({ event: 'file_reconciliation_complete', ...result });
  if (result.missing) process.exitCode = 1;
} catch {
  console.error('No se pudo completar la reconciliación de archivos.');
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
