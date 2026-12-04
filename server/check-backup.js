import fs from 'node:fs/promises';

import { verifyBackup } from './backup.js';
import { closeDatabase } from './database.js';

try {
  const filename = process.argv[2];

  if (!filename) {
    throw new Error(
      'Provide the downloaded backup file path.'
    );
  }

  const stat = await fs.stat(filename);

  if (!stat.isFile()) {
    throw new Error('Choose a JSON backup file.');
  }

  if (stat.size > 50 * 1024 * 1024) {
    throw new Error(
      'The file exceeds the 50 MB verification limit.'
    );
  }

  const archive = JSON.parse(
    await fs.readFile(filename, 'utf8')
  );

  const result = verifyBackup(archive);

  console.log('Archive integrity check passed.');
  console.table(result);
  console.log(
    'No records were restored or changed. ' +
    'A separate restore test is still required.'
  );
} catch (error) {
  console.error('Backup verification failed:', error.message);
  process.exitCode = 1;
} finally {
  await closeDatabase();
}