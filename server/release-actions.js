import { randomUUID } from 'node:crypto';

function fail(message, status = 400) {
  throw Object.assign(new Error(message), { status });
}

function required(value, label) {
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    value.trim().length > 200
  ) {
    fail(`${label} is required.`);
  }

  return value.trim();
}

function instant(value, label, optional = false) {
  if (optional && (value === '' || value == null)) {
    return null;
  }

  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(value)
  ) {
    fail(`${label} must be a valid UTC date and time.`);
  }

  const date = new Date(value);

  if (
    !Number.isFinite(date.getTime()) ||
    date.toISOString().slice(0, 19) !== value.slice(0, 19)
  ) {
    fail(`Invalid ${label}.`);
  }

  return date.toISOString();
}

function integer(value, label, max, fallback) {
  if (value === undefined || value === '') {
    return fallback;
  }

  if (
    !['string', 'number'].includes(typeof value) ||
    String(value).trim() === ''
  ) {
    fail(`Invalid ${label}.`);
  }

  const n = Number(value);

  if (!Number.isInteger(n) || n < 1 || n > max) {
    fail(
      `${label} must be a whole number from 1 to ${max}.`
    );
  }

  return n;
}

function checkbox(value) {
  if ([true, 'true', 'on', '1', 1].includes(value)) {
    return true;
  }

  if (
    [false, 'false', '0', 0, '', null, undefined].includes(value)
  ) {
    return false;
  }

  fail('Invalid late-submission setting.');
}

async function existing(client, id) {
  const result = await client.query(
    `
      SELECT *
      FROM elms.class_releases
      WHERE id = $1
      FOR UPDATE
    `,
    [required(id, 'Release ID')]
  );

  if (!result.rows[0]) {
    fail('Release not found. Refresh and try again.', 404);
  }

  return result.rows[0];
}

async function assigned(
  client,
  actor,
  sectionId,
  subjectId
) {
  const result = await client.query(
    `
      SELECT t.id
      FROM elms.teaching_assignments t
      JOIN elms.school_years y ON y.id = t.year_id
      WHERE t.section_id = $1
        AND t.subject_id = $2
        AND t.teacher_id = $3
        AND y.active = TRUE
      FOR SHARE OF t, y
    `,
    [sectionId, subjectId, actor.id]
  );

  if (!result.rowCount) {
    fail(
      'You must be the assigned subject teacher for this section in the active school year.',
      403
    );
  }
}

async function requireUnstarted(client, id) {
  const result = await client.query(
    `
      SELECT
        EXISTS (
          SELECT 1
          FROM elms.submissions
          WHERE release_id = $1
        )
        OR EXISTS (
          SELECT 1
          FROM elms.quiz_attempts
          WHERE release_id = $1
        )
        OR EXISTS (
          SELECT 1
          FROM elms.assignment_drafts
          WHERE release_id = $1
        )
        AS started
    `,
    [id]
  );

  if (result.rows[0].started) {
    fail(
      'A student has started or submitted this activity. Its release cannot be changed or withdrawn.',
      409
    );
  }
}

function snapshot(material) {
  return {
    id: material.id,
    subjectId: material.subject_id,
    subject: material.subject_name,
    yearId: material.year_id,
    gradeId: material.grade_id,
    quarter: material.quarter_number,
    kind: material.kind,
    category: material.category,
    title: material.title,
    body: material.body,
    instructions: material.instructions,
    rubric: material.rubric,
    rubricPrivate: material.rubric_private,
    url: material.resource_url,
    maxScore: Number(material.max_score),
    file: material.attachment,
    questions: material.questions,
    status: material.status,
    version: material.version,
    revisionOf: material.revision_of || '',
    createdAt: material.created_at,
    publishedAt: material.published_at
  };
}

// Uses runAction's transaction, advisory lock, and audit logging.
export async function runReleaseAction(
  client,
  actor,
  action,
  payload
) {
  if (!actor?.active || actor.role !== 'teacher') {
    fail(
      'Only assigned teachers can manage class releases.',
      403
    );
  }

  if (action === 'school.release.withdraw') {
    const old = await existing(client, payload.id);

    await assigned(
      client,
      actor,
      old.section_id,
      old.subject_id
    );

    await requireUnstarted(client, old.id);

    await client.query(
      `
        UPDATE elms.class_releases
        SET status = 'withdrawn'
        WHERE id = $1
      `,
      [old.id]
    );

    return {
      id: old.id,
      details: {
        operation: 'withdrawn',
        sectionId: old.section_id,
        materialId: old.material_id
      }
    };
  }

  if (action !== 'school.release.save') {
    fail('Unsupported release action.', 501);
  }

  const old = payload.id
    ? await existing(client, payload.id)
    : null;

  const materialId = required(
    payload.materialId,
    'Material'
  );

  const sectionId = required(
    payload.sectionId,
    'Section'
  );

  if (
    old &&
    (
      old.material_id !== materialId ||
      old.section_id !== sectionId
    )
  ) {
    fail(
      'A release cannot move to another material or section.',
      409
    );
  }

  let material;

  if (!old) {
    const result = await client.query(
      `
        SELECT m.*, s.name AS subject_name
        FROM elms.curriculum_materials m
        JOIN elms.grade_subjects s ON s.id = m.subject_id
        WHERE m.id = $1
        FOR SHARE OF m, s
      `,
      [materialId]
    );

    material = result.rows[0];

    if (
      !material ||
      material.status !== 'published' ||
      !['activity', 'quiz'].includes(material.kind)
    ) {
      fail(
        'Select a published activity or quiz. Lessons do not need a class release.'
      );
    }
  }

  const subjectId = old?.subject_id || material.subject_id;
  const yearId = old?.year_id || material.year_id;
  const gradeId = old?.grade_id || material.grade_id;

  await assigned(
    client,
    actor,
    sectionId,
    subjectId
  );

  const section = await client.query(
    `
      SELECT id
      FROM elms.sections
      WHERE id = $1
        AND year_id = $2
        AND grade_id = $3
      FOR SHARE
    `,
    [sectionId, yearId, gradeId]
  );

  if (!section.rowCount) {
    fail(
      'Material and section must belong to the same school year and grade.'
    );
  }

  if (old) {
    await requireUnstarted(client, old.id);
  } else {
    const duplicate = await client.query(
      `
        SELECT id
        FROM elms.class_releases
        WHERE material_id = $1
          AND section_id = $2
      `,
      [materialId, sectionId]
    );

    if (duplicate.rowCount) {
      fail(
        'This material already has a release for this section. Edit that release instead.',
        409
      );
    }
  }

  const opensAt = instant(
    payload.opensAt,
    'Opening time'
  );

  const due = instant(
    payload.due,
    'Due time'
  );

  const closesAt = instant(
    payload.closesAt,
    'Closing time',
    true
  );

  if (
    Date.parse(opensAt) > Date.parse(due) ||
    (
      closesAt &&
      Date.parse(due) > Date.parse(closesAt)
    )
  ) {
    fail('Use opening time ≤ due time ≤ closing time.');
  }

  const allowLate = checkbox(payload.allowLate);
  const kind = old ? old.snapshot.kind : material.kind;

  const attemptLimit = kind === 'quiz'
    ? integer(payload.attemptLimit, 'Attempts', 5, 1)
    : 1;

  const timeLimit = kind === 'quiz'
    ? integer(payload.timeLimit, 'Time limit', 180, 30)
    : 30;

  const id = old?.id || randomUUID();

  if (old) {
    // Preserve the original content, attachment, and creator.
    await client.query(
      `
        UPDATE elms.class_releases
        SET
          opens_at = $2,
          due_at = $3,
          closes_at = $4,
          allow_late = $5,
          attempt_limit = $6,
          time_limit_minutes = $7,
          status = 'published'
        WHERE id = $1
      `,
      [
        id,
        opensAt,
        due,
        closesAt,
        allowLate,
        attemptLimit,
        timeLimit
      ]
    );
  } else {
    await client.query(
      `
        INSERT INTO elms.class_releases (
          id,
          material_id,
          subject_id,
          year_id,
          grade_id,
          section_id,
          teacher_id,
          snapshot,
          opens_at,
          due_at,
          closes_at,
          allow_late,
          attempt_limit,
          time_limit_minutes,
          status
        )
        VALUES (
          $1, $2, $3, $4, $5, $6, $7,
          $8::jsonb,
          $9, $10, $11, $12, $13, $14,
          'published'
        )
      `,
      [
        id,
        materialId,
        subjectId,
        yearId,
        gradeId,
        sectionId,
        actor.id,
        JSON.stringify(snapshot(material)),
        opensAt,
        due,
        closesAt,
        allowLate,
        attemptLimit,
        timeLimit
      ]
    );
  }

  return {
    id,
    details: {
      operation: old ? 'updated' : 'created',
      materialId,
      sectionId,
      opensAt,
      due,
      closesAt,
      allowLate,
      attemptLimit,
      timeLimit
    }
  };
}