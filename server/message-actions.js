function fail(message, status = 400) {
  throw Object.assign(new Error(message), { status });
}

function required(value, label, max = 200) {
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    value.length > max
  ) {
    fail(`${label} must contain 1–${max} characters.`);
  }

  return value.trim();
}

async function contact(client, actor, to) {
  const result = await client.query(
    `
      SELECT id, role, active
      FROM elms.users
      WHERE id = $1
      FOR SHARE
    `,
    [to]
  );

  const other = result.rows[0];

  if (!other?.active || other.id === actor.id) {
    fail('Select an active permitted contact.', 403);
  }

  if (actor.role === 'admin' || other.role === 'admin') {
    if (
      (actor.role === 'admin' && other.role === 'teacher') ||
      (actor.role === 'teacher' && other.role === 'admin')
    ) {
      return;
    }

    fail(
      'Administrators can message teachers; family conversations go through assigned teachers.',
      403
    );
  }

  const teacher = actor.role === 'teacher'
    ? actor
    : other.role === 'teacher'
      ? other
      : null;

  const family = teacher?.id === actor.id
    ? other
    : actor;

  if (
    !teacher ||
    !['student', 'parent'].includes(family.role)
  ) {
    fail('This conversation is not permitted.', 403);
  }

  const assigned = await client.query(
    `
      SELECT en.id
      FROM elms.enrollments en
      JOIN elms.school_years y
        ON y.id = en.year_id
        AND y.active = TRUE
      JOIN elms.users student
        ON student.id = en.student_id
        AND student.role = 'student'
        AND student.active = TRUE
      JOIN elms.teaching_assignments t
        ON t.section_id = en.section_id
        AND t.year_id = en.year_id
      WHERE en.status = 'confirmed'
        AND t.teacher_id = $1
        AND (
          ($3 = 'student' AND en.student_id = $2)
          OR (
            $3 = 'parent'
            AND EXISTS (
              SELECT 1
              FROM elms.parent_students ps
              WHERE ps.parent_id = $2
                AND ps.student_id = en.student_id
            )
          )
        )
      LIMIT 1
    `,
    [
      teacher.id,
      family.id,
      family.role
    ]
  );

  if (!assigned.rowCount) {
    fail(
      'You can message only teachers or families connected through an active section assignment.',
      403
    );
  }
}

// Uses runAction's transaction, advisory lock, and audit logging.
export async function runMessageAction(
  client,
  actor,
  action,
  payload
) {
  if (!actor?.active) {
    fail('An active account is required.', 403);
  }

  if (action === 'message.moderate') {
    if (actor.role !== 'admin') {
      fail('Administrator access required.', 403);
    }

    const id = required(payload.id, 'Message ID');

    if (
      typeof payload.hidden !== 'boolean' ||
      !['visible', 'hidden'].includes(payload.expectedStatus)
    ) {
      fail(
        'Invalid moderation request. Refresh and try again.'
      );
    }

    const result = await client.query(
      `
        SELECT id, status
        FROM elms.messages
        WHERE id = $1
        FOR UPDATE
      `,
      [id]
    );

    const message = result.rows[0];

    if (!message) {
      fail('Message not found.', 404);
    }

    const status = payload.hidden
      ? 'hidden'
      : 'visible';

    if (message.status === status) {
      return {
        id,
        details: {
          operation: 'moderation unchanged',
          status
        }
      };
    }

    if (message.status !== payload.expectedStatus) {
      fail(
        'This message’s status changed. Refresh before moderating it.',
        409
      );
    }

    await client.query(
      `
        UPDATE elms.messages
        SET
          status = $2,
          moderated_by = $3,
          moderated_at = clock_timestamp()
        WHERE id = $1
      `,
      [id, status, actor.id]
    );

    return {
      id,
      details: {
        operation: 'message moderated',
        status,
        previousStatus: message.status
      }
    };
  }

  if (
    !['message.send', 'message.read'].includes(action)
  ) {
    fail('Unsupported message action.', 501);
  }

  const to = required(payload.to, 'Contact');

  await contact(client, actor, to);

  if (action === 'message.read') {
    if (
      !Array.isArray(payload.ids) ||
      payload.ids.length < 1 ||
      payload.ids.length > 200
    ) {
      fail('Select 1–200 received messages.');
    }

    const ids = [
      ...new Set(
        payload.ids.map(value =>
          required(value, 'Message ID')
        )
      )
    ];

    // Only the recipient can mark these visible messages read.
    const updated = await client.query(
      `
        UPDATE elms.messages
        SET read_at = clock_timestamp()
        WHERE id = ANY($1::text[])
          AND sender_id = $2
          AND recipient_id = $3
          AND status = 'visible'
          AND read_at IS NULL
        RETURNING id
      `,
      [ids, to, actor.id]
    );

    return {
      id: to,
      details: {
        operation: 'messages read',
        count: updated.rowCount
      }
    };
  }

  const body = required(
    payload.body,
    'Message',
    4000
  );

  const id = required(
    payload.requestId,
    'Send request ID'
  );

  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)
  ) {
    fail(
      'Refresh and reopen the conversation before sending.'
    );
  }

  // The same form request can be retried without sending twice.
  const prior = await client.query(
    `
      SELECT sender_id, recipient_id, body
      FROM elms.messages
      WHERE id = $1
      FOR UPDATE
    `,
    [id]
  );

  if (prior.rows[0]) {
    const old = prior.rows[0];

    if (
      old.sender_id !== actor.id ||
      old.recipient_id !== to ||
      old.body !== body
    ) {
      fail(
        'This send request was already used. Refresh and check the conversation.',
        409
      );
    }

    return {
      id,
      details: {
        operation: 'message already saved',
        recipientId: to
      }
    };
  }

  await client.query(
    `
      INSERT INTO elms.messages (
        id,
        sender_id,
        recipient_id,
        body,
        status,
        created_at
      )
      VALUES (
        $1,
        $2,
        $3,
        $4,
        'visible',
        clock_timestamp()
      )
    `,
    [id, actor.id, to, body]
  );

  return {
    id,
    details: {
      operation: 'message sent',
      recipientId: to
    }
  };
}