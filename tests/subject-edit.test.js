import test from 'node:test';
import assert from 'node:assert/strict';
import { schoolDatabase } from './fixtures/http-db.js';

test('renaming a subject preserves enrollment and teaching links', async t => {
  const { pool } = await schoolDatabase(t);
  const { runAction } = await import('../server/actions.js');
  const save = (actor, payload) => runAction(actor, 'school.subject.save',
    { yearId: 'year', gradeId: 'grade', ...payload });
  const edit = { id: 'math', name: 'Mathematics' };
  await assert.rejects(save('teacher', edit), { status: 403 });
  assert.equal((await save('admin', edit)).id, 'math');
  const linked = await pool.query(`
    SELECT s.name FROM elms.grade_subjects s
    JOIN elms.subject_enrollments e ON e.subject_id=s.id
    JOIN elms.teaching_assignments t ON t.subject_id=s.id
    WHERE s.id='math'`);
  assert.deepEqual(linked.rows, [{ name: 'Mathematics' }]);
  await save('admin', { name: 'Science' });
  await assert.rejects(save('admin', { ...edit, name: 'science' }), { status: 409 });
});
