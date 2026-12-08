import test from 'node:test';
import assert from 'node:assert/strict';
import { schoolDatabase } from './fixtures/http-db.js';

test('HTTP sessions, CSRF, RBAC, persistence and logout', async t => {
  const {createApp, pool, origin, password} = await schoolDatabase(t);
  const server = createApp();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;

  try {
    assert.equal((await fetch(base + '/api/state')).status, 401);

    const missingOrigin = await fetch(base + '/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({username: 'student', role: 'student', password})
    });
    assert.equal(missingOrigin.status, 403);

    const login = async (role) => {
      const r = await fetch(base + '/api/login', {
        method: 'POST',
        headers: { Origin: origin, 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: role, role, password }),
      });
      assert.equal(r.status, 200);
      return {
        cookie: r.headers.get('set-cookie').split(';')[0],
        ...(await r.json()),
      };
    };

    const student = await login('student');
    const teacher = await login('teacher');
    const parent = await login('parent');
    const admin = await login('admin');

    const backup = (s, csrf = s.csrf) =>
      fetch(base + '/api/backup', {
        method: 'POST',
        headers: {
          Origin: origin,
          Cookie: s.cookie,
          'X-CSRF-Token': csrf,
          'Content-Type': 'application/json',
        },
        body: '{}',
      });

    for (const user of [student, teacher, parent]) {
      assert.equal((await backup(user)).status, 403);
    }

    assert.equal((await backup(admin, 'bad')).status, 403);

    const saved = await backup(admin);
    assert.equal(saved.status, 200);

    const archive = await saved.json();
    assert.equal(archive.format, 'casa-postgres-backup');
    assert.ok(archive.tables.users.every((u) => u.password_hash));
    assert.doesNotMatch(JSON.stringify(admin.state), /password_hash|passwordHash/);

    const action = (s, action, payload, csrf = s.csrf) =>
      fetch(base + '/api/action', {
        method: 'POST',
        headers: {
          Origin: origin,
          Cookie: s.cookie,
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrf,
        },
        body: JSON.stringify({ action, payload }),
      });

    assert.equal(
      (
        await action(
          student,
          'submission.save',
          { assignmentId: 'w2', text: 'Answer' },
          'bad'
        )
      ).status,
      403
    );

    assert.equal(
      (await action(student, 'submission.grade', { id: 'sub1', score: 100 }))
        .status,
      403
    );

    const submitted = await action(student, 'submission.save', {
      assignmentId: 'w2',
      text: 'My test answer', draftRevision: 0, submissionVersion: 0,
    });
    assert.equal(submitted.status, 200);

    const id = (await submitted.json()).state.submissions.find(
      (s) => s.assignmentId === 'w2'
    ).id;

    assert.equal(
      (
        await action(teacher, 'submission.grade', {
          id,
          gradedAt: '', score: 88, submissionVersion: 1, gradeDraftRevision: 0,
          feedback: 'Well done.',
        })
      ).status,
      200
    );

    const state = await (
      await fetch(base + '/api/state', { headers: { Cookie: parent.cookie } })
    ).json();
    assert.equal(state.state.submissions.find((s) => s.id === id).score, 88);

    assert.equal(
      (await pool.query('SELECT feedback FROM elms.submissions WHERE id=$1', [id])).rows[0].feedback,
      'Well done.'
    );

    assert.equal(
      (
        await fetch(base + '/api/logout', {
          method: 'POST',
          headers: {
            Cookie: student.cookie,
            'X-CSRF-Token': student.csrf,
            Origin: 'https://evil.invalid',
          },
        })
      ).status,
      403
    );

    assert.equal(
      (
        await fetch(base + '/api/logout', {
          method: 'POST',
          headers: {
            Cookie: student.cookie,
            Origin: origin,
            'X-CSRF-Token': student.csrf,
          },
        })
      ).status,
      200
    );

    assert.equal(
      (await fetch(base + '/api/state', { headers: { Cookie: student.cookie } }))
        .status,
      401
    );
  } finally {
    await new Promise((r) => server.close(r));
  }
});