import test from 'node:test';
import assert from 'node:assert/strict';
import { seed } from '../dist/js/shared/seed.js';
import { project, mutate, gradeSummary } from '../dist/js/shared/domain.js';
import { migrate } from '../dist/js/shared/school.js';
import {
  academicSetup,
  enrollmentPage,
  curriculumPage,
  releasePage,
  learningPage,
  subjectsPage,
} from '../dist/js/views/school.js';

const u = (d, id) => d.users.find((u) => u.id === id);
const run = (d, who, a, p) => mutate(d, u(d, who), a, p);
const view = (d, who) => project(d, u(d, who));
const date = (n) => new Date(Date.now() + n * 60000).toISOString();

function release(
  d,
  materialId = 'sample-activity-g4',
  sectionId = 'c2',
  extra = {}
) {
  return run(d, 't1', 'school.release.save', {
    materialId,
    sectionId,
    opensAt: date(-10),
    due: date(60),
    closesAt: date(120),
    allowLate: false,
    ...extra,
  });
}

test('grade 4 and grade 5 have separate content; all four quarters are available', () => {
  const d = seed();
  const a = view(d, 's1');
  const b = view(d, 's-grade5');

  assert.ok(a.modules.length && b.modules.length);
  assert.ok(a.modules.every((m) => m.gradeId === 'g4'));
  assert.ok(b.modules.every((m) => m.gradeId === 'g5'));
  assert.deepEqual([...new Set(a.modules.map((m) => m.quarter))].sort(), [1, 2, 3, 4]);
  assert.deepEqual([...new Set(b.modules.map((m) => m.quarter))].sort(), [1, 2, 3, 4]);
  assert.ok(!b.users.some((u) => u.id === 's1'));
  assert.throws(() => run(d, 's-grade5', 'module.complete', { id: 'm1', complete: true }));
  assert.throws(() =>
    run(d, 's-grade5', 'submission.save', {
      assignmentId: 'w2',
      text: 'cross-grade',
    })
  );
});

test('unreleased activities and answer keys never reach students or parents', () => {
  const d = seed();
  for (const who of ['s1', 'p1', 's-grade5']) {
    const p = view(d, who);
    assert.ok(p.curriculum.every((m) => m.kind === 'lesson'));
    assert.ok(!JSON.stringify(p).includes('sample-quiz-g4'));
  }

  assert.ok(view(d, 't1').curriculum.some((m) => m.id === 'sample-quiz-g4'));

  const rid = release(d, 'sample-quiz-g4');
  for (const who of ['s1', 'p1']) {
    const a = view(d, who).assignments.find((a) => a.id === rid);
    assert.ok(a.questions.every((q) => !('answer' in q)));
    assert.ok(
      view(d, who)
        .releases.find((r) => r.id === rid)
        .snapshot.questions.every((q) => !('answer' in q))
    );
  }
});

test('teacher permissions are per subject and cannot author master materials', () => {
  const d = seed();
  const gs = d.gradeSubjects.find((g) => g.gradeId === 'g4' && g.name === 'English');
  d.teachingAssignments.find(
    (t) => t.sectionId === 'c2' && t.subjectId === gs.id
  ).teacherId = 't2';

  assert.throws(() => release(d));
  assert.throws(() => run(d, 't1', 'submission.grade', { id: 'sub2', score: 10 }));
  assert.ok(!view(d, 't1').assignments.some((a) => a.id === 'w2'));
  assert.throws(() =>
    run(d, 't1', 'school.material.save', {
      subjectId: gs.id,
      title: 'Bypass',
      kind: 'lesson',
      quarter: 1,
      body: 'x',
    })
  );
  assert.throws(() => run(d, 't1', 'school.enrollment.save', {}));
});

test('class releases are independent and cannot cross grade boundaries', () => {
  const d = seed();
  const a = release(d);
  const b = release(d, 'sample-activity-g4', 'c1', { due: date(90) });

  assert.notEqual(a, b);
  assert.notEqual(
    d.releases.find((r) => r.id === a).due,
    d.releases.find((r) => r.id === b).due
  );
  assert.ok(view(d, 's1').assignments.some((r) => r.id === a));
  assert.ok(!view(d, 's1').assignments.some((r) => r.id === b));
  assert.throws(() => release(d, 'sample-activity-g4', 'c4'));
  assert.throws(() => release(d));
});

test('opening, late submission, closing, withdrawal rules enforced server-side', () => {
  const d = seed();
  const rid = release(d, undefined, undefined, { opensAt: date(10) });

  assert.ok(!view(d, 's1').assignments.some((a) => a.id === rid));
  assert.throws(() =>
    run(d, 's1', 'submission.save', { assignmentId: rid, text: 'early' })
  );

  const r = d.releases.find((r) => r.id === rid);
  r.opensAt = date(-20);
  r.due = date(-10);
  assert.throws(() =>
    run(d, 's1', 'submission.save', { assignmentId: rid, text: 'late' })
  );

  r.allowLate = true;
  r.closesAt = date(-1);
  assert.throws(() =>
    run(d, 's1', 'submission.save', { assignmentId: rid, text: 'closed' })
  );

  r.closesAt = date(10);
  run(d, 't1', 'school.release.withdraw', { id: rid });
  assert.ok(!view(d, 's1').assignments.some((a) => a.id === rid));
  assert.throws(() =>
    run(d, 's1', 'submission.save', { assignmentId: rid, text: 'withdrawn' })
  );
});

test('submitted activity locks its release; revisions preserve original work', () => {
  const d = seed();
  const rid = release(d);

  run(d, 's1', 'submission.save', { assignmentId: rid, text: 'My work' });
  assert.throws(() => run(d, 't1', 'school.release.withdraw', { id: rid }));
  assert.throws(() => release(d, undefined, undefined, { id: rid }));

  const old = d.curriculum.find((m) => m.id === 'sample-activity-g4');
  assert.throws(() =>
    run(d, 'a1', 'school.material.save', { ...old, title: 'Changed' })
  );

  const revision = run(d, 'a1', 'school.material.revise', { id: old.id });
  run(d, 'a1', 'school.material.save', {
    ...d.curriculum.find((m) => m.id === revision),
    title: 'New version',
  });
  run(d, 'a1', 'school.material.publish', { id: revision });

  assert.equal(old.status, 'archived');
  assert.equal(
    d.releases.find((r) => r.id === rid).snapshot.title,
    'My story organizer'
  );
  assert.equal(
    view(d, 's1').submissions.find((s) => s.assignmentId === rid).text,
    'My work'
  );
});

test('draft and withdrawn enrollment grant no access; subject enrollment also limits content', () => {
  const d = seed();
  const en = d.enrollments.find((e) => e.studentId === 's1');

  en.status = 'draft';
  assert.equal(view(d, 's1').modules.length, 0);
  assert.equal(view(d, 's1').assignments.length, 0);

  const memberships = d.subjectEnrollments.filter(row => row.enrollmentId === en.id);
  run(d, 'a1', 'school.enrollment.save', { ...en, status: 'withdrawn' });
  for (const id of ['a1', 't1', 's1', 'p1']) {
    const state = view(d, id);
    assert.ok(!state.enrollments.some(row => row.id === en.id));
    assert.ok(!state.subjectEnrollments.some(row => row.enrollmentId === en.id));
  }
  assert.equal(en.status, 'withdrawn');
  assert.deepEqual(d.subjectEnrollments.filter(row => row.enrollmentId === en.id), memberships);
  assert.equal(view(d, 's1').classes.length, 0);

  en.status = 'confirmed';
  d.subjectEnrollments = d.subjectEnrollments.filter(
    (s) =>
      s.enrollmentId !== en.id ||
      d.gradeSubjects.find((g) => g.id === s.subjectId).name === 'English'
  );
  assert.ok(view(d, 's1').modules.every((m) => m.subject === 'English'));
  assert.throws(() =>
    run(d, 's1', 'submission.save', {
      assignmentId: 'w3',
      text: 'not enrolled',
    })
  );
});

test('promotion adds enrollment history without rewriting past grades', () => {
  const d = seed();
  const oldEn = d.enrollments.find((e) => e.studentId === 's1');
  const oldGrade = d.submissions.find((s) => s.id === 'sub1').score;

  const year = run(d, 'a1', 'school.year.save', {
    name: '2027–2028',
    currentQuarter: 1,
    active: false,
  });
  const gs = run(d, 'a1', 'school.subject.save', {
    yearId: year,
    gradeId: 'g5',
    name: 'English',
  });
  const section = run(d, 'a1', 'school.section.save', {
    yearId: year,
    gradeId: 'g5',
    name: 'Soleil',
    adviserId: 't1',
    room: '5A',
  });

  run(d, 'a1', 'school.enrollment.save', {
    studentId: 's1',
    sectionId: section,
    subjectIds: [gs],
    status: 'confirmed',
  });
  assert.equal(view(d, 's1').enrollments[0].id, oldEn.id);

  run(d, 'a1', 'school.year.save', {
    id: year,
    name: '2027–2028',
    currentQuarter: 1,
    active: true,
  });
  assert.equal(view(d, 's1').user.classId, section);
  assert.ok(d.enrollments.some((e) => e.id === oldEn.id));
  assert.equal(d.submissions.find((s) => s.id === 'sub1').score, oldGrade);
  assert.equal(view(d, 's1').assignments.length, 0);
});

test('quiz attempts score on server, highest score retained, count and expiry enforced', () => {
  const d = seed();
  const rid = release(d, 'sample-quiz-g4', 'c2', {
    attemptLimit: 2,
    timeLimit: 1,
  });

  const attempt = run(d, 's1', 'school.quiz.start', { releaseId: rid });
  assert.equal(run(d, 's1', 'school.quiz.start', { releaseId: rid }), attempt);

  run(d, 's1', 'school.quiz.submit', {
    releaseId: rid,
    attemptId: attempt,
    answers: [0, 0],
    score: 999,
  });
  assert.equal(d.submissions.find((s) => s.assignmentId === rid).score, 10);
  assert.throws(() =>
    run(d, 's1', 'school.quiz.submit', {
      releaseId: rid,
      attemptId: attempt,
      answers: [0, 0],
    })
  );

  const second = run(d, 's1', 'school.quiz.start', { releaseId: rid });
  run(d, 's1', 'school.quiz.submit', {
    releaseId: rid,
    attemptId: second,
    answers: [1, 1],
  });
  assert.equal(d.submissions.find((s) => s.assignmentId === rid).score, 10);
  assert.throws(() => run(d, 's1', 'school.quiz.start', { releaseId: rid }));
  assert.throws(() =>
    run(d, 's1', 'submission.save', { assignmentId: rid, text: 'bypass' })
  );

  const rid2 = release(d, 'sample-quiz-g4', 'c1');
  assert.throws(() => run(d, 's1', 'school.quiz.start', { releaseId: rid2 }));

  const d2 = seed();
  const r2 = release(d2, 'sample-quiz-g4');
  const a2 = run(d2, 's1', 'school.quiz.start', { releaseId: r2 });
  d2.quizAttempts.find((a) => a.id === a2).expiresAt = date(-1);
  assert.throws(() =>
    run(d2, 's1', 'school.quiz.submit', {
      releaseId: r2,
      attemptId: a2,
      answers: [0, 0],
    })
  );
});

test('admin PDF upload validates type; publication and weights are validated', () => {
  const d = seed();
  const gs = d.gradeSubjects.find((g) => g.gradeId === 'g4' && g.name === 'English');
  const p = {
    subjectId: gs.id,
    kind: 'lesson',
    quarter: 4,
    title: 'PDF lesson',
    file: { name: 'lesson.pdf', type: 'application/pdf', data: 'JVBERi0=' },
  };

  const mid = run(d, 'a1', 'school.material.save', p);
  assert.ok(!view(d, 's1').modules.some((m) => m.id === mid));

  run(d, 'a1', 'school.material.publish', { ids: [mid] });
  assert.equal(
    view(d, 's1').modules.find((m) => m.id === mid).file.data,
    p.file.data
  );

  assert.throws(() =>
    run(d, 'a1', 'school.material.save', {
      ...p,
      file: { ...p.file, type: 'text/plain' },
    })
  );
  assert.throws(() => run(d, 'a1', 'school.material.publish', { ids: [] }));
  assert.throws(() =>
    run(d, 'a1', 'school.weights.save', { written: 40, exam: 40, performance: 40 })
  );

  run(d, 'a1', 'school.weights.save', { written: 40, exam: 10, performance: 50 });
  assert.equal(gradeSummary(view(d, 's1'), 's1', 'MAPEH', 1).performance, 45);
  assert.equal(gradeSummary(view(d, 's1'), 's1', 'MAPEH', 2).performance, null);
});

test('old records migrate idempotently with submissions and release IDs retained', () => {
  const d = seed();
  delete d.schoolVersion;
  const original = structuredClone(d.submissions);

  migrate(d);
  const length = d.curriculum.length;
  migrate(d);

  assert.equal(d.curriculum.length, length);
  assert.deepEqual(d.submissions, original);
  assert.ok(d.releases.some((r) => r.id === 'w1'));
});

test('academic pages render for supported roles without missing fields', () => {
  const d = seed();
  for (const [who, pages] of [
    ['a1', [academicSetup, enrollmentPage, curriculumPage, releasePage]],
    ['t1', [releasePage, learningPage]],
    ['s1', [learningPage, subjectsPage]],
    ['s-grade5', [learningPage, subjectsPage]],
  ]) {
    const ctx = { data: view(d, who), api: { mode: 'demo' } };
    for (const page of pages) {
      const html = page(ctx);
      assert.ok(!html.includes('undefined'), page.name);
      assert.ok(html.includes('<section'));
    }
  }
});

test('new accounts need confirmed enrollment and cannot self-select a class', () => {
  const d = seed();
  const sid = run(d, 'a1', 'user.save', {
    role: 'student',
    name: 'New learner',
    username: 'newlearner',
    classId: 'c2',
    active: true,
  });

  assert.equal(view(d, sid).modules.length, 0);

  const subjects = d.gradeSubjects
    .filter((s) => s.gradeId === 'g4')
    .map((s) => s.id);
  run(d, 'a1', 'school.enrollment.save', {
    studentId: sid,
    sectionId: 'c2',
    subjectIds: subjects,
    status: 'confirmed',
  });
  assert.ok(view(d, sid).modules.length > 0);
  assert.throws(() =>
    run(d, 'a1', 'school.enrollment.save', {
      studentId: sid,
      sectionId: 'c1',
      subjectIds: subjects,
      status: 'confirmed',
    })
  );
});
test('reuse creates an independent draft for the destination year', () => {
  const d = seed();
  const source = d.curriculum.find(m => m.status === 'published');
  const original = structuredClone(source);
  const releases = structuredClone(d.releases);
  const target = { ...d.gradeSubjects[0], id: 'next-offering', yearId: 'next-year' };
  d.schoolYears.push({id:target.yearId, name:'Next year', active:false});
  d.gradeSubjects.push(target);
  const action = 'school.material.reuse';
  const data = {id:source.id, subjectId:target.id, quarter:3};
  assert.throws(() => run(d, 't1', action, data));
  assert.throws(() => run(d, 'a1', action, {...data, subjectId:source.subjectId}));
  const id = run(d, 'a1', action, data);
  const draft = d.curriculum.find(m => m.id === id);
  assert.deepEqual([draft.status, draft.version, draft.yearId, draft.subjectId, draft.quarter],
    ['draft', 1, target.yearId, target.id, 3]);
  assert.equal(draft.title, source.title);
  assert.deepEqual(draft.file, source.file);
  assert.deepEqual(draft.questions, source.questions);
  assert.equal(draft.revisionOf, null);
  assert.deepEqual(source, original);
  assert.deepEqual(d.releases, releases);
});
