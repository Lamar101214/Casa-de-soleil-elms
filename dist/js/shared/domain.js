import { periodOpen } from './attendance-period.js';
import { timeRange } from './timetable.js';
import {
  schoolProjection,
  schoolMutate,
  classAccess,
  teaches,
  enrollments
} from './school.js';

import {
  initializeStudentWorkflow,
  projectStudentWorkflow,
  mutateStudentWorkflow,
  prepareStudentSubmission,
  completeStudentSubmission
} from './student-workflow.js';

export class AppError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = 'AppError';
    this.status = status;
  }
}

const check = (
  condition,
  message = 'You do not have permission to do this.',
  status = 403
) => {
  if (!condition) {
    throw new AppError(message, status);
  }
};

const text = (value, max = 200) =>
  String(value ?? '').trim().slice(0, max);

const required = (value, label, max = 200) => {
  const result = text(value, max);
  check(result, `${label} is required.`, 400);
  return result;
};

const uuid = () => crypto.randomUUID();
const now = () => new Date().toISOString();

function authenticatedUser(db, identity) {
  const user = db.users.find(
    item => item.id === identity?.id && item.active
  );

  check(user, 'Please log in.', 401);
  return user;
}

function publicUser(user) {
  const { passwordHash, demoPassword, learnerReference, birthDate, gender, mustChangePassword, ...safe } = user;
  return safe;
}

export function children(db, user) {
  if (user.role === 'student') {
    return [user.id];
  }

  if (user.role === 'parent') {
    return user.children || [];
  }

  return db.users
    .filter(item => item.role === 'student')
    .map(item => item.id);
}

export function canClass(db, user, classId) {
  return classAccess(db, user, classId);
}

export function canTeach(db, user, classId) {
  return (
    ['teacher', 'admin'].includes(user.role) &&
    canClass(db, user, classId)
  );
}

export function canMessage(db, user, recipient) {
  if (!recipient || !recipient.active || user.id === recipient.id) {
    return false;
  }

  if (user.role === 'admin' || recipient.role === 'admin') {
    return user.role === 'admin'
      ? recipient.role === 'teacher'
      : user.role === 'teacher';
  }

  if (user.role === 'teacher') {
    return (
      ['student', 'parent'].includes(recipient.role) &&
      children(db, recipient).some(studentId => {
        const student = db.users.find(item => item.id === studentId);
        return student && canClass(db, user, student.classId);
      })
    );
  }

  if (recipient.role === 'teacher') {
    return canMessage(db, recipient, user);
  }

  return false;
}

function legacyProject(db, identity) {
  const user = authenticatedUser(db, identity);

  const studentIds = children(db, user).filter(studentId => {
    const student = db.users.find(item => item.id === studentId);
    return student && canClass(db, user, student.classId);
  });

  const assignments = db.assignments.filter(assignment =>
    canClass(db, user, assignment.classId)
  );

  const assignmentIds = new Set(
    assignments.map(assignment => assignment.id)
  );

  return {
    user: publicUser(user),

    users: db.users
      .filter(item =>
        item.id === user.id ||
        canMessage(db, user, item) ||
        studentIds.includes(item.id) ||
        user.role === 'admin'
      )
      .map(publicUser),

    classes: db.classes.filter(item =>
      canClass(db, user, item.id)
    ),

    modules: db.modules.filter(item =>
      canClass(db, user, item.classId) &&
      (item.published || canTeach(db, user, item.classId))
    ),

    assignments,

    submissions: db.submissions.filter(item =>
      assignmentIds.has(item.assignmentId) &&
      studentIds.includes(item.studentId)
    ),

    progress: db.progress.filter(item =>
      studentIds.includes(item.studentId)
    ),

    attendance: user.role === 'teacher' ? db.attendance.filter(row =>
      row.assignmentId
        ? row.teacherId === user.id
        : db.classes.some(section =>
            section.id === (row.sectionId || row.classId) &&
            (section.adviserId || section.teacherId) === user.id)
    ) : [],

    events: db.events.filter(item =>
      !item.classId || canClass(db, user, item.classId)
    ),

    announcements: db.announcements.filter(item =>
      !item.classId || canClass(db, user, item.classId)
    ),

    messages: db.messages.filter(item =>
      (
        user.role === 'admin' ||
        item.from === user.id ||
        item.to === user.id
      ) &&
      (item.status === 'visible' || user.role === 'admin')
    ),

    tasks: db.tasks.filter(item => item.userId === user.id),

    audit: user.role === 'admin'
      ? db.audit.filter(entry => !entry.action?.startsWith('attendance.')).slice(-100).reverse()
      : []
  };
}

function file(value) {
  if (!value) {
    return undefined;
  }

  check(
    [
      'application/pdf',
      'image/png',
      'image/jpeg',
      'text/plain'
    ].includes(value.type),
    'Use PDF, PNG, JPG, or TXT.',
    400
  );

  check(
    typeof value.data === 'string' &&
    /^[A-Za-z0-9+/]*={0,2}$/.test(value.data) &&
    value.data.length <= 2796204,
    'File must be under 2 MB.',
    400
  );

  return {
    name: required(value.name, 'Filename', 120),
    type: value.type,
    data: value.data
  };
}

function date(value) {
  const result = text(value, 16);

  check(
    /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/.test(result) &&
    !Number.isNaN(Date.parse(result)),
    'Enter a valid date.',
    400
  );

  return result;
}

function addAudit(db, user, action, target) {
  db.audit.push({
    id: uuid(),
    actor: user.name,
    action,
    target: target || '',
    at: now()
  });

  if (db.audit.length > 2000) {
    db.audit.splice(0, db.audit.length - 2000);
  }
}

function legacyMutate(db, identity, action, payload = {}) {
  const user = authenticatedUser(db, identity);
  const p = payload;
  let result;

  const requireTeachingAccess = classId => {
    check(canTeach(db, user, classId));
  };

  switch (action) {
    case 'submission.save': {
      check(user.role === 'student');

      const assignment = db.assignments.find(
        item => item.id === p.assignmentId
      );

      check(
        assignment && canClass(db, user, assignment.classId),
        'This activity is not available to your enrollment.'
      );

      const existing = db.submissions.find(item =>
        item.assignmentId === assignment.id &&
        item.studentId === user.id
      );

      check(
        existing?.score == null,
        'Graded work cannot be replaced.',
        409
      );

      const attachment = file(p.file) || existing?.file;
      const answer = text(p.text, 10000);

      check(
        answer || attachment,
        'Add your answer or attach a file.',
        400
      );

      const submission = {
        id: existing?.id || uuid(),
        studentId: user.id,
        assignmentId: assignment.id,
        text: answer,
        file: attachment,
        score: null,
        feedback: '',
        submittedAt: now()
      };

      if (existing) {
        Object.assign(existing, submission);
      } else {
        db.submissions.push(submission);
      }

      result = submission.id;
      break;
    }

    case 'submission.grade': {
      const submission = db.submissions.find(
        item => item.id === p.id
      );

      check(submission, 'Submission not found.', 404);

      check(
             submission.revisionRequest?.status !== 'requested',
             'Wait for the student to resubmit before saving a draft grade.',  409
);

      const assignment = db.assignments.find(
        item => item.id === submission.assignmentId
      );

      check(assignment, 'Activity not found.', 404);
      requireTeachingAccess(assignment.classId);

      const score = Number(p.score);

      check(
        p.score !== '' &&
        p.score != null &&
        Number.isFinite(score) &&
        score >= 0 &&
        score <= assignment.maxScore,
        `Score must be 0–${assignment.maxScore}.`,
        400
      );

      Object.assign(submission, {
        score,
        feedback: text(p.feedback, 4000),
        graderId: user.id,
        gradedAt: now()
      });

      result = submission.id;
      break;
    }

    case 'event.save':
    case 'announcement.save': {
      check(['teacher', 'admin'].includes(user.role));

      if (p.classId) {
        requireTeachingAccess(p.classId);
      } else {
        check(
          user.role === 'admin',
          'Only admins can publish school-wide items.'
        );
      }

      const item = {
        id: uuid(),
        title: required(p.title, 'Title'),
        classId: p.classId || ''
      };

      if (action === 'event.save') {
        Object.assign(item, {
          date: date(p.date),
          time: text(p.time, 5),
          description: text(p.description, 4000),
          creatorId: user.id
        });

        db.events.push(item);
      } else {
        Object.assign(item, {
          body: required(p.body, 'Announcement', 4000),
          createdAt: now(),
          authorId: user.id
        });

        db.announcements.push(item);
      }

      result = item.id;
      break;
    }

    case 'event.delete':
    case 'announcement.delete': {
      const collection = action === 'event.delete'
        ? 'events'
        : 'announcements';

      const item = db[collection].find(record => record.id === p.id);

      check(item, 'Record not found.', 404);

      check(
        user.role === 'admin' ||
        (
          user.role === 'teacher' &&
          (item.authorId === user.id || item.creatorId === user.id)
        )
      );

      db[collection] = db[collection].filter(
        record => record.id !== p.id
      );

      result = p.id;
      break;
    }

    case 'message.send': {
      const recipient = db.users.find(item => item.id === p.to);

      check(
        canMessage(db, user, recipient),
        'You can only contact your assigned teacher, linked family, or school administrator.'
      );

      const message = {
        id: uuid(),
        from: user.id,
        to: p.to,
        body: required(p.body, 'Message', 4000),
        status: 'visible',
        createdAt: now()
      };

      db.messages.push(message);
      result = message.id;
      break;
    }

    case 'message.moderate': {
      check(user.role === 'admin');

      const message = db.messages.find(item => item.id === p.id);
      check(message, 'Message not found.', 404);

      message.status = p.hidden ? 'hidden' : 'visible';
      result = message.id;
      break;
    }

    case 'task.save': {
      check(['teacher', 'admin'].includes(user.role));

      const existing = db.tasks.find(item =>
        item.id === p.id && item.userId === user.id
      );

      if (existing) {
        existing.done = !!p.done;
        result = existing.id;
      } else {
        const task = {
          id: uuid(),
          userId: user.id,
          title: required(p.title, 'Task'),
          done: false
        };

        db.tasks.push(task);
        result = task.id;
      }

      break;
    }

    case 'user.save': {
      check(user.role === 'admin');

      const existing = db.users.find(item => item.id === p.id);
      const role = existing?.role || p.role;

      check(
        ['teacher', 'student', 'parent', 'admin'].includes(role),
        'Invalid role.',
        400
      );

      const username = required(
        p.username,
        'Username',
        60
      ).toLowerCase();

      check(
        /^[a-z0-9._-]+$/.test(username),
        'Use letters, numbers, dots, dashes, or underscores.',
        400
      );

      check(
        !db.users.some(item =>
          item.username === username &&
          item.id !== existing?.id
        ),
        'Username is already used.',
        409
      );

      check(
        !(existing?.id === user.id && p.active === false),
        'You cannot disable your own account.',
        400
      );

      if (role === 'parent') {
        check(
          Array.isArray(p.children) &&
          p.children.every(studentId =>
            db.users.some(item =>
              item.id === studentId && item.role === 'student'
            )
          ),
          'Select valid children.',
          400
        );
      }

      const account = {
        id: existing?.id || uuid(),
        role,
        username,
        name: required(p.name, 'Name'),
        active: p.active !== false,
        subject: text(p.subject),
        ...(role === 'student'
          ? { classId: existing?.classId || '' }
          : {}),
        ...(role === 'parent'
          ? { children: [...p.children] }
          : {})
      };

      if (role === 'student' && Object.hasOwn(p,'learnerReference')) {
        const ref = text(p.learnerReference);
        check(!ref || /^[A-Za-z0-9-]{1,40}$/.test(ref), 'Enter a valid learner ID.', 400);
        check(!ref || !db.users.some(row => row.id !== account.id && row.learnerReference?.toLowerCase() === ref.toLowerCase()), 'A student already uses this learner ID.', 409);
        Object.assign(account, {learnerReference:ref, birthDate:text(p.birthDate), gender:text(p.gender)});
      }
      if (existing) {
        Object.assign(existing, account);
      } else {
        db.users.push(account);
      }

      result = account.id;
      break;
    }

    default:
      throw new AppError('Unknown action.', 404);
  }

  addAudit(
    db,
    user,
    action,
    result || p.id || p.assignmentId || p.studentId || ''
  );

  return result;
}

function saveAttendanceBatch(db, user, payload) {
  const section = db.classes.find(
    item => item.id === payload.sectionId
  );

  check(section, 'Section not found.', 404);

  const year = db.schoolYears.find(
    item => item.id === section.yearId
  );

  check(
    year?.active && payload.yearId === section.yearId,
    'Attendance can only be edited in the active school year.',
    409
  );

  const slot = db.teachingAssignments.find(t => t.id === payload.assignmentId && t.sectionId === section.id);
  check(user.role === 'teacher' && slot && slot.teacherId === user.id,'Only the scheduled teacher can record attendance.',403);
  const attendanceDate = payload.date;
  check(periodOpen(slot,attendanceDate),'Attendance is open only during this scheduled class in Philippine time.',409);
  const periodTime = timeRange(slot.time).join('-');
  check(periodTime === payload.periodTime,'The class time changed. Refresh the register.',409);

  check(
    Array.isArray(payload.records) &&
    payload.records.length > 0 &&
    payload.records.length <= 1000,
    'Select attendance for at least one student.',
    400
  );

  const enrolledIds = new Set(
    db.enrollments
      .filter(item =>
        item.status === 'confirmed' &&
        item.sectionId === section.id &&
        item.yearId === section.yearId && db.subjectEnrollments.some(se => se.enrollmentId === item.id && se.subjectId === slot.subjectId)
      )
      .map(item => item.studentId)
  );

  const validStatuses = new Set([
    'present',
    'late',
    'absent',
    'excused',
    'offline'
  ]);

  const seen = new Set();
  const changes = [];

  // Validate the entire batch before changing any records.
  for (const row of payload.records) {
    check(
      row && typeof row === 'object' && !Array.isArray(row),
      'Invalid attendance row.',
      400
    );

    check(
      !seen.has(row.studentId),
      'The attendance request contains a duplicate student.',
      400
    );

    seen.add(row.studentId);

    const student = db.users.find(item =>
      item.id === row.studentId &&
      item.role === 'student' &&
      item.active
    );

    check(
      student && enrolledIds.has(student.id),
      'A student is no longer actively enrolled in this section. Refresh the roster.',
      409
    );

    check(
      validStatuses.has(row.status),
      `Choose a valid attendance status for ${student.name}.`,
      400
    );

    check(
      typeof row.remarks === 'string' &&
      row.remarks.length <= 500,
      'Remarks must be text of no more than 500 characters.',
      400
    );

    check(
      Number.isInteger(row.revision) && row.revision >= 0,
      'Invalid attendance revision. Refresh the roster.',
      400
    );

    const matches = db.attendance.filter(item =>
      item.studentId === student.id &&
      item.date === attendanceDate && item.assignmentId === slot.id && item.teacherId === user.id && item.periodTime === periodTime &&
      (item.sectionId || item.classId) === section.id &&
      (!item.yearId || item.yearId === section.yearId)
    );

    check(
      matches.length <= 1,
      'Duplicate saved attendance records require administrator review.',
      409
    );

    const existing = matches[0];

    check(
      row.revision === (existing?.revision ?? 0),
      `Attendance for ${student.name} changed elsewhere. Copy your edits, then refresh the roster.`,
      409
    );

    const remarks = row.remarks.trim();

    if (
      existing &&
      existing.status === row.status &&
      (existing.remarks || '') === remarks
    ) {
      continue;
    }

    changes.push({
      existing,
      studentId: student.id,
      status: row.status,
      remarks
    });
  }

  const timestamp = now();

  for (const change of changes) {
    const existing = change.existing;

    const previous = existing
      ? {
          status: existing.status,
          remarks: existing.remarks || '',
          revision: existing.revision ?? 0
        }
      : null;

    const record = {
      ...existing,
      id: existing?.id || uuid(),
      studentId: change.studentId,
      classId: section.id,
      sectionId: section.id,
      yearId: section.yearId,
      date: attendanceDate, assignmentId:slot.id, subjectId:slot.subjectId, teacherId:user.id, periodTime,
      status: change.status,
      remarks: change.remarks,
      revision: (existing?.revision ?? 0) + 1,
      createdAt: existing?.createdAt || timestamp,
      updatedAt: timestamp,
      updatedBy: user.id
    };

    if (existing) {
      Object.assign(existing, record);
    } else {
      db.attendance.push(record);
    }

    db.audit.push({
      id: uuid(),
      actor: user.name,
      actorId: user.id,
      action: 'attendance.save',
      target: record.id,
      at: timestamp,
      studentId: change.studentId,
      sectionId: section.id,
      date: attendanceDate,
      before: previous,
      after: {
        status: record.status,
        remarks: record.remarks,
        revision: record.revision
      }
    });
  }

  if (db.audit.length > 2000) {
    db.audit.splice(0, db.audit.length - 2000);
  }

  return section.id;
}

export function project(db, identity) {
  initializeStudentWorkflow(db);

  const user = authenticatedUser(db, identity);
  const academic = schoolProjection(db, user);

  const view = {
    ...db,
    modules: academic.modules,
    assignments: academic.assignments
  };

  const result = legacyProject(view, user);

  result.users = result.users.map(item =>
    item.role === 'student'
      ? {
          ...item,
          classId: enrollments(db, item.id)[0]?.sectionId || ''
        }
      : item
  );

  if (user.role === 'admin') {
    for (const row of result.users.filter(row => row.role === 'student')) {
      const source = db.users.find(item => item.id === row.id);
      Object.assign(row, { learnerReference:source.learnerReference, birthDate:source.birthDate, gender:source.gender });
    }
  }
  const teacherIds = new Set(
    academic.teachingAssignments.map(item => item.teacherId)
  );

  for (const teacher of db.users.filter(item =>
    teacherIds.has(item.id) && item.active
  )) {
    if (!result.users.some(item => item.id === teacher.id)) {
      result.users.push(publicUser(teacher));
    }
  }

  const moduleIds = new Set(
    academic.modules.map(item => item.id)
  );

  result.progress = result.progress.filter(item =>
    moduleIds.has(item.moduleId)
  );

  const workflow = projectStudentWorkflow(db, user);

const visibleSubmissionIds = new Set(
  result.submissions.map(item => item.id)
);

const gradeDrafts = ['teacher', 'admin'].includes(user.role)
  ? (db.gradeDrafts || []).filter(item =>
      item.graderId === user.id &&
      visibleSubmissionIds.has(item.submissionId)
    )
  : [];

return {
  ...result,
  ...academic,
  ...workflow,
  gradeDrafts: structuredClone(gradeDrafts)
};

}

function saveGradeDraft(db, user, payload) {
  check(
    ['teacher', 'admin'].includes(user.role),
    'Only teachers and administrators can save draft grades.'
  );

  const submission = db.submissions.find(
    item => item.id === payload.id
  );

  check(submission, 'Submission not found.', 404);

  const release = db.releases.find(
    item => item.id === submission.assignmentId
  );

  check(
    release &&
    teaches(db, user, release.sectionId, release.subjectId),
    'You do not have permission to grade this activity.'
  );

  const rawScore = payload.score;
  const blankScore =
    rawScore == null || String(rawScore).trim() === '';

  const score = blankScore ? null : Number(rawScore);
  const maximum = Number(release.snapshot.maxScore);

  check(
    blankScore ||
    (
      Number.isFinite(score) &&
      score >= 0 &&
      score <= maximum
    ),
    `Score must be 0–${maximum}.`,
    400
  );

  check(
    typeof payload.feedback === 'string' &&
    payload.feedback.length <= 4000,
    'Feedback must contain no more than 4,000 characters.',
    400
  );

  if (!Array.isArray(db.gradeDrafts)) {
    check(
      db.gradeDrafts === undefined,
      'Draft grade storage is invalid.',
      500
    );

    db.gradeDrafts = [];
  }

  // Each reviewer owns their private draft.
  const existing = db.gradeDrafts.find(item =>
    item.submissionId === submission.id &&
    item.graderId === user.id
  );

  const revision = payload.revision ?? 0;

  check(
    Number.isInteger(revision) &&
    revision >= 0 &&
    revision === (existing?.revision ?? 0),
    'This draft changed elsewhere. Copy your feedback, then reopen the review.',
    409
  );

  const draft = {
    id: existing?.id || uuid(),
    submissionId: submission.id,
    graderId: user.id,
    score,
    feedback: payload.feedback,
    revision: (existing?.revision ?? 0) + 1,
    createdAt: existing?.createdAt || now(),
    updatedAt: now()
  };

  if (existing) {
    Object.assign(existing, draft);
  } else {
    db.gradeDrafts.push(draft);
  }

  addAudit(db, user, 'submission.grade.draft', submission.id);

  return draft.id;
}

export function mutate(db, identity, action, payload = {}) {
  initializeStudentWorkflow(db);

  const user = authenticatedUser(db, identity);

  check(
    payload !== null &&
    typeof payload === 'object' &&
    !Array.isArray(payload),
    'Invalid action payload.',
    400
  );

  const p = payload;

  if (action === 'user.delete') {
    check(user.role === 'admin', 'Administrator access required.', 403);
    const account = db.users.find(row => row.id === p.id);
    check(account, 'Account no longer exists. Refresh the directory.', 404);
    check(account.id !== user.id, 'You cannot delete your own account.', 403);
    check(typeof p.confirmUsername === 'string' && p.confirmUsername.trim() === account.username, 'Type the current username exactly to confirm deletion.', 400);
    const links = inMemoryAccountLinks(db,user,account.id);
    if (links.length && !canRemoveWithHistory(db,account)) throw Object.assign(new AppError('This account has linked records.',409), {accountLinks:links});
    for (const parent of db.users.filter(row => row.children?.includes(account.id))) {
      parent.children = parent.children.filter(id => id !== account.id);
    }
    db.users.splice(db.users.indexOf(account),1);
    addAudit(db,user,action,account.id);
    return account.id;
  }

  if (action === 'submission.grade.draft') {
  return saveGradeDraft(db, user, p);
}

  if (action === 'attendance.batch.save') {
    return saveAttendanceBatch(db, user, p);
  }

  // The old action must not bypass batch permissions and validation.
  if (action === 'attendance.save') {
    throw new AppError(
      'Use the class attendance roster and select Save attendance.',
      409
    );
  }

  const workflowAction = mutateStudentWorkflow(
    db,
    user,
    action,
    p
  );

  if (workflowAction.handled) {
    return workflowAction.result;
  }

  const academicAction = schoolMutate(db, user, action, p);

  if (academicAction.handled) {
    return academicAction.result;
  }

  check(
    ![
      'module.save',
      'module.delete',
      'assignment.save',
      'assignment.delete',
      'class.save'
    ].includes(action),
    'Use the curriculum library, class releases, or academic setup.',
    409
  );

  if (action === 'module.complete') {
    check(user.role === 'student');

    const academic = schoolProjection(db, user);

    check(
      academic.modules.some(item =>
        item.id === p.id && item.published
      ),
      'This lesson is not available to your enrollment.'
    );

    db.progress = db.progress.filter(item =>
      !(item.moduleId === p.id && item.studentId === user.id)
    );

    if (p.complete) {
      db.progress.push({
        moduleId: p.id,
        studentId: user.id
      });
    }

    return p.id;
  }

  const academic = schoolProjection(db, user);
  let previousSubmission = null;

  if (action === 'submission.save') {
    previousSubmission = prepareStudentSubmission(
      db,
      user,
      p.assignmentId
    );
  }

  if (action === 'submission.grade') {
    const submission = db.submissions.find(
      item => item.id === p.id
    );

    check(submission, 'Submission not found.', 404);

    check(
     submission.revisionRequest?.status !== 'requested',
     'This work is awaiting revision. Grade the new submission after the student resubmits.', 409
    );

    const release = db.releases.find(
      item => item.id === submission.assignmentId
    );

    check(
      release &&
      teaches(db, user, release.sectionId, release.subjectId),
      'You do not have permission to grade this activity.'
    );
  }

  const view = {
    ...db,
    modules: academic.modules,
    assignments: academic.assignments
  };

  const result = legacyMutate(view, user, action, p);

  for (const key of [
    'users',
    'classes',
    'submissions',
    'progress',
    'attendance',
    'events',
    'announcements',
    'messages',
    'tasks',
    'audit'
  ]) {
    db[key] = view[key];
  }

  if (action === 'submission.grade') {
  // Successful publication clears this reviewer's private draft.
  db.gradeDrafts = (db.gradeDrafts || []).filter(item =>
    !(
      item.submissionId === p.id &&
      item.graderId === user.id
    )
  );
}

  if (action === 'submission.save') {
    return completeStudentSubmission(
      db,
      user,
      p.assignmentId,
      previousSubmission
    );
  }

  return result;
}

export function gradeSummary(
  data,
  studentId,
  subject,
  quarter = null,
  yearId = data.schoolYears?.find(item => item.active)?.id
) {
  const assignments = data.user
    ? data.assignments
    : data.releases
      ? data.releases.map(release => ({
          ...release.snapshot,
          id: release.id,
          classId: release.sectionId
        }))
      : data.assignments;

  const summary = {};

  const weights = data.gradeWeights || {
    written: 30,
    exam: 20,
    performance: 50
  };

  for (const [category, weight] of Object.entries(weights)) {
    const items = assignments
      .filter(assignment =>
        assignment.subject === subject &&
        (!yearId || assignment.yearId === yearId) &&
        assignment.category === category &&
        (!quarter || assignment.quarter === Number(quarter))
      )
      .map(assignment => ({
        assignment,
        submission: data.submissions.find(item =>
          item.studentId === studentId &&
          item.assignmentId === assignment.id
        )
      }))
      .filter(item => item.submission?.score != null);

    if (weight === 0) {
      summary[category] = 0;
    } else if (!items.length) {
      summary[category] = null;
    } else {
      const earned = items.reduce(
        (total, item) => total + item.submission.score,
        0
      );

      const possible = items.reduce(
        (total, item) => total + item.assignment.maxScore,
        0
      );

      summary[category] = earned / possible * weight;
    }
  }

  summary.overall = Object.values(summary).every(
    value => value !== null
  )
    ? summary.written + summary.exam + summary.performance
    : null;

  return summary;
}
export function canRemoveWithHistory(db, account) {
  if (account.active) return false;
  const years = new Set(db.schoolYears.filter(y => y.active).map(y => y.id));
  if (account.role === 'student') {
    return !db.enrollments.some(e => e.studentId === account.id && years.has(e.yearId) &&
      ['draft','confirmed'].includes(e.status));
  }
  return account.role === 'teacher' && !db.classes.some(section => years.has(section.yearId) &&
    ((section.adviserId || section.teacherId) === account.id || db.teachingAssignments.some(t =>
      t.sectionId === section.id && t.teacherId === account.id)));
}

export function inMemoryAccountLinks(db, user, id) {
  check(user?.active && user.role === 'admin','Administrator access required.',403);
  const account = db.users.find(u => u.id === id);
  check(account,'Account no longer exists.',404);
    const ownerKeys = new Set(['actorId','adviserId','teacherId','studentId','userId','ownerId','authorId','creatorId','graderId','senderId','recipientId','from','to','createdBy','updatedBy','publishedBy','moderatedBy','requestedBy','previousGraderId']);
    function referencesAccount(row) {
      if (!row || typeof row !== 'object') return false;
      return Object.entries(row).some(([key,value]) =>
        (ownerKeys.has(key) && value === account.id) || referencesAccount(value));
    }
  const links = [];
  const parents = db.users.filter(u => u.children?.includes(id) || (u.id === id && u.children?.length));
  if (parents.length) links.push({kind:'parent_students',count:parents.reduce((n,p) => n+(p.id===id?p.children.length:1),0),parents:parents.map(({id,name,username})=>({id,name,username}))});
  if (account.classId) links.push({kind:'sections',count:1});
  for (const [kind,rows] of Object.entries(db)) {
    if (kind === 'users' || !Array.isArray(rows)) continue;
    const count = rows.filter(referencesAccount).length;
    if (count) links.push({kind,count});
  }
  return links;
}
