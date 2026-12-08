import { scheduleError } from './timetable.js';

// Academic records are authoritative; legacy `classId` fields are display caches only.

const fail = (ok, message = 'Access denied.', status = 403) => {
  if (!ok) {
    const e = new Error(message);
    e.status = status;
    throw e;
  }
};

const str = (v, n = 200) => String(v ?? '').trim().slice(0, n);

const req = (v, label, n = 200) => {
  const s = str(v, n);
  fail(s, `${label} is required.`, 400);
  return s;
};

const id = () => crypto.randomUUID();
const stamp = () => new Date().toISOString();

const number = (v, min, max, label) => {
  const n = Number(v);
  fail(v !== '' && v != null && Number.isFinite(n) && n >= min && n <= max, `${label}: enter ${min}–${max}.`, 400);
  return n;
};

const instant = (v) => {
  fail(v && !isNaN(Date.parse(v)), 'Enter a valid date and time.', 400);
  return new Date(v).toISOString();
};

const file = (v) => {
  if (!v) return undefined;
  fail(
    ['application/pdf', 'image/png', 'image/jpeg', 'text/plain'].includes(v.type) &&
      typeof v.data === 'string' &&
      /^[A-Za-z0-9+/]*={0,2}$/.test(v.data) &&
      v.data.length <= 2796204,
    'Use a PDF, PNG, JPG or TXT up to 2 MB.',
    400
  );
  return { name: req(v.name, 'Filename', 120), type: v.type, data: v.data };
};

// Upgrades v1 flat class/module/assignment records into the v2 school-year academic schema

export function migrate(db) {
  if (db.schoolVersion === 2) return db;

  db.schoolYears = [{ id: 'sy-2026', name: '2026–2027', active: true, currentQuarter: 1 }];
  db.gradeLevels = [4, 5].map((n) => ({ id: 'g' + n, name: 'Grade ' + n }));
  db.gradeSubjects = [];
  db.teachingAssignments = [];
  db.enrollments = [];
  db.subjectEnrollments = [];
  db.curriculum = [];
  db.releases = [];
  db.quizAttempts = [];
  db.gradeWeights = { written: 30, exam: 20, performance: 50 };

  const names = new Set([
    'MAPEH',
    'English',
    'Mathematics',
    'Science',
    'Araling Panlipunan',
    'Filipino',
    ...(db.modules || []).map((m) => m.subject),
    ...(db.assignments || []).map((m) => m.subject),
  ]);

  for (const c of db.classes) {
    const n = String(c.name).match(/^\d+/)?.[0] || '4';
    c.gradeId = 'g' + n;
    c.yearId = 'sy-2026';
    c.adviserId = c.teacherId;
    if (!db.gradeLevels.some((g) => g.id === c.gradeId)) {
      db.gradeLevels.push({ id: c.gradeId, name: 'Grade ' + n });
    }
  }

  for (const g of db.gradeLevels) {
    for (const name of names) {
      db.gradeSubjects.push({
        id: g.id + '-' + db.gradeSubjects.length,
        gradeId: g.id,
        yearId: 'sy-2026',
        name,
      });
    }
  }

  for (const c of db.classes) {
    for (const gs of db.gradeSubjects.filter((gs) => gs.gradeId === c.gradeId)) {
      db.teachingAssignments.push({
        id: id(),
        sectionId: c.id,
        subjectId: gs.id,
        teacherId: c.teacherId,
        time: c.time,
        room: c.room,
        days: c.days,
      });
    }
  }

  for (const s of db.users.filter((u) => u.role === 'student')) {
    const c = db.classes.find((c) => c.id === s.classId);
    if (!c) continue;

    const en = { id: id(), studentId: s.id, sectionId: c.id, yearId: c.yearId, status: 'confirmed' };
    db.enrollments.push(en);

    for (const gs of db.gradeSubjects.filter((gs) => gs.gradeId === c.gradeId)) {
      db.subjectEnrollments.push({ id: id(), enrollmentId: en.id, subjectId: gs.id });
    }
  }

  for (const m of db.modules || []) {
    const c = db.classes.find((c) => c.id === m.classId);
    const gs = db.gradeSubjects.find((g) => g.gradeId === c?.gradeId && g.name === m.subject);
    if (!gs) continue;

    db.curriculum.push({
      ...m,
      subjectId: gs.id,
      yearId: gs.yearId,
      gradeId: gs.gradeId,
      quarter: 1,
      kind: 'lesson',
      status: m.published ? 'published' : 'draft',
      version: 1,
    });
  }

  for (const a of db.assignments || []) {
    const c = db.classes.find((c) => c.id === a.classId);
    const gs = db.gradeSubjects.find((g) => g.gradeId === c?.gradeId && g.name === a.subject);
    if (!gs) continue;

    const m = {
      ...a,
      id: 'master-' + a.id,
      subjectId: gs.id,
      yearId: gs.yearId,
      gradeId: gs.gradeId,
      quarter: 1,
      kind: 'activity',
      status: 'published',
      version: 1,
    };
    db.curriculum.push(m);
    db.releases.push({
      id: a.id,
      materialId: m.id,
      sectionId: c.id,
      subjectId: gs.id,
      teacherId: a.teacherId,
      snapshot: structuredClone(m),
      opensAt: a.createdAt,
      due: new Date(a.due + '+08:00').toISOString(),
      closesAt: '',
      allowLate: true,
      status: 'published',
      attemptLimit: 1,
      timeLimit: 30,
      createdAt: a.createdAt,
    });
  }

  db.schoolVersion = 2;
  return db;
}

export const activeYear = (db) => db.schoolYears.find((y) => y.active);

export const family = (db, u) =>
  u.role === 'student'
    ? [u.id]
    : u.role === 'parent'
    ? u.children || []
    : db.users.filter((v) => v.role === 'student').map((v) => v.id);

export const enrollments = (db, sid) =>
  db.enrollments.filter((e) => e.studentId === sid && e.status === 'confirmed' && e.yearId === activeYear(db)?.id);

export const teaches = (db, u, sectionId, subjectId) =>
  u.role === 'admin' ||
  (u.role === 'teacher' &&
    db.teachingAssignments.some(
      (t) => t.sectionId === sectionId && t.teacherId === u.id && (!subjectId || t.subjectId === subjectId)
    ));

export function classAccess(db, u, cid) {
  migrate(db);
  const c = db.classes.find((c) => c.id === cid);
  if (!c) return false;
  return (
    u.role === 'admin' ||
    (c.yearId === activeYear(db)?.id &&
      (u.role === 'teacher'
        ? teaches(db, u, cid)
        : family(db, u).some((s) => enrollments(db, s).some((e) => e.sectionId === cid))))
  );
}

export const enrolled = (db, sid, sectionId, subjectId) =>
  enrollments(db, sid).some(
    (e) => e.sectionId === sectionId && db.subjectEnrollments.some((s) => s.enrollmentId === e.id && s.subjectId === subjectId)
  );

function materialAccess(db, u, m) {
  if (u.role === 'admin') return true;
  if (m.status !== 'published' || m.yearId !== activeYear(db)?.id) return false;
  const sections = db.classes.filter((c) => c.gradeId === m.gradeId && c.yearId === m.yearId);
  return sections.some((c) =>
    u.role === 'teacher'
      ? teaches(db, u, c.id, m.subjectId)
      : m.kind === 'lesson' && family(db, u).some((s) => enrolled(db, s, c.id, m.subjectId))
  );
}

const releaseAccess = (db, u, r) =>
  u.role === 'admin' ||
  (db.classes.find((c) => c.id === r.sectionId)?.yearId === activeYear(db)?.id &&
    (u.role === 'teacher'
      ? teaches(db, u, r.sectionId, r.subjectId)
      : r.status === 'published' &&
        Date.parse(r.opensAt) <= Date.now() &&
        family(db, u).some((s) => enrolled(db, s, r.sectionId, r.subjectId))));

// Redact answer keys and private rubrics when projecting materials to students/parents
function safeMaterial(m, staff) {
  const v = structuredClone(m);
  if (!staff) {
    delete v.rubricPrivate;
    v.questions = v.questions?.map(({ answer, ...q }) => q);
  }
  return v;
}

// Builds the scoped academic slice of the database for the current user
export function schoolProjection(db, u) {
  migrate(db);
  const staff = ['admin', 'teacher'].includes(u.role);
  const classes = db.classes.filter((c) => classAccess(db, u, c.id));
  const curriculum = db.curriculum.filter((m) => materialAccess(db, u, m)).map((m) => safeMaterial(m, staff));

  const releases = db.releases
    .filter((r) => releaseAccess(db, u, r))
    .map(({ snapshot, ...r }) => ({ ...r, snapshot: safeMaterial(snapshot, staff) }));

  const assignments = releases.map((r) => ({
    ...r.snapshot,
    id: r.id,
    materialId: r.materialId,
    classId: r.sectionId,
    teacherId: r.teacherId,
    due: r.due,
    opensAt: r.opensAt,
    closesAt: r.closesAt,
    allowLate: r.allowLate,
    releaseStatus: r.status,
    attemptLimit: r.attemptLimit,
    timeLimit: r.timeLimit,
    createdAt: r.createdAt,
  }));

  const modules = curriculum
    .filter((m) => m.kind === 'lesson')
    .map((m) => ({
      ...m,
      published: m.status === 'published',
      classId: classes.find((c) => c.gradeId === m.gradeId && c.yearId === m.yearId)?.id,
      body: m.body || '',
      url: m.url || '',
    }));

  const ens = db.enrollments.filter(
    (e) =>
      e.status !== 'withdrawn' && (u.role === 'admin' ||
      (e.yearId === activeYear(db)?.id &&
        (staff ? classes.some((c) => c.id === e.sectionId) : family(db, u).includes(e.studentId))))
  );

  const ses = db.subjectEnrollments.filter(
    (s) =>
      ens.some((e) => e.id === s.enrollmentId) &&
      (u.role !== 'teacher' ||
        db.teachingAssignments.some(
          (t) =>
            t.teacherId === u.id &&
            t.subjectId === s.subjectId &&
            ens.some((e) => e.id === s.enrollmentId && e.sectionId === t.sectionId)
        ))
  );

  const subjects = db.gradeSubjects.filter(
    (s) =>
      u.role === 'admin' ||
      (u.role === 'teacher' &&
        db.teachingAssignments.some(
          (t) => t.subjectId === s.id && t.teacherId === u.id && classes.some((c) => c.id === t.sectionId)
        )) ||
      ses.some((se) => se.subjectId === s.id)
  );

  return {
    rooms: u.role === 'admin' ? db.rooms || [...new Set([...db.classes,...db.teachingAssignments].map(r => r.room).filter(Boolean))] : [],
    schoolVersion: 2,
    schoolYears: db.schoolYears,
    gradeLevels: db.gradeLevels,
    gradeSubjects: subjects,
    teachingAssignments: db.teachingAssignments.filter(
      (t) => u.role === 'admin' || (classes.some((c) => c.id === t.sectionId) && subjects.some((s) => s.id === t.subjectId))
    ),
    enrollments: ens,
    subjectEnrollments: ses,
    curriculum,
    releases,
    modules,
    assignments,
    gradeWeights: db.gradeWeights,
    quizAttempts: db.quizAttempts
      .filter(
        (a) =>
          u.role === 'admin' ||
          (u.role === 'teacher' && assignments.some((r) => r.id === a.releaseId)) ||
          a.studentId === u.id
      )
      .map(({ answers, ...a }) => a),
  };
}

function audit(db, u, action, target) {
  db.audit.push({ id: id(), actor: u.name, action, target, at: stamp() });
  db.audit = db.audit.slice(-2000);
}

// Handles all `school.*` domain actions (academic setup, enrollment, curriculum versioning, releases, and quizzes)
export function schoolMutate(db, u, action, p) {
  migrate(db);

  if (
    action === 'school.release.save' ||
    action === 'school.release.withdraw'
  ) {
    fail(
      u.role === 'teacher',
      'Only assigned teachers can release, schedule, or withdraw class activities.',
      403
    );
  }

  let result;
  const admin = () => fail(u.role === 'admin');

  const section = (sid) => {
    const row = db.classes.find(item => item.id === sid);
    fail(row, 'Select an existing section.', 400);
    return row;
  };
  const subject = (sid) => {
    const s = db.gradeSubjects.find((s) => s.id === sid);
    fail(s, 'Select a subject offering.', 400);
    return s;
  };

  if (action === 'school.room.save') {
    admin();
    const room = req(p.name,'Room name');
    db.rooms ||= [...new Set([...db.classes,...db.teachingAssignments].map(r => r.room).filter(Boolean))];
    const original = p.originalName;
    if (original) fail(db.rooms.includes(original), 'This room has changed. Refresh the room list.', 409);
    fail(room.length <= 200, 'Room name must be at most 200 characters.', 400);
    fail(!db.rooms.some(name => name !== original && name.trim().toLowerCase() === room.toLowerCase()), 'This room already exists.', 409);
    if (original) {
      db.rooms[db.rooms.indexOf(original)] = room;
      for (const record of [...db.classes, ...db.teachingAssignments]) {
        if (record.room?.trim().toLowerCase() === original.toLowerCase()) record.room = room;
      }
    } else {
      db.rooms.push(room);
    }
    result = room;
  } else if (action === 'school.year.save') {
    admin();
    const old = db.schoolYears.find((y) => y.id === p.id);
    const y = {
      id: old?.id || id(),
      name: req(p.name, 'School year'),
      currentQuarter: number(p.currentQuarter, 1, 4, 'Quarter'),
      active: !!p.active,
    };
    fail(!db.schoolYears.some((v) => v.name === y.name && v.id !== y.id), 'School year already exists.', 409);
    fail(Number.isInteger(y.currentQuarter), 'Quarter must be a whole number.', 400);
    if (y.active) db.schoolYears.forEach((v) => (v.active = false));
    if (old?.active && !y.active) fail(false, 'Activate another school year before deactivating this one.', 400);
    old ? Object.assign(old, y) : db.schoolYears.push(y);
    result = y.id;
  } else if (action === 'school.grade.save') {
    admin();
    const old = db.gradeLevels.find((g) => g.id === p.id);
    const name = req(p.name, 'Grade level');
    fail(!db.gradeLevels.some((g) => g.name.toLowerCase() === name.toLowerCase() && g.id !== old?.id), 'Grade level already exists.', 409);
    if (old) old.name = name;
    else db.gradeLevels.push({ id: (result = id()), name });
  } else if (action === 'school.subject.save') {
    admin();
    fail(db.schoolYears.some((y) => y.id === p.yearId) && db.gradeLevels.some((g) => g.id === p.gradeId), 'Select year and grade.', 400);
    const old = db.gradeSubjects.find(s => s.id === p.id);
    if (p.id) fail(old && old.yearId === p.yearId && old.gradeId === p.gradeId,
      'Subject offering has changed. Refresh the list.', 409);
    const name = req(p.name, 'Subject');
    fail(
      !db.gradeSubjects.some((g) => g.id !== old?.id && g.yearId === p.yearId && g.gradeId === p.gradeId && g.name.trim().toLowerCase() === name.toLowerCase()),
      'Subject already exists for this year and grade.',
      409
    );
    result = old?.id || id();
    if (old) old.name = name;
    else db.gradeSubjects.push({ id: result, yearId: p.yearId, gradeId: p.gradeId, name });
  } else if (action === 'school.section.save') {
    admin();
    fail(db.schoolYears.some((y) => y.id === p.yearId) && db.gradeLevels.some((g) => g.id === p.gradeId), 'Select year and grade.', 400);
    fail(db.users.some((u) => u.id === p.adviserId && u.role === 'teacher' && u.active), 'Select an active adviser.', 400);

    const old = db.classes.find((c) => c.id === p.id);
    if (old) {
      fail(
        old.yearId === p.yearId && old.gradeId === p.gradeId,
        'Existing sections cannot move between years or grades. Create a new section.',
        409
      );
    }

    const c = {
      id: old?.id || id(),
      yearId: p.yearId,
      gradeId: p.gradeId,
      name: req(p.name, 'Section'),
      adviserId: p.adviserId,
      teacherId: p.adviserId,
      room: req(p.room, 'Room'),
      time: str(p.time) || 'See subject schedules',
      days: [1, 2, 3, 4, 5],
    };
    fail(
      !db.classes.some(
        (v) => v.id !== c.id && v.yearId === c.yearId && v.gradeId === c.gradeId && v.name.toLowerCase() === c.name.toLowerCase()
      ),
      'Section already exists.',
      409
    );
    old ? Object.assign(old, c) : db.classes.push(c);
    result = c.id;
  } else if (action === 'school.teaching.save') {
    admin();
    const c = section(p.sectionId);
    const s = subject(p.subjectId);
    fail(c.gradeId === s.gradeId && c.yearId === s.yearId, 'Subject must match section year and grade.', 400);
    fail(db.users.some((u) => u.id === p.teacherId && u.role === 'teacher' && u.active), 'Select an active teacher.', 400);

    const old = db.teachingAssignments.find((t) => t.sectionId === c.id && t.subjectId === s.id);
    const days = (p.days || []).map(Number);
    fail(days.length && days.every((d) => Number.isInteger(d) && d >= 0 && d <= 6), 'Select teaching days.', 400);

    const t = {
      id: old?.id || id(),
      sectionId: c.id,
      subjectId: s.id,
      teacherId: p.teacherId,
      time: req(p.time, 'Schedule'),
      room: req(p.room, 'Room'),
      days: [...new Set(days)],
    };
    fail(!old || old.id === p.id, 'This subject already has a teacher. Edit the existing assignment.', 409);
    fail(!p.id || old?.id === p.id, 'Teaching assignment changed. Reopen it.', 409);
    fail(!old || old.teacherId === t.teacherId || p.replaceTeacherId === old.teacherId, 'Confirm the current teacher before replacing this assignment.', 409);
    const conflict = scheduleError(t, db.teachingAssignments.filter(row =>
      db.classes.some(group => group.id === row.sectionId && group.yearId === c.yearId)));
    fail(!conflict, conflict, 409);
    old ? Object.assign(old, t) : db.teachingAssignments.push(t);
    result = t.id;
  } else if (action === 'school.enrollment.save') {
    admin();
    const old = db.enrollments.find((e) => e.id === p.id);
    if (old && p.status === 'withdrawn') {
      fail(old.studentId === p.studentId && old.sectionId === p.sectionId, 'Withdraw the original enrollment.', 409);
      old.status = 'withdrawn';
      result = old.id;
    } else {
      const c = section(p.sectionId);
      fail(db.users.some((u) => u.id === p.studentId && u.role === 'student' && u.active), 'Select an active student.', 400);
      fail(['draft', 'confirmed', 'withdrawn'].includes(p.status), 'Invalid enrollment status.', 400);

      const subjectIds = [...new Set(p.subjectIds || [])];
      fail(
        subjectIds.length && subjectIds.every((sid) => db.gradeSubjects.some((s) => s.id === sid && s.gradeId === c.gradeId && s.yearId === c.yearId)),
        'Select subjects matching the section.',
        400
      );

      if (old) {
        fail(old.studentId === p.studentId && old.yearId === c.yearId, 'Student and school year cannot change on an enrollment.', 409);
      }
      fail(
        !db.enrollments.some(
          (e) => e.id !== old?.id && e.studentId === p.studentId && e.yearId === c.yearId && e.status !== 'withdrawn' && p.status !== 'withdrawn'
        ),
        'Student already has an enrollment for this school year. Edit it instead.',
        409
      );

      const en = { id: old?.id || id(), yearId: c.yearId, sectionId: c.id, studentId: p.studentId, status: p.status };
      old ? Object.assign(old, en) : db.enrollments.push(en);

      db.subjectEnrollments = db.subjectEnrollments.filter((s) => s.enrollmentId !== en.id);
      subjectIds.forEach((sid) => db.subjectEnrollments.push({ id: id(), enrollmentId: en.id, subjectId: sid }));
      result = en.id;
    }
  } else if (action === 'school.material.save') {
    admin();
    const s = subject(p.subjectId);
    const old = db.curriculum.find((m) => m.id === p.id);
    if (old) fail(old.status === 'draft', 'Published materials are immutable. Create a revision.', 409);
    fail(['lesson', 'activity', 'quiz'].includes(p.kind), 'Choose a material type.', 400);

    const quarter = number(p.quarter, 1, 4, 'Quarter');
    fail(Number.isInteger(quarter), 'Quarter must be a whole number.', 400);

    const attachment = file(p.file) || old?.file;
    fail(p.kind !== 'lesson' || !attachment || attachment.type === 'application/pdf', 'Lesson uploads must be PDF.', 400);

    const m = {
      id: old?.id || id(),
      subjectId: s.id,
      subject: s.name,
      yearId: s.yearId,
      gradeId: s.gradeId,
      quarter,
      kind: p.kind,
      title: req(p.title, 'Title'),
      body: str(p.body, 20000),
      instructions: str(p.instructions, 10000),
      rubric: str(p.rubric, 4000),
      file: attachment,
      status: 'draft',
      version: old?.version || 1,
      revisionOf: old?.revisionOf || '',
      createdAt: old?.createdAt || stamp(),
      url: '',
    };

    if (m.kind === 'lesson') {
      fail(m.body || m.file, 'Add lesson text or a PDF.', 400);
    } else {
      m.instructions = req(p.instructions, 'Instructions', 10000);
      fail(['written', 'performance', 'exam'].includes(p.category), 'Choose grading category.', 400);
      m.category = p.category;
      m.maxScore = number(p.maxScore, 1, 1000, 'Maximum score');
    }

    if (m.kind === 'quiz') {
      fail(Array.isArray(p.questions) && p.questions.length > 0 && p.questions.length <= 100, 'Add 1–100 questions.', 400);
      m.questions = p.questions.map((q) => {
        fail(['mcq', 'boolean'].includes(q.type), 'Invalid question type.', 400);
        const options = q.type === 'boolean' ? ['True', 'False'] : (q.options || []).map((v) => req(v, 'Option', 500));
        fail(options.length >= 2 && options.length <= 6, 'Use 2–6 options.', 400);
        const answer = number(q.answer, 0, options.length - 1, 'Correct answer');
        fail(Number.isInteger(answer), 'Select a correct option.', 400);
        return { id: q.id || id(), type: q.type, prompt: req(q.prompt, 'Question', 2000), options, answer };
      });
    }

    old ? Object.assign(old, m) : db.curriculum.push(m);
    result = m.id;
  } else if (action === 'school.material.publish') {
    admin();
    const ids = p.ids || [p.id];
    fail(ids.length > 0, 'Select drafts.', 400);
    const selected = ids.map((i) => db.curriculum.find((m) => m.id === i));
    fail(selected.every((m) => m && m.status === 'draft'), 'Only existing drafts may be published.', 409);

    selected.forEach((m) => {
      m.status = 'published';
      m.publishedAt = stamp();
      if (m.revisionOf) {
        const previous = db.curriculum.find((v) => v.id === m.revisionOf);
        if (previous) previous.status = 'archived';
      }
    });
  } else if (action === 'school.material.reuse') {
    admin();
    const source = db.curriculum.find(m => m.id === p.id);
    fail(source && source.status !== 'draft', 'Select a published or archived material.', 409);
    const target = subject(p.subjectId);
    fail(target.yearId !== source.yearId, 'Choose a subject offering in another school year.', 400);
    const quarter = number(p.quarter, 1, 4, 'Quarter');
    fail(Number.isInteger(quarter), 'Quarter must be a whole number.', 400);
    const copy = { ...structuredClone(source), id: id(), status: 'draft', version: 1,
      revisionOf: null, createdAt: stamp(), createdBy: u.id, yearId: target.yearId,
      gradeId: target.gradeId, subjectId: target.id, subject: target.name, quarter };
    delete copy.publishedAt;
    db.curriculum.push(copy);
    result = copy.id;
  } else if (action === 'school.material.revise') {
    admin();
    const m = db.curriculum.find((m) => m.id === p.id);
    fail(m && m.status !== 'draft', 'Select a published or archived material.', 400);

    const copy = {
      ...structuredClone(m),
      id: id(),
      status: 'draft',
      version: m.version + 1,
      revisionOf: m.id,
      createdAt: stamp(),
    };
    delete copy.publishedAt;
    db.curriculum.push(copy);
    result = copy.id;
  } else if (action === 'school.material.archive') {
    admin();
    const m = db.curriculum.find((m) => m.id === p.id);
    fail(m, 'Material not found.', 404);
    m.status = 'archived';
  } else if (action === 'school.release.save') {
    const m = db.curriculum.find((m) => m.id === p.materialId);
    fail(m && m.status === 'published' && m.kind !== 'lesson', 'Select a published activity or quiz.', 400);

    const c = section(p.sectionId);
    fail(c.gradeId === m.gradeId && c.yearId === m.yearId, 'Activity and section must have the same year and grade.', 400);
    fail(c.yearId === activeYear(db)?.id, 'Release activities in the active school year.', 400);
    fail(teaches(db, u, c.id, m.subjectId));

    const old = db.releases.find((r) => r.id === p.id);
    if (old) {
      fail(teaches(db, u, old.sectionId, old.subjectId));
      fail(old.materialId === m.id && old.sectionId === c.id, 'Release identity cannot change.', 409);
      fail(
        !db.submissions.some((s) => s.assignmentId === old.id) && !db.quizAttempts.some((a) => a.releaseId === old.id),
        'An activity already started or submitted cannot be changed.',
        409
      );
    }

    fail(
      !db.releases.some((r) => r.id !== old?.id && r.materialId === m.id && r.sectionId === c.id),
      'This activity already has a release for that section.',
      409
    );

    const opensAt = instant(p.opensAt);
    const due = instant(p.due);
    const closesAt = p.closesAt ? instant(p.closesAt) : '';
    fail(opensAt <= due && (!closesAt || closesAt >= due), 'Use opening ≤ due ≤ closing time.', 400);

    const attemptLimit = number(p.attemptLimit || 1, 1, 5, 'Attempts');
    const timeLimit = number(p.timeLimit || 30, 1, 180, 'Time limit');
    fail(Number.isInteger(attemptLimit) && Number.isInteger(timeLimit), 'Attempts and minutes must be whole numbers.', 400);

    const r = {
      id: old?.id || id(),
      materialId: m.id,
      sectionId: c.id,
      subjectId: m.subjectId,
      teacherId: u.id,
      snapshot: structuredClone(m),
      opensAt,
      due,
      closesAt,
      allowLate: !!p.allowLate,
      status: 'published',
      attemptLimit,
      timeLimit,
      createdAt: old?.createdAt || stamp(),
    };
    old ? Object.assign(old, r) : db.releases.push(r);
    result = r.id;
  } else if (action === 'school.release.withdraw') {
    const r = db.releases.find((r) => r.id === p.id);
    fail(r, 'Release not found.', 404);
    fail(teaches(db, u, r.sectionId, r.subjectId));
    fail(
      !db.submissions.some((s) => s.assignmentId === r.id) && !db.quizAttempts.some((a) => a.releaseId === r.id),
      'Started activities cannot be withdrawn.',
      409
    );
    r.status = 'withdrawn';
  } else if (action === 'school.weights.save') {
    admin();
    const weights = Object.fromEntries(['written', 'exam', 'performance'].map((k) => [k, number(p[k], 0, 100, k)]));
    fail(Object.values(weights).reduce((a, b) => a + b, 0) === 100, 'Weights must total 100%.', 400);
    db.gradeWeights = weights;
  } else if (action === 'school.quiz.start' || action === 'school.quiz.submit') {
    fail(u.role === 'student');
    const r = db.releases.find((r) => r.id === p.releaseId);
    checkSubmission(db, u, r);
    fail(r.snapshot.kind === 'quiz', 'Not a quiz.', 400);

    const attempts = db.quizAttempts.filter((a) => a.releaseId === r.id && a.studentId === u.id);

    if (action.endsWith('start')) {
      const running = attempts.find((a) => !a.finishedAt && Date.parse(a.expiresAt) > Date.now());
      if (running) return { handled: true, result: running.id };

      fail(attempts.length < r.attemptLimit, 'No attempts remaining.', 409);
      const expires = Math.min(
        Date.now() + r.timeLimit * 60000,
        r.closesAt ? Date.parse(r.closesAt) : Infinity,
        !r.allowLate ? Date.parse(r.due) : Infinity
      );
      const a = {
        id: id(),
        releaseId: r.id,
        studentId: u.id,
        startedAt: stamp(),
        expiresAt: new Date(expires).toISOString(),
      };
      db.quizAttempts.push(a);
      result = a.id;
    } else {
      const a = attempts.find((a) => a.id === p.attemptId);
      fail(a && !a.finishedAt, 'Attempt not available.', 409);
      fail(Date.now() <= Date.parse(a.expiresAt), 'Time has expired. This attempt is used.', 409);

      const questions = r.snapshot.questions;
      const answers = p.answers;
      fail(
        Array.isArray(answers) &&
          answers.length === questions.length &&
          answers.every((v, i) => Number.isInteger(v) && v >= 0 && v < questions[i].options.length),
        'Answer every question.',
        400
      );

      a.answers = answers;
      a.finishedAt = stamp();
      a.score =
        Math.round((questions.filter((q, i) => q.answer === answers[i]).length / questions.length) * r.snapshot.maxScore * 100) /
        100;

      // Keep the highest completed attempt score on the student's gradebook submission
      const old = db.submissions.find((s) => s.assignmentId === r.id && s.studentId === u.id);
      if (!old || a.score > old.score) {
        const s = {
          id: old?.id || id(),
          studentId: u.id,
          assignmentId: r.id,
          text: 'Online quiz completed.',
          score: a.score,
          feedback: 'Automatically scored. Highest completed attempt counts.',
          submittedAt: a.finishedAt,
          gradedAt: a.finishedAt,
          graderId: 'system',
        };
        old ? Object.assign(old, s) : db.submissions.push(s);
      }
      result = a.id;
    }
  } else {
    return { handled: false };
  }

  // Keep old display fields synchronized without using them for authorization
  for (const s of db.users.filter((u) => u.role === 'student')) {
    s.classId = enrollments(db, s.id)[0]?.sectionId || '';
  }

  audit(db, u, action, result || p.id || '');
  return { handled: true, result };
}

export function checkSubmission(db, u, r) {
  fail(
    r && r.status === 'published' && enrolled(db, u.id, r.sectionId, r.subjectId),
    'This activity is not available to your enrollment.'
  );
  const now = Date.now();
  fail(now >= Date.parse(r.opensAt), 'This activity is not open yet.', 403);
  fail(!r.closesAt || now <= Date.parse(r.closesAt), 'This activity is closed.', 409);
  fail(r.allowLate || now <= Date.parse(r.due), 'The deadline has passed.', 409);
}