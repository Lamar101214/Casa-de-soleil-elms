import { scheduleError } from '../dist/js/shared/timetable.js';
import { randomUUID } from 'node:crypto';

function fail(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  throw error;
}

function required(value, label, max = 200) {
  if (typeof value !== 'string') {
    fail(`${label} is required.`);
  }

  const result = value.trim();

  if (!result || result.length > max) {
    fail(`${label} must contain 1–${max} characters.`);
  }

  return result;
}

async function registeredRoom(client, value) {
  const requested = required(value, 'Room');
  const result = await client.query('SELECT name FROM elms.rooms WHERE lower(name)=lower($1)', [requested]);
  if (!result.rowCount) fail('Choose an existing room or add it in Academic Setup first.');
  return result.rows[0].name;
}

async function requireTeacher(client, id) {
  const result = await client.query(
    `
      SELECT id
      FROM elms.users
      WHERE id = $1
        AND role = 'teacher'
        AND active = TRUE
      FOR SHARE
    `,
    [id]
  );

  if (!result.rowCount) {
    fail('Select an active teacher.');
  }
}

// Both handlers run inside runAction's existing transaction.
// Neither commits independently.
export async function saveSection(client, actor, payload) {
  if (!actor.active || actor.role !== 'admin') {
    fail('Administrator access required.', 403);
  }

  const existingId = payload.id
    ? required(payload.id, 'Section ID')
    : null;

  const yearId = required(payload.yearId, 'School year');
  const gradeId = required(payload.gradeId, 'Grade level');
  const name = required(payload.name, 'Section name');
  const adviserId = required(payload.adviserId, 'Adviser');
  const room = await registeredRoom(client, payload.room);

  const references = await client.query(
    `
      SELECT
        EXISTS (
          SELECT 1 FROM elms.school_years WHERE id = $1
        ) AS year_exists,
        EXISTS (
          SELECT 1 FROM elms.grade_levels WHERE id = $2
        ) AS grade_exists
    `,
    [yearId, gradeId]
  );

  if (
    !references.rows[0].year_exists ||
    !references.rows[0].grade_exists
  ) {
    fail('Select an existing school year and grade.');
  }

  await requireTeacher(client, adviserId);

  if (existingId) {
    const result = await client.query(
      `
        SELECT id, year_id, grade_id
        FROM elms.sections
        WHERE id = $1
        FOR UPDATE
      `,
      [existingId]
    );

    const existing = result.rows[0];

    if (!existing) {
      fail('Section not found. Refresh and try again.', 404);
    }

    // Preserve relationships with enrollments, subjects and releases.
    if (
      existing.year_id !== yearId ||
      existing.grade_id !== gradeId
    ) {
      fail(
        'An existing section cannot move to another school year or grade. Create a new section instead.',
        409
      );
    }
  }

  const duplicate = await client.query(
    `
      SELECT id
      FROM elms.sections
      WHERE year_id = $1
        AND grade_id = $2
        AND LOWER(BTRIM(name)) = LOWER($3)
        AND ($4::text IS NULL OR id <> $4)
    `,
    [yearId, gradeId, name, existingId]
  );

  if (duplicate.rowCount) {
    fail('This section already exists for that year and grade.', 409);
  }

  const id = existingId || randomUUID();

  if (existingId) {
    await client.query(
      `
        UPDATE elms.sections
        SET name = $2,
            adviser_id = $3,
            room = $4
        WHERE id = $1
      `,
      [id, name, adviserId, room]
    );
  } else {
    await client.query(
      `
        INSERT INTO elms.sections (
          id, year_id, grade_id, name, adviser_id, room
        )
        VALUES ($1, $2, $3, $4, $5, $6)
      `,
      [id, yearId, gradeId, name, adviserId, room]
    );
  }

  return {
    id,
    details: {
      operation: existingId ? 'updated' : 'created',
      yearId,
      gradeId,
      name,
      adviserId,
      room
    }
  };
}


export async function saveTeachingAssignment(client, actor, payload) {
  if (!actor.active || actor.role !== 'admin') {
    fail('Administrator access required.', 403);
  }

  const sectionId = required(payload.sectionId, 'Section');
  const subjectId = required(payload.subjectId, 'Subject');
  const teacherId = required(payload.teacherId, 'Teacher');
  const time = required(payload.time, 'Class time');
  const room = await registeredRoom(client, payload.room);

  if (!Array.isArray(payload.days) || !payload.days.length) {
    fail('Select at least one teaching day.');
  }

  const dayValues = payload.days.map(value => {
    if (
      !['string', 'number'].includes(typeof value) ||
      String(value).trim() === ''
    ) {
      fail('Invalid teaching day.');
    }

    const day = Number(value);

    if (!Number.isInteger(day) || day < 0 || day > 6) {
      fail('Teaching days must be between Sunday and Saturday.');
    }

    return day;
  });

  const days = [...new Set(dayValues)].sort((a, b) => a - b);

  const sectionResult = await client.query(
    `
      SELECT id, year_id, grade_id
      FROM elms.sections
      WHERE id = $1
      FOR SHARE
    `,
    [sectionId]
  );

  const section = sectionResult.rows[0];

  if (!section) {
    fail('Section not found.', 404);
  }

  const subjectResult = await client.query(
    `
      SELECT id
      FROM elms.grade_subjects
      WHERE id = $1
        AND year_id = $2
        AND grade_id = $3
      FOR SHARE
    `,
    [subjectId, section.year_id, section.grade_id]
  );

  if (!subjectResult.rowCount) {
    fail('The subject must belong to the section’s school year and grade.');
  }

  await requireTeacher(client, teacherId);

  // Existing UI identifies an assignment by its section and subject.
  const existingResult = await client.query(
    `
      SELECT id, teacher_id
      FROM elms.teaching_assignments
      WHERE section_id = $1 AND subject_id = $2
      FOR UPDATE
    `,
    [sectionId, subjectId]
  );

  const existing = existingResult.rows[0];

  if (
    payload.id &&
    (!existing || existing.id !== payload.id)
  ) {
    fail(
      'Teaching assignment changed. Refresh and reopen it.',
      409
    );
  }

  if (existing && !payload.id) fail('This subject already has a teacher. Edit the existing assignment to change it.', 409);
  if (existing && existing.teacher_id !== teacherId && payload.replaceTeacherId !== existing.teacher_id) {
    fail('Confirm the current teacher before replacing this assignment.', 409);
  }
  const id = existing?.id || randomUUID();
  const schedules = await client.query(
    'SELECT id, section_id AS "sectionId", teacher_id AS "teacherId", days, time_label AS time, room FROM elms.teaching_assignments WHERE year_id = $1 AND id <> $2',
    [section.year_id, id]
  );
  const conflict = scheduleError({ id, sectionId, teacherId, time, room, days }, schedules.rows);
  if (conflict) fail(conflict, 409);

  if (existing) {
    await client.query(
      `
        UPDATE elms.teaching_assignments
        SET teacher_id = $2,
            days = $3::smallint[],
            time_label = $4,
            room = $5
        WHERE id = $1
      `,
      [id, teacherId, days, time, room]
    );
  } else {
    await client.query(
      `
        INSERT INTO elms.teaching_assignments (
          id,
          section_id,
          subject_id,
          year_id,
          grade_id,
          teacher_id,
          days,
          time_label,
          room
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7::smallint[], $8, $9)
      `,
      [
        id,
        sectionId,
        subjectId,
        section.year_id,
        section.grade_id,
        teacherId,
        days,
        time,
        room
      ]
    );
  }

  return {
    id,
    details: {
      operation: existing ? 'updated' : 'created',
      sectionId,
      subjectId,
      teacherId,
      previousTeacherId: existing?.teacher_id || null,
      days,
      time,
      room
    }
  };
}