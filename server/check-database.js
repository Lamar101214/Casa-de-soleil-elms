import {
  pool,
  closeDatabase
} from './database.js';

const expectedTables = [
  'grade_levels',
  'quarters',
  'rooms',
  'school_years',
  'users',
  'parent_students',
  'grade_subjects',
  'sections',
  'teaching_assignments',
  'enrollments',
  'subject_enrollments',
  'curriculum_materials',
  'class_releases',
  'lesson_progress',
  'assignment_drafts',
  'submissions',
  'submission_history',
  'submission_revision_requests',
  'grade_drafts',
  'quiz_attempts',
  'attendance',
  'period_attendance',
  'announcements',
  'messages',
  'calendar_events',
  'tasks',
  'audit_logs',
  'sessions',
  'login_attempts',
  'grading_settings'
];

try {
  const { rows } = await pool.query(`
    SELECT
      tablename AS table_name,
      rowsecurity AS rls_enabled
    FROM pg_tables
    WHERE schemaname = 'elms'
    ORDER BY tablename
  `);

  const found = new Map(
    rows.map(row => [row.table_name, row])
  );

  const missing = expectedTables.filter(
    name => !found.has(name)
  );

  const unprotected = expectedTables.filter(
    name => found.has(name) && !found.get(name).rls_enabled
  );

  console.log('PostgreSQL connection successful.');
  console.table(rows);

  if (missing.length) {
    console.error('Missing tables:', missing.join(', '));
    process.exitCode = 1;
  }

  if (unprotected.length) {
    console.error(
      'RLS is disabled on:',
      unprotected.join(', ')
    );
    process.exitCode = 1;
  }

  if (!missing.length && !unprotected.length) {
    console.log(
      'All 28 expected tables exist with RLS enabled.'
    );
    console.log(
      'Connection check complete. No school records were changed.'
    );
  }
} catch (error) {
  console.error(
    'Database check failed:',
    error.code || 'UNKNOWN'
  );

  console.error(
    'Check the connection parameters, database password, ' +
    'network access, and SSL certificate configuration.'
  );

  process.exitCode = 1;
} finally {
  await closeDatabase();
}