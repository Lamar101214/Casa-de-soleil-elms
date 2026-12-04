import { randomUUID } from 'node:crypto';

function fail(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  throw error;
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

// Uses the existing transaction and lock in runAction().
export async function saveEnrollment(client, actor, payload) {
  if (!actor.active || actor.role !== 'admin') {
    fail('Administrator access required.', 403);
  }

  const existingId = payload.id
    ? required(payload.id, 'Enrollment ID')
    : null;

  const studentId = required(payload.studentId, 'Student');
  const sectionId = required(payload.sectionId, 'Section');
  const status = payload.status;

  if (!['draft', 'confirmed', 'withdrawn'].includes(status)) {
    fail('Select a valid enrollment status.');
  }

  if (!Array.isArray(payload.subjectIds)) {
    fail('Select the enrolled subjects.');
  }

  const subjectIds = [
    ...new Set(
      payload.subjectIds.map(value =>
        required(value, 'Subject')
      )
    )
  ];

  if (status === 'confirmed' && !subjectIds.length) {
    fail('Select at least one subject before confirming enrollment.');
  }

  const studentResult = await client.query(
    `
      SELECT id, active
      FROM elms.users
      WHERE id = $1 AND role = 'student'
      FOR SHARE
    `,
    [studentId]
  );

  const student = studentResult.rows[0];

  if (!student) {
    fail('Select an existing student account.');
  }

  if (status !== 'withdrawn' && !student.active) {
    fail('Activate the student account before enrolling it.');
  }

  const sectionResult = await client.query(
    `
      SELECT
        s.id,
        s.year_id,
        s.grade_id,
        y.active AS year_active
      FROM elms.sections s
      JOIN elms.school_years y ON y.id = s.year_id
      WHERE s.id = $1
      FOR SHARE OF s, y
    `,
    [sectionId]
  );

  const section = sectionResult.rows[0];

  if (!section) {
    fail('Section not found.', 404);
  }

  let existing = null;

  if (existingId) {
    const result = await client.query(
      `
        SELECT *
        FROM elms.enrollments
        WHERE id = $1
        FOR UPDATE
      `,
      [existingId]
    );

    existing = result.rows[0];

    if (!existing) {
      fail('Enrollment not found. Refresh and try again.', 404);
    }

    if (
      existing.student_id !== studentId ||
      existing.section_id !== sectionId
    ) {
      fail(
        'An existing enrollment cannot be reassigned to another student or section. Withdraw it and create a new enrollment.',
        409
      );
    }

    if (existing.status === 'withdrawn' && status !== 'withdrawn') {
      fail(
        'Create a new enrollment instead of reopening a withdrawn record.',
        409
      );
    }
  }

  if (
    status === 'confirmed' &&
    !section.year_active &&
    existing?.status !== 'confirmed'
  ) {
    fail('Confirm enrollment in the active school year.');
  }

  if (subjectIds.length) {
    const validSubjects = await client.query(
      `
        SELECT id
        FROM elms.grade_subjects
        WHERE id = ANY($1::text[])
          AND year_id = $2
          AND grade_id = $3
        FOR SHARE
      `,
      [subjectIds, section.year_id, section.grade_id]
    );

    if (validSubjects.rowCount !== subjectIds.length) {
      fail(
        'All selected subjects must match the section’s school year and grade.'
      );
    }
  }

  if (status === 'confirmed') {
    const conflict = await client.query(
      `
        SELECT id
        FROM elms.enrollments
        WHERE student_id = $1
          AND year_id = $2
          AND status = 'confirmed'
          AND ($3::text IS NULL OR id <> $3)
      `,
      [studentId, section.year_id, existingId]
    );

    if (conflict.rowCount) {
      fail(
        'This student already has a confirmed enrollment for this school year.',
        409
      );
    }
  }

  // Avoid duplicate draft/confirmed records for the same section.
  if (!existingId && status !== 'withdrawn') {
    const duplicate = await client.query(
      `
        SELECT id
        FROM elms.enrollments
        WHERE student_id = $1
          AND section_id = $2
          AND status IN ('draft', 'confirmed')
      `,
      [studentId, sectionId]
    );

    if (duplicate.rowCount) {
      fail(
        'This student already has an enrollment for this section. Edit that record.',
        409
      );
    }
  }

  // Keep historical subject membership when withdrawing a record.
  let savedSubjectIds = subjectIds;

  if (existing && status === 'withdrawn') {
    const previousSubjects = await client.query(
      `
        SELECT subject_id
        FROM elms.subject_enrollments
        WHERE enrollment_id = $1
      `,
      [existingId]
    );

    savedSubjectIds = previousSubjects.rows.map(row => row.subject_id);
  }

  const id = existingId || randomUUID();

  if (existing) {
    await client.query(
      `
        UPDATE elms.enrollments
        SET status = $2
        WHERE id = $1
      `,
      [id, status]
    );
  } else {
    await client.query(
      `
        INSERT INTO elms.enrollments (
          id,
          student_id,
          section_id,
          year_id,
          grade_id,
          status
        )
        VALUES ($1, $2, $3, $4, $5, $6)
      `,
      [
        id,
        studentId,
        sectionId,
        section.year_id,
        section.grade_id,
        status
      ]
    );
  }

  await client.query(
    'DELETE FROM elms.subject_enrollments WHERE enrollment_id = $1',
    [id]
  );

  if (savedSubjectIds.length) {
    await client.query(
      `
        INSERT INTO elms.subject_enrollments (
          enrollment_id,
          subject_id,
          year_id,
          grade_id
        )
        SELECT $1, subject_id, $3, $4
        FROM unnest($2::text[]) AS selected(subject_id)
      `,
      [
        id,
        savedSubjectIds,
        section.year_id,
        section.grade_id
      ]
    );
  }

  return {
    id,
    details: {
      operation: existing ? 'updated' : 'created',
      studentId,
      sectionId,
      yearId: section.year_id,
      gradeId: section.grade_id,
      previousStatus: existing?.status || null,
      status,
      subjectIds: savedSubjectIds
    }
  };
}