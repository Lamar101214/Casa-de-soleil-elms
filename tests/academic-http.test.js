import test from 'node:test';
import assert from 'node:assert/strict';
import { schoolDatabase } from './fixtures/http-db.js';

test('HTTP academic release, hidden answer keys, score enforcement and restart persistence', async t => {
  const {createApp, origin, password} = await schoolDatabase(t);
  let server = createApp();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  let base = `http://127.0.0.1:${server.address().port}`;

  try {
    const login = async (username, role) => {
      const r = await fetch(base + '/api/login', {
        method: 'POST',
        headers: { Origin: origin, 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, role, password }),
      });
      assert.equal(r.status, 200);
      return {
        cookie: r.headers.get('set-cookie').split(';')[0],
        ...(await r.json()),
      };
    };

    const send = (s, action, payload) =>
      fetch(base + '/api/action', {
        method: 'POST',
        headers: {
          Origin: origin,
          Cookie: s.cookie,
          'Content-Type': 'application/json',
          'X-CSRF-Token': s.csrf,
        },
        body: JSON.stringify({ action, payload }),
      });

    const teacher = await login('teacher', 'teacher');
    const student = await login('student', 'student');
    const other = await login('other', 'student');

    assert.ok(!JSON.stringify(student.state).includes('fixture-quiz'));

    const result = await send(teacher, 'school.release.save', {
      materialId: 'fixture-quiz',
      sectionId: 'c2',
      opensAt: new Date(Date.now() - 10000).toISOString(),
      due: new Date(Date.now() + 3600000).toISOString(),
      attemptLimit: 1,
      timeLimit: 10,
    });
    assert.equal(result.status, 200);

    const rid = (await result.json()).state.releases.find(
      (r) => r.materialId === 'fixture-quiz'
    ).id;

    assert.equal(
      (await send(other, 'school.quiz.start', { releaseId: rid })).status,
      403
    );

    const start = await send(student, 'school.quiz.start', { releaseId: rid });
    assert.equal(start.status, 200);

    const state = (await start.json()).state;
    assert.ok(
      state.assignments
        .find((a) => a.id === rid)
        .questions.every((q) => !('answer' in q))
    );

    const attempt = state.quizAttempts.find((a) => a.releaseId === rid);
    assert.equal(
      (
        await send(student, 'school.quiz.submit', {
          releaseId: rid,
          attemptId: attempt.id,
          answers: [0, 0],
          score: 9000,
        })
      ).status,
      200
    );

    assert.equal(
      (
        await send(student, 'school.material.publish', {
          id: 'fixture-quiz',
        })
      ).status,
      403
    );

    await new Promise((r) => server.close(r));
    server = createApp();
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    base = `http://127.0.0.1:${server.address().port}`;

    const restored = await login('student', 'student');
    assert.equal(
      restored.state.submissions.find((s) => s.assignmentId === rid).score,
      10
    );
    assert.equal(
      (await send(restored, 'school.quiz.start', { releaseId: rid })).status,
      409
    );
  } finally {
    await new Promise((r) => server.close(r));
  }
});