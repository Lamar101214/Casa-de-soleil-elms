import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server/index.js';
import { DEMO_PASSWORD } from '../dist/js/shared/seed.js';

test('HTTP sessions, CSRF, RBAC, persistence and logout', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'casa-test-'));
  const server = createApp({ dataDir: dir });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;

  try {
    assert.equal((await fetch(base + '/api/state')).status, 401);

    const login = async (role) => {
      const r = await fetch(base + '/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: role, role, password: DEMO_PASSWORD }),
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
    assert.equal(archive.format, 'casa-school-backup');
    assert.ok(archive.data.users.every((u) => u.passwordHash));
    assert.ok(!JSON.stringify(admin.state).includes('passwordHash'));

    const action = (s, action, payload, csrf = s.csrf) =>
      fetch(base + '/api/action', {
        method: 'POST',
        headers: {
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
      text: 'My test answer',
    });
    assert.equal(submitted.status, 200);

    const id = (await submitted.json()).state.submissions.find(
      (s) => s.assignmentId === 'w2'
    ).id;

    assert.equal(
      (
        await action(teacher, 'submission.grade', {
          id,
          score: 88,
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
      JSON.parse(fs.readFileSync(path.join(dir, 'school.json'))).submissions.find(
        (s) => s.id === id
      ).feedback,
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
    fs.rmSync(dir, { recursive: true, force: true });
  }
});