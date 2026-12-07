import { pool } from './database.js';
import { project } from '../dist/js/shared/domain.js';

function camelCase(name) {
  return name.replace(/_([a-z])/g, (_, letter) =>
    letter.toUpperCase()
  );
}

function normalizeValue(value) {
  return value instanceof Date ? value.toISOString() : value;
}

function convertRow(row, aliases = {}) {
  return Object.fromEntries(
    Object.entries(row).map(([key, value]) => [
      aliases[key] || camelCase(key),
      normalizeValue(value)
    ])
  );
}

function numeric(value) {
  return value == null ? null : Number(value);
}

function calendarParts(value) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Manila',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23'
    })
      .formatToParts(new Date(value))
      .filter(part => part.type !== 'literal')
      .map(part => [part.type, part.value])
  );

  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${parts.hour}:${parts.minute}`
  };
}

// SQL is fixed by this module, never supplied by a browser request.
async function readRows(client, sql, aliases = {}) {
  const result = await client.query(sql);
  return result.rows.map(row => convertRow(row, aliases));
}

async function readDatabase(client) {
  const db = {
    // Prevent legacy migration from creating demo school records.
    schoolVersion: 2,

    users: [],
    classes: [],
    modules: [],
    assignments: [],
    submissions: [],
    progress: [],
    attendance: [],
    events: [],
    announcements: [],
    messages: [],
    tasks: [],
    audit: [],

    schoolYears: [],
    gradeLevels: [],
    gradeSubjects: [],
    teachingAssignments: [],
    enrollments: [],
    subjectEnrollments: [],
    curriculum: [],
    releases: [],
    quizAttempts: [],
    assignmentDrafts: [],
    submissionHistory: [],
    gradeDrafts: [],

    // Zero means not configured, not an approved grading policy.
    gradeWeights: {
      written: 0,
      exam: 0,
      performance: 0
    }
  };

  // Password hashes are intentionally excluded.
  db.users = await readRows(client, `
    SELECT id, username, name, role, active, email, created_at
    FROM elms.users WHERE deleted_at IS NULL
    ORDER BY created_at, id
  `);

  const parentLinks = await readRows(client, `
    SELECT parent_id, student_id
    FROM elms.parent_students
  `);

  for (const user of db.users) {
    user.email ||= '';
    user.classId = '';
    user.children = parentLinks
      .filter(link => link.parentId === user.id)
      .map(link => link.studentId);
  }

  db.schoolYears = await readRows(client, `
    SELECT
      id,
      name,
      active,
      current_quarter,
      starts_on::text AS starts_on,
      ends_on::text AS ends_on,
      created_at
    FROM elms.school_years
    ORDER BY name, id
  `);

  db.gradeLevels = await readRows(client, `
    SELECT id, grade_number, name, created_at
    FROM elms.grade_levels
    ORDER BY grade_number
  `);

  db.gradeSubjects = await readRows(client, `
    SELECT *
    FROM elms.grade_subjects
    ORDER BY year_id, grade_id, name, id
  `);

  db.classes = await readRows(client, `
    SELECT *
    FROM elms.sections
    ORDER BY year_id, grade_id, name, id
  `);

  for (const section of db.classes) {
    // Compatibility with older display helpers.
    section.adviserId ||= '';
    section.teacherId = section.adviserId;
  }

  db.teachingAssignments = await readRows(
    client,
    `
      SELECT *
      FROM elms.teaching_assignments
      ORDER BY created_at, id
    `,
    { time_label: 'time' }
  );

  db.enrollments = await readRows(client, `
    SELECT *
    FROM elms.enrollments
    ORDER BY created_at, id
  `);

  db.subjectEnrollments = await readRows(client, `
    SELECT enrollment_id, subject_id, year_id, grade_id
    FROM elms.subject_enrollments
    ORDER BY enrollment_id, subject_id
  `);

  const activeYearId = db.schoolYears.find(year => year.active)?.id;

  for (const student of db.users.filter(user =>
    user.role === 'student'
  )) {
    student.classId = db.enrollments.find(enrollment =>
      enrollment.studentId === student.id &&
      enrollment.yearId === activeYearId &&
      enrollment.status === 'confirmed'
    )?.sectionId || '';
  }

  const subjectNames = new Map(
    db.gradeSubjects.map(subject => [subject.id, subject.name])
  );

  db.curriculum = await readRows(
    client,
    `
      SELECT *
      FROM elms.curriculum_materials
      ORDER BY created_at, id
    `,
    {
      quarter_number: 'quarter',
      resource_url: 'url',
      attachment: 'file'
    }
  );

  for (const material of db.curriculum) {
    material.subject = subjectNames.get(material.subjectId) || '';
    material.maxScore = numeric(material.maxScore);
  }

  db.releases = await readRows(
    client,
    `
      SELECT *
      FROM elms.class_releases
      ORDER BY created_at, id
    `,
    {
      due_at: 'due',
      time_limit_minutes: 'timeLimit'
    }
  );

  for (const release of db.releases) {
    // Snapshots must use the existing application's material format.
    release.snapshot = structuredClone(release.snapshot);

    release.snapshot.subject ||= (
      subjectNames.get(release.subjectId) || ''
    );

    if (release.snapshot.maxScore != null) {
      release.snapshot.maxScore =
        Number(release.snapshot.maxScore);
    }
  }

  db.progress = await readRows(
    client,
    `
      SELECT student_id, material_id, completed_at
      FROM elms.lesson_progress
    `,
    {
      material_id: 'moduleId',
      completed_at: 'at'
    }
  );

  db.assignmentDrafts = await readRows(
    client,
    `
      SELECT *
      FROM elms.assignment_drafts
      ORDER BY created_at, id
    `,
    {
      release_id: 'assignmentId',
      answer_text: 'text'
    }
  );

  db.submissions = await readRows(
    client,
    `
      SELECT *
      FROM elms.submissions
      ORDER BY submitted_at, id
    `,
    {
      release_id: 'assignmentId',
      answer_text: 'text',
      attachment: 'file'
    }
  );

  const submissionsById = new Map();

  for (const submission of db.submissions) {
    submission.score = numeric(submission.score);
    submission.revisionRequests = [];
    submissionsById.set(submission.id, submission);
  }

  const revisionRequests = await readRows(client, `
    SELECT *
    FROM elms.submission_revision_requests
    ORDER BY requested_at, id
  `);

  for (const record of revisionRequests) {
    const submission = submissionsById.get(record.submissionId);

    if (!submission) {
      throw new Error('Revision request references a missing submission.');
    }

    const request = {
      id: record.id,
      status: record.status,
      instructions: record.instructions,
      dueAt: record.dueAt,
      requestedAt: record.requestedAt,
      requestedBy: record.requestedBy,
      resubmittedAt: record.resubmittedAt,
      previousGrade: {
        score: numeric(record.previousScore),
        feedback: record.previousFeedback,
        graderId: record.previousGraderId,
        gradedAt: record.previousGradedAt
      }
    };

    submission.revisionRequests.push(request);
  }

  for (const submission of db.submissions) {
    const requests = submission.revisionRequests;

    submission.revisionRequest =
      requests.find(request => request.status === 'requested') ||
      requests.at(-1) ||
      null;
  }

  db.submissionHistory = await readRows(
    client,
    `
      SELECT *
      FROM elms.submission_history
      ORDER BY submission_id, version
    `,
    {
      answer_text: 'text',
      attachment: 'file'
    }
  );

  for (const version of db.submissionHistory) {
    const submission = submissionsById.get(version.submissionId);

    if (!submission) {
      throw new Error('History references a missing submission.');
    }

    version.assignmentId = submission.assignmentId;
    version.studentId = submission.studentId;
  }

  db.gradeDrafts = await readRows(client, `
    SELECT *
    FROM elms.grade_drafts
    ORDER BY updated_at, id
  `);

  for (const draft of db.gradeDrafts) {
    draft.score = numeric(draft.score);
  }

  db.quizAttempts = await readRows(client, `
    SELECT *
    FROM elms.quiz_attempts
    ORDER BY release_id, student_id, attempt_number
  `);

  for (const attempt of db.quizAttempts) {
    attempt.score = numeric(attempt.score);

    // SQL stores answers as an object; existing quiz logic uses
    // an array ordered by question position.
    const answers = attempt.answers || {};

    attempt.answers = Object.keys(answers)
      .sort((left, right) => Number(left) - Number(right))
      .map(key => answers[key]);
  }

  db.attendance = await readRows(
    client,
    `
      SELECT
        id,
        student_id,
        section_id,
        year_id,
        grade_id,
        attendance_date::text AS attendance_date,
        status,
        remarks,
        revision,
        created_by,
        updated_by,
        created_at,
        updated_at
        , NULL::text AS assignment_id, NULL::text AS subject_id, NULL::text AS teacher_id, NULL::text AS period_time
      FROM elms.attendance
      UNION ALL
      SELECT id, student_id, section_id, year_id, grade_id, attendance_date::text, status, remarks, revision, created_by, updated_by, created_at, updated_at, assignment_id, subject_id, teacher_id, period_time
      FROM elms.period_attendance
      ORDER BY attendance_date, id
    `,
    {
      section_id: 'classId',
      attendance_date: 'date'
    }
  );

  // Retain both names for the daily-attendance helpers.
  for (const record of db.attendance) {
    record.sectionId = record.classId;
  }

  db.announcements = await readRows(
    client,
    `
      SELECT *
      FROM elms.announcements
      ORDER BY created_at, id
    `,
    { section_id: 'classId' }
  );

  db.messages = await readRows(
    client,
    `
      SELECT *
      FROM elms.messages
      ORDER BY created_at, id
    `,
    {
      sender_id: 'from',
      recipient_id: 'to'
    }
  );

  db.events = await readRows(
    client,
    `
      SELECT *
      FROM elms.calendar_events
      ORDER BY starts_at, id
    `,
    {
      section_id: 'classId',
      created_by: 'creatorId'
    }
  );

  for (const event of db.events) {
    Object.assign(event, calendarParts(event.startsAt));
  }

  db.tasks = await readRows(
    client,
    `
      SELECT *
      FROM elms.tasks
      ORDER BY created_at, id
    `,
    { owner_id: 'userId' }
  );

  db.audit = await readRows(
    client,
    `
      SELECT *
      FROM elms.audit_logs
      ORDER BY occurred_at, id
    `,
    {
      actor_name: 'actor',
      occurred_at: 'at'
    }
  );

  const settings = await readRows(client, `
    SELECT written, exam, performance
    FROM elms.grading_settings
    WHERE id = 'school'
  `);

  const gradingConfigured = settings.length === 1;

  if (gradingConfigured) {
    db.gradeWeights = {
      written: Number(settings[0].written),
      exam: Number(settings[0].exam),
      performance: Number(settings[0].performance)
    };
  }

  return { db, gradingConfigured };
}

// Only export projected, role-scoped state.
// Never return the complete database snapshot to the browser.
export async function loadState(userId) {
  const client = await pool.connect();

  try {
    await client.query(
      'BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY'
    );

    const account = await client.query(
      `
        SELECT id
        FROM elms.users
        WHERE id = $1 AND active = TRUE
      `,
      [userId]
    );

    if (!account.rowCount) {
      const error = new Error('Please log in.');
      error.status = 401;
      throw error;
    }

    const { db, gradingConfigured } = await readDatabase(client);

    // Existing domain logic decides what this account may see.
    const state = project(db, { id: userId });

    if (state.user.role === 'admin') {
      state.rooms = (await client.query('SELECT name FROM elms.rooms ORDER BY name')).rows.map(row => row.name);
      const profiles = await client.query("SELECT id, learner_reference, birth_date::text, gender FROM elms.users WHERE role='student'");
      const byId = new Map(profiles.rows.map(record => [record.id, record]));
      for (const user of state.users) {
        const record = byId.get(user.id);
        if (record) Object.assign(user, { learnerReference: record.learner_reference, birthDate: record.birth_date, gender: record.gender });
      }
    }
    state.gradingConfigured = gradingConfigured;

    await client.query('COMMIT');

    return state;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}