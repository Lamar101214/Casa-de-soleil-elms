import test from 'node:test';
import assert from 'node:assert/strict';
import { seed } from '../dist/js/shared/seed.js';
import { project, mutate, gradeSummary } from '../dist/js/shared/domain.js';

const user = (d, id) => d.users.find((u) => u.id === id);

test('student and parent see only linked student records', () => {
  const d = seed();
  for (const id of ['s1', 'p1']) {
    const p = project(d, user(d, id));
    assert.ok(p.submissions.every((s) => s.studentId === 's1'));
    assert.deepEqual(p.attendance, []);
    assert.ok(!p.users.some((u) => u.id === 's2'));
  }
});

test('only the period teacher receives its attendance register', () => {
  const db = seed();
  db.attendance = ['t1', 't2'].map(teacherId => ({
    teacherId, assignmentId: 'period-' + teacherId, studentId: 's1', sectionId: 'c1'
  }));
  assert.deepEqual(project(db, user(db, 'a1')).attendance, []);
  assert.deepEqual(project(db, user(db, 't1')).attendance, [db.attendance[0]]);
});

test('student cannot grade, author, announce, or manage accounts', () => {
  const d = seed();
  for (const [a, p] of [
    ['submission.grade', { id: 'sub1', score: 100 }],
    ['module.save', { classId: 'c2' }],
    ['announcement.save', { title: 'x', body: 'x' }],
    ['user.save', { role: 'admin' }],
  ]) {
    assert.throws(() => mutate(d, user(d, 's1'), a, p));
  }
});

test('teacher cannot access or grade another teacher class', () => {
  const d = seed();
  d.teachingAssignments
    .filter((t) => t.sectionId === 'c2')
    .forEach((t) => (t.teacherId = 't2'));
  assert.equal(project(d, user(d, 't1')).submissions.length, 0);
  assert.throws(() =>
    mutate(d, user(d, 't1'), 'submission.grade', { id: 'sub1', score: 100 })
  );
});

test('parent cannot submit or alter grades or attendance', () => {
  const d = seed();
  for (const [a, p] of [
    ['submission.save', { assignmentId: 'w2', text: 'x' }],
    ['submission.grade', { id: 'sub1', score: 100 }],
    [
      'attendance.save',
      { studentId: 's1', date: '2026-11-13', status: 'present' },
    ],
  ]) {
    assert.throws(() => mutate(d, user(d, 'p1'), a, p));
  }
});

test('submission to grading to parent feedback workflow', () => {
  const d = seed();
  mutate(d, user(d, 's1'), 'submission.save', {
    assignmentId: 'w2',
    text: 'My answer',
  });
  const s = d.submissions.find(
    (s) => s.assignmentId === 'w2' && s.studentId === 's1'
  );
  mutate(d, user(d, 't1'), 'submission.grade', {
    id: s.id,
    score: 87,
    feedback: 'Good sequencing.',
  });
  assert.equal(
    project(d, user(d, 'p1')).submissions.find((x) => x.id === s.id).feedback,
    'Good sequencing.'
  );
  assert.throws(() =>
    mutate(d, user(d, 's1'), 'submission.save', {
      assignmentId: 'w2',
      text: 'Replacement',
    })
  );
});

test('invalid grades rejected', () => {
  const d = seed();
  for (const score of [-1, 101, '', NaN, null]) {
    assert.throws(() =>
      mutate(d, user(d, 't1'), 'submission.grade', { id: 'sub1', score })
    );
  }
});

test('peer messaging blocked and assigned teacher messaging allowed', () => {
  const d = seed();
  assert.throws(() =>
    mutate(d, user(d, 'p1'), 'message.send', { to: 'p2', body: 'Hi' })
  );
  assert.throws(() =>
    mutate(d, user(d, 's1'), 'message.send', { to: 's2', body: 'Hi' })
  );
  mutate(d, user(d, 'p1'), 'message.send', {
    to: 't1',
    body: 'School question',
  });
  assert.equal(d.messages.at(-1).to, 't1');
});

test('admin moderation hides contents from participants', () => {
  const d = seed();
  mutate(d, user(d, 'a1'), 'message.moderate', { id: 'msg1', hidden: true });
  assert.ok(!project(d, user(d, 'p1')).messages.some((m) => m.id === 'msg1'));
  assert.ok(project(d, user(d, 'a1')).messages.some((m) => m.id === 'msg1'));
});

test('unsafe URLs and oversized attachments rejected', () => {
  const d = seed();
  assert.throws(() =>
    mutate(d, user(d, 't1'), 'module.save', {
      classId: 'c2',
      subject: 'English',
      title: 'x',
      body: 'x',
      url: 'javascript:alert(1)',
    })
  );
  assert.throws(() =>
    mutate(d, user(d, 's1'), 'submission.save', {
      assignmentId: 'w2',
      file: {
        name: 'x.txt',
        type: 'text/plain',
        data: 'A'.repeat(2800001),
      },
    })
  );
});

test('admin draft lessons hidden and completion persists', () => {
  const d = seed();
  const subject = d.gradeSubjects.find(
    (s) => s.gradeId === 'g4' && s.name === 'English'
  );
  const id = mutate(d, user(d, 'a1'), 'school.material.save', {
    subjectId: subject.id,
    quarter: 1,
    kind: 'lesson',
    title: 'Draft',
    body: 'Lesson',
  });
  assert.ok(!project(d, user(d, 's1')).modules.some((m) => m.id === id));
  mutate(d, user(d, 'a1'), 'school.material.publish', { id });
  mutate(d, user(d, 's1'), 'module.complete', { id, complete: true });
  assert.ok(project(d, user(d, 'p1')).progress.some((p) => p.moduleId === id));
});

test('teacher announcements limited to owned classes', () => {
  const d = seed();
  assert.throws(() =>
    mutate(d, user(d, 't1'), 'announcement.save', {
      classId: '',
      title: 'x',
      body: 'x',
    })
  );
  mutate(d, user(d, 't1'), 'announcement.save', {
    classId: 'c2',
    title: 'Update',
    body: 'Hello',
  });
  assert.equal(project(d, user(d, 'p1')).announcements.at(-1).title, 'Update');
});

test('weighted grade does not invent missing scores', () => {
  const g = gradeSummary(seed(), 's1', 'MAPEH');
  assert.equal(g.performance, 45);
  assert.equal(g.overall, null);
});

test('disabled users denied and self-disable rejected', () => {
  const d = seed();
  user(d, 's1').active = false;
  assert.throws(() => project(d, { id: 's1' }));
  assert.throws(() =>
    mutate(d, user(d, 'a1'), 'user.save', {
      id: 'a1',
      name: 'Admin',
      username: 'admin',
      active: false,
    })
  );
});

test('passwords omitted from client projection', () => {
  const d = seed();
  user(d, 't1').passwordHash = 'secret';
  user(d, 't1').demoPassword = 'secret';
  assert.ok(
    project(d, user(d, 'a1')).users.every(
      (u) => !('passwordHash' in u) && !('demoPassword' in u)
    )
  );
});
test('only an administrator can delete a confirmed, unlinked account', () => {
  const d = seed();
  const admin = d.users.find(u => u.role === 'admin');
  const unused = {id:'unused', role:'student', username:'duplicate', name:'Duplicate', active:true};
  d.users.push(unused);
  const remove = (actor, target, confirmation = target.username) =>
    mutate(d, actor, 'user.delete', {id:target.id, confirmUsername:confirmation});
  assert.throws(() => remove(user(d,'t1'),unused), /Administrator/);
  assert.throws(() => remove(admin,admin), /your own/);
  assert.throws(() => remove(admin,unused,'wrong'), /username/);
  assert.throws(() => remove(admin,user(d,'s1')), /linked/);
  assert.throws(() => remove(admin,unused,'dupli cate'), /username/);
  remove(admin,unused,'  duplicate\u00a0');
  assert.equal(user(d,'unused'), undefined);
  assert.equal(d.audit.at(-1).action,'user.delete');
});

test('inactive students can leave the directory while attendance and withdrawal survive', () => {
  const db = seed();
  const student = user(db, 's1');
  student.active = false;
  const remove = () => mutate(db, user(db, 'a1'), 'user.delete',
    {id:student.id, confirmUsername:student.username});
  assert.throws(remove, /linked/);
  const enrollment = db.enrollments.find(row => row.studentId === student.id);
  enrollment.status = 'withdrawn';
  const marks = structuredClone(db.attendance);
  remove();
  assert.equal(user(db, student.id), undefined);
  assert.ok(db.enrollments.includes(enrollment));
  assert.deepEqual(db.attendance, marks);
});

test('inactive teachers must hand over current classes before account removal', () => {
  const db = seed();
  const teacher = user(db, 't1');
  teacher.active = false;
  const remove = () => mutate(db, user(db, 'a1'), 'user.delete',
    {id:teacher.id, confirmUsername:teacher.username});
  assert.throws(remove, /linked/);
  for (const year of db.schoolYears) year.active = false;
  const assignments = structuredClone(db.teachingAssignments);
  remove();
  assert.equal(user(db, teacher.id), undefined);
  assert.deepEqual(db.teachingAssignments, assignments);
});
