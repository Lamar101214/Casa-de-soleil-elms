import { randomUUID } from 'node:crypto';

function fail(message, status = 400) {
  throw Object.assign(new Error(message), { status });
}

function text(value, label, max, required = false) {
  if (value == null && !required) {
    return '';
  }

  if (
    typeof value !== 'string' ||
    value.length > max ||
    (required && !value.trim())
  ) {
    fail(
      `${label} must contain ${required ? 1 : 0}–${max} characters.`
    );
  }

  return value.trim();
}

function eventTime(date, time) {
  if (
    typeof date !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(date)
  ) {
    fail('Choose a valid event date.');
  }

  const day = new Date(date + 'T00:00:00Z');

  if (
    !Number.isFinite(day.getTime()) ||
    day.toISOString().slice(0, 10) !== date
  ) {
    fail('Choose a valid event date.');
  }

  if (
    typeof time !== 'string' ||
    !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)
  ) {
    fail('Choose a valid event time.');
  }

  // The school calendar uses Philippine time.
  return new Date(
    `${date}T${time}:00+08:00`
  ).toISOString();
}

async function audience(client, actor, sectionId) {
  if (!sectionId) {
    if (actor.role !== 'admin') {
      fail(
        'Only administrators can publish school-wide items.',
        403
      );
    }

    return;
  }

  const result = await client.query(
    `
      SELECT
        s.id,
        s.adviser_id,
        y.active
      FROM elms.sections s
      JOIN elms.school_years y ON y.id = s.year_id
      WHERE s.id = $1
      FOR SHARE OF s, y
    `,
    [sectionId]
  );

  const section = result.rows[0];

  if (!section) {
    fail('Section not found.', 404);
  }

  if (!section.active) {
    fail(
      'Choose a section in the active school year.',
      409
    );
  }

  if (
    actor.role === 'admin' ||
    section.adviser_id === actor.id
  ) {
    return;
  }

  const assigned = await client.query(
    `
      SELECT id
      FROM elms.teaching_assignments
      WHERE section_id = $1
        AND teacher_id = $2
      FOR SHARE
    `,
    [sectionId, actor.id]
  );

  if (!assigned.rowCount) {
    fail(
      'You can publish only to sections you teach or advise.',
      403
    );
  }
}

// Uses runAction's transaction and audit logging.
export async function runCommunityAction(
  client,
  actor,
  action,
  payload
) {
  if (
    !actor?.active ||
    !['teacher', 'admin'].includes(actor.role)
  ) {
    fail(
      'Teacher or administrator access required.',
      403
    );
  }

  if (
    action === 'announcement.save' ||
    action === 'event.save'
  ) {
    if (payload.id) {
      fail(
        'This form creates new records. Editing is not connected yet.'
      );
    }

    const title = text(
      payload.title,
      'Title',
      200,
      true
    );

    const sectionId = text(
      payload.classId,
      'Audience',
      200
    ) || null;

    await audience(client, actor, sectionId);

    const id = randomUUID();

    if (action === 'announcement.save') {
      const body = text(
        payload.body,
        'Announcement',
        4000,
        true
      );

      await client.query(
        `
          INSERT INTO elms.announcements (
            id,
            section_id,
            author_id,
            title,
            body
          )
          VALUES ($1, $2, $3, $4, $5)
        `,
        [
          id,
          sectionId,
          actor.id,
          title,
          body
        ]
      );

      return {
        id,
        details: {
          operation: 'announcement created',
          sectionId,
          title
        }
      };
    }

    const startsAt = eventTime(
      payload.date,
      payload.time
    );

    const description = text(
      payload.description,
      'Details',
      4000
    );

    await client.query(
      `
        INSERT INTO elms.calendar_events (
          id,
          section_id,
          created_by,
          title,
          description,
          starts_at,
          ends_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, NULL)
      `,
      [
        id,
        sectionId,
        actor.id,
        title,
        description,
        startsAt
      ]
    );

    return {
      id,
      details: {
        operation: 'event created',
        sectionId,
        title,
        startsAt,
        timeZone: 'Asia/Manila'
      }
    };
  }

  if (
    action === 'announcement.delete' ||
    action === 'event.delete'
  ) {
    const id = text(
      payload.id,
      'Record ID',
      200,
      true
    );

    const isEvent = action === 'event.delete';

    // Fixed statements: the browser cannot select a table.
    const result = await client.query(
      isEvent
        ? `
            SELECT
              id,
              section_id,
              created_by AS owner_id,
              title
            FROM elms.calendar_events
            WHERE id = $1
            FOR UPDATE
          `
        : `
            SELECT
              id,
              section_id,
              author_id AS owner_id,
              title
            FROM elms.announcements
            WHERE id = $1
            FOR UPDATE
          `,
      [id]
    );

    const record = result.rows[0];

    if (!record) {
      fail(
        'This record no longer exists. Refresh the page.',
        404
      );
    }

    if (actor.role !== 'admin') {
      if (record.owner_id !== actor.id) {
        fail(
          'You can remove only your own announcements and events.',
          403
        );
      }

      await audience(
        client,
        actor,
        record.section_id
      );
    }

    await client.query(
      isEvent
        ? 'DELETE FROM elms.calendar_events WHERE id = $1'
        : 'DELETE FROM elms.announcements WHERE id = $1',
      [id]
    );

    return {
      id,
      details: {
        operation: isEvent
          ? 'event removed'
          : 'announcement removed',
        sectionId: record.section_id,
        title: record.title
      }
    };
  }

  fail('Unsupported community action.', 501);
}