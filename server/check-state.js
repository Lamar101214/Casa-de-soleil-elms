import { pool, closeDatabase } from './database.js';
import { loadState } from './repository.js';

console.log('Starting administrator state check...');

try {
  const result = await pool.query(`
    SELECT id
    FROM elms.users
    WHERE role = 'admin' AND active = TRUE
    ORDER BY created_at
    LIMIT 1
  `);

  if (!result.rowCount) {
    throw new Error('No active administrator found.');
  }

  const state = await loadState(result.rows[0].id);

  console.log('Administrator state loaded successfully.');

  console.table({
    users: state.users.length,
    gradeLevels: state.gradeLevels.length,
    schoolYears: state.schoolYears.length,
    subjects: state.gradeSubjects.length,
    sections: state.classes.length,
    materials: state.curriculum.length,
    releases: state.releases.length,
    submissions: state.submissions.length
  });

  console.log('Grading configured:', state.gradingConfigured);
  console.log('Read-only check complete. No records were changed.');
} catch (error) {
  console.error(
    'State check failed:',
    error.code || '',
    error.message
  );

  process.exitCode = 1;
} finally {
  await closeDatabase();
}