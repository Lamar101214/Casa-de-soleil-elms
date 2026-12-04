import { randomUUID } from 'node:crypto';

function fail(message, status = 400) {
  throw Object.assign(new Error(message), { status });
}

function required(value, label) {
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    value.length > 200
  ) {
    fail(`${label} is required.`);
  }

  return value.trim();
}

// Uses runAction's existing transaction and advisory lock.
export async function saveAttendance(
  client,
  actor,
  payload
) {
  if (
    !actor?.active ||
    !['teacher', 'admin'].includes(actor.role)
  ) {
    fail(
      'Only the section adviser or an administrator can edit attendance.',
      403
    );
  }

  const sectionId = required(
    payload.sectionId,
    'Section'
  );

  const yearId = required(
    payload.yearId,
    'School year'
  );

  if (
    typeof payload.date !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(payload.date)
  ) {
    fail('Choose a valid attendance date.');
  }

  const parsed = new Date(
    payload.date + 'T00:00:00Z'
  );

  if (
    !Number.isFinite(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== payload.date
  ) {
    fail('Choose a valid attendance date.');
  }

  if (
    !Array.isArray(payload.records) ||
    payload.records.length < 1 ||
    payload.records.length > 1000
  ) {
    fail('Select attendance for 1–1000 students.');
  }

  const sections = await client.query(
    `
      SELECT
        s.id,
        s.year_id,
        s.grade_id,
        s.adviser_id,
        y.active
      FROM elms.sections s
      JOIN elms.school_years y ON y.id = s.year_id
      WHERE s.id = $1
      FOR SHARE OF s, y
    `,
    [sectionId]
  );

  const section = sections.rows[0];

  if (!section) {
    fail('Section not found.', 404);
  }

  if (
    section.year_id !== yearId ||
    !section.active
  ) {
    fail(
      'Select a section in the active school year. Refresh the roster.',
      409
    );
  }

  if (
    actor.role === 'teacher' &&
    section.adviser_id !== actor.id
  ) {
    fail(
      'Only this section’s adviser or an administrator can edit its daily attendance.',
      403
    );
  }

  const clock = await client.query(
    `
      SELECT to_char(
        clock_timestamp() AT TIME ZONE 'Asia/Manila',
        'YYYY-MM-DD'
      ) AS today
    `
  );

  if (payload.date > clock.rows[0].today) {
    fail('You cannot record attendance for a future date.');
  }

  const roster = await client.query(
    `
      SELECT u.id, u.name
      FROM elms.enrollments en
      JOIN elms.users u ON u.id = en.student_id
      WHERE en.section_id = $1
        AND en.year_id = $2
        AND en.grade_id = $3
        AND en.status = 'confirmed'
        AND u.role = 'student'
        AND u.active = TRUE
      FOR SHARE OF en, u
    `,
    [
      sectionId,
      yearId,
      section.grade_id
    ]
  );

  const students = new Map(
    roster.rows.map(row => [row.id, row])
  );

  const saved = await client.query(
    `
      SELECT
        id,
        student_id,
        status,
        remarks,
        revision
      FROM elms.attendance
      WHERE section_id = $1
        AND attendance_date = $2::date
      ORDER BY student_id
      FOR UPDATE
    `,
    [sectionId, payload.date]
  );

  const existing = new Map(
    saved.rows.map(row => [row.student_id, row])
  );

  const statuses = new Set([
    'present',
    'late',
    'absent',
    'excused',
    'offline'
  ]);

  const seen = new Set();
  const changes = [];

  let unchanged = 0;

  // Validate the complete batch before writing any records.
  for (const row of payload.records) {
    if (
      !row ||
      typeof row !== 'object' ||
      Array.isArray(row)
    ) {
      fail('Invalid attendance row.');
    }

    const studentId = required(
      row.studentId,
      'Student'
    );

    if (seen.has(studentId)) {
      fail('The request contains a duplicate student.');
    }

    seen.add(studentId);

    const student = students.get(studentId);

    if (!student) {
      fail(
        'A student is no longer actively enrolled in this section. Refresh the roster.',
        409
      );
    }

    if (!statuses.has(row.status)) {
      fail(
        `Choose a valid attendance status for ${student.name}.`
      );
    }

    if (
      typeof row.remarks !== 'string' ||
      row.remarks.length > 500
    ) {
      fail(
        'Remarks must be text of no more than 500 characters.'
      );
    }

    if (
      !Number.isSafeInteger(row.revision) ||
      row.revision < 0
    ) {
      fail('Invalid attendance revision. Refresh the roster.');
    }

    const old = existing.get(studentId);

    if (row.revision !== (old?.revision || 0)) {
      fail(
        `Attendance for ${student.name} changed in another tab or session. Refresh the roster and apply your changes again.`,
        409
      );
    }

    const remarks = row.remarks.trim();

    if (
      old &&
      old.status === row.status &&
      (old.remarks || '') === remarks
    ) {
      unchanged++;
      continue;
    }

    changes.push({
      studentId,
      status: row.status,
      remarks,
      old
    });
  }

  let created = 0;
  let updated = 0;

  for (const change of changes) {
    if (change.old) {
      const result = await client.query(
        `
          UPDATE elms.attendance
          SET
            status = $2,
            remarks = $3,
            revision = revision + 1,
            updated_by = $4,
            updated_at = clock_timestamp()
          WHERE id = $1
            AND revision = $5
          RETURNING id
        `,
        [
          change.old.id,
          change.status,
          change.remarks,
          actor.id,
          change.old.revision
        ]
      );

      if (!result.rowCount) {
        fail(
          'Attendance changed while saving. Refresh the roster.',
          409
        );
      }

      updated++;
    } else {
      await client.query(
        `
          INSERT INTO elms.attendance (
            id,
            student_id,
            section_id,
            year_id,
            grade_id,
            attendance_date,
            status,
            remarks,
            revision,
            created_by,
            updated_by
          )
          VALUES (
            $1,
            $2,
            $3,
            $4,
            $5,
            $6::date,
            $7,
            $8,
            1,
            $9,
            $9
          )
        `,
        [
          randomUUID(),
          change.studentId,
          sectionId,
          yearId,
          section.grade_id,
          payload.date,
          change.status,
          change.remarks,
          actor.id
        ]
      );

      created++;
    }
  }

  return {
    id: sectionId,
    details: {
      operation: 'attendance saved',
      sectionId,
      yearId,
      date: payload.date,
      created,
      updated,
      unchanged
    }
  };
}