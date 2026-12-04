import { randomUUID } from 'node:crypto';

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

// Uses runAction's existing transaction and audit logging.
export async function runPersonalAction(
  client,
  actor,
  action,
  payload
) {
  if (!actor?.active) {
    fail('An active account is required.', 403);
  }

  if (action === 'module.complete') {
    if (actor.role !== 'student') {
      fail(
        'Only students can update their lesson progress.',
        403
      );
    }

    const materialId = required(
      payload.id,
      'Lesson ID'
    );

    if (typeof payload.complete !== 'boolean') {
      fail('Invalid completion value.');
    }

    const materialResult = await client.query(
      `
        SELECT
          m.id,
          m.subject_id,
          m.year_id,
          m.grade_id
        FROM elms.curriculum_materials m
        JOIN elms.school_years y ON y.id = m.year_id
        WHERE m.id = $1
          AND m.kind = 'lesson'
          AND m.status = 'published'
          AND y.active = TRUE
        FOR SHARE OF m, y
      `,
      [materialId]
    );

    const material = materialResult.rows[0];

    if (!material) {
      fail('This lesson is unavailable.', 404);
    }

    const enrolled = await client.query(
      `
        SELECT en.id
        FROM elms.enrollments en
        JOIN elms.subject_enrollments se
          ON se.enrollment_id = en.id
        WHERE en.student_id = $1
          AND se.subject_id = $2
          AND en.year_id = $3
          AND en.grade_id = $4
          AND en.status = 'confirmed'
        FOR SHARE OF en, se
      `,
      [
        actor.id,
        material.subject_id,
        material.year_id,
        material.grade_id
      ]
    );

    if (!enrolled.rowCount) {
      fail(
        'This lesson is not available to your enrollment.',
        403
      );
    }

    if (payload.complete) {
      await client.query(
        `
          INSERT INTO elms.lesson_progress (
            student_id,
            material_id,
            completed_at
          )
          VALUES ($1, $2, clock_timestamp())
          ON CONFLICT (student_id, material_id)
          DO NOTHING
        `,
        [actor.id, materialId]
      );
    } else {
      await client.query(
        `
          DELETE FROM elms.lesson_progress
          WHERE student_id = $1
            AND material_id = $2
        `,
        [actor.id, materialId]
      );
    }

    return {
      id: materialId,
      details: {
        operation: 'lesson progress updated',
        complete: payload.complete
      }
    };
  }

  if (!['task.save', 'task.delete'].includes(action)) {
    fail('Unsupported personal action.', 501);
  }

  if (!['teacher', 'admin'].includes(actor.role)) {
    fail(
      'Personal tasks are available to teachers and administrators.',
      403
    );
  }

  if (action === 'task.delete') {
    const id = required(payload.id, 'Task ID');

    const result = await client.query(
      `
        DELETE FROM elms.tasks
        WHERE id = $1
          AND owner_id = $2
        RETURNING id
      `,
      [id, actor.id]
    );

    if (!result.rowCount) {
      fail(
        'Task not found in your account. Refresh the page.',
        404
      );
    }

    return {
      id,
      details: {
        operation: 'task removed'
      }
    };
  }

  if (
    payload.id !== undefined &&
    payload.id !== ''
  ) {
    const id = required(payload.id, 'Task ID');

    if (typeof payload.done !== 'boolean') {
      fail('Invalid task completion value.');
    }

    const result = await client.query(
      `
        UPDATE elms.tasks
        SET done = $3
        WHERE id = $1
          AND owner_id = $2
        RETURNING id
      `,
      [id, actor.id, payload.done]
    );

    if (!result.rowCount) {
      fail(
        'Task not found in your account. Refresh the page.',
        404
      );
    }

    return {
      id,
      details: {
        operation: 'task updated',
        done: payload.done
      }
    };
  }

  const title = required(payload.title, 'Task');
  const id = randomUUID();

  await client.query(
    `
      INSERT INTO elms.tasks (
        id,
        owner_id,
        title,
        done
      )
      VALUES ($1, $2, $3, FALSE)
    `,
    [id, actor.id, title]
  );

  return {
    id,
    details: {
      operation: 'task created'
    }
  };
}
