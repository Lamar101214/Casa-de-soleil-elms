import { randomUUID } from 'node:crypto';
import { pool } from './database.js';
import { saveAccount, deleteAccount } from './account-actions.js';
import { saveSection, saveTeachingAssignment} from './class-actions.js';
import { saveEnrollment } from './enrollment-actions.js';
import { runMaterialAction } from './material-actions.js';
import { runReleaseAction } from './release-actions.js';
import { runSubmissionAction } from './submission-actions.js';
import { runGradingAction} from './grading-actions.js';
import { runQuizAction } from './quiz-actions.js';
import {saveAttendance} from './attendance-actions.js';
import {runCommunityAction} from './community-actions.js';
import {runMessageAction} from './message-actions.js';
import {runPersonalAction} from './personal-actions.js';

export const supportedActions = [
  'school.room.save',
  'school.year.save',
  'school.grade.save',
  'school.subject.save',
  'school.weights.save',
  'user.save',
  'user.delete',
  'school.section.save',
  'school.teaching.save',
  'school.enrollment.save',
  'school.material.save',
  'school.material.publish',
  'school.material.reuse',
  'school.material.revise',
  'school.material.archive',
  'school.release.save',
  'school.release.withdraw',
  'student.draft.save',
  'student.draft.delete',
  'submission.save',
  'submission.grade.draft',
  'submission.grade',
  'submission.return',
  'school.quiz.start',
  'school.quiz.submit',
  'attendance.batch.save',
  'announcement.save',
  'announcement.delete',
  'event.save',
  'event.delete',
  'message.send',
  'message.read',
  'message.moderate',
  'task.save',
  'task.delete',
  'module.complete'
];

function fail(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  throw error;
}

function requiredText(value, label, max = 200) {
  if (typeof value !== 'string') {
    fail(`${label} is required.`);
  }

  const result = value.trim();

  if (!result || result.length > max) {
    fail(`${label} must contain 1–${max} characters.`);
  }

  return result;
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

  fail('Invalid checkbox value.');
}

function percentage(value, label) {
  if (
    !['string', 'number'].includes(typeof value) ||
    String(value).trim() === ''
  ) {
    fail(`${label} is required.`);
  }

  const number = Number(value);
  const hundredths = Math.round(number * 100);

  if (
    !Number.isFinite(number) ||
    number < 0 ||
    number > 100 ||
    Math.abs(number * 100 - hundredths) > 0.000001
  ) {
    fail(
      `${label} must be 0–100 with at most two decimal places.`
    );
  }

  return hundredths;
}

export async function runAction(userId, action, payload = {}) {
  if (
    !payload ||
    typeof payload !== 'object' ||
    Array.isArray(payload)
  ) {
    fail('Invalid action payload.');
  }

  if (!supportedActions.includes(action)) {
    fail(
      'This feature is not connected to database saving yet. Nothing was saved.',
      501
    );
  }

  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // Serialize account and academic setup changes.
    await client.query(
      'SELECT pg_advisory_xact_lock($1, $2)',
      [20261203, 2]
    );

      const account = await client.query(
      `
        SELECT id, name, role, active
        FROM elms.users
        WHERE id = $1
        FOR SHARE
      `,
      [userId]
    );

         const user = account.rows[0];

    if (!user?.active) {
      fail('An active account is required.', 403);
    }

    const teacherAction = [
      'school.release.save',
      'school.release.withdraw'
    ].includes(action);

        const studentAction = [
      'student.draft.save',
      'student.draft.delete',
      'submission.save',
      'school.quiz.start',
      'school.quiz.submit',
      'module.complete'
    ].includes(action);

        const staffAction = [
      'submission.grade.draft',
      'submission.grade',
      'submission.return',
      'attendance.batch.save',
      'announcement.save',
      'announcement.delete',
      'event.save',
      'event.delete',
      'task.save',
      'task.delete'
    ].includes(action);

    const messageAction = [
      'message.send',
      'message.read'
    ].includes(action);

    if (messageAction) {
      if (
        !['admin', 'teacher', 'student', 'parent'].includes(
          user.role
        )
      ) {
        fail('Messaging access denied.', 403);
      }

      // The message handler checks the permitted recipient.
    } else if (teacherAction) {
      if (user.role !== 'teacher') {
        fail(
          'Only assigned teachers can manage class releases.',
          403
        );
      }
    } else if (studentAction) {
      if (user.role !== 'student') {
        fail(
          'Only students can save their own work.',
          403
        );
      }
    } else if (staffAction) {
      if (!['teacher', 'admin'].includes(user.role)) {
        fail(
          'Teacher or administrator access required.',
          403
        );
      }
    } else if (user.role !== 'admin') {
      fail('Administrator access required.', 403);
    }

  
    let targetId;
    let details = {};

    switch (action) {
      
      case 'school.room.save': {
        const room = requiredText(payload.name, 'Room name');
        if (payload.originalName) {
          const original = requiredText(payload.originalName, 'Original room name');
          const renamed = await client.query('UPDATE elms.rooms SET name=$1 WHERE name=$2', [room, original]);
          if (!renamed.rowCount) fail('This room has changed. Refresh the room list.', 409);
          await client.query('UPDATE elms.sections SET room=$1 WHERE lower(btrim(room))=lower($2)', [room, original]);
          await client.query('UPDATE elms.teaching_assignments SET room=$1 WHERE lower(btrim(room))=lower($2)', [room, original]);
        } else {
          await client.query('INSERT INTO elms.rooms(name) VALUES ($1)', [room]);
        }
        targetId = room;
        details = {name: room};
        break;
      }
      case 'task.save':
      case 'task.delete':
      case 'module.complete': {
        const result = await runPersonalAction(
          client,
          user,
          action,
          payload
        );

        targetId = result.id;
        details = result.details;
        break;
      }
            case 'message.send':
      case 'message.read':
      case 'message.moderate': {
        const result = await runMessageAction(
          client,
          user,
          action,
          payload
        );

        targetId = result.id;
        details = result.details;
        break;
      }

            case 'announcement.save':
      case 'announcement.delete':
      case 'event.save':
      case 'event.delete': {
        const result = await runCommunityAction(
          client,
          user,
          action,
          payload
        );

        targetId = result.id;
        details = result.details;
        break;
      }

        case 'attendance.batch.save': {
        const result = await saveAttendance(
          client,
          user,
          payload
        );

        targetId = result.id;
        details = result.details;
        break;
      }

      case 'school.quiz.start':
      case 'school.quiz.submit': {
        const result = await runQuizAction(
          client,
          user,
          action,
          payload
        );

        targetId = result.id;
        details = result.details;
        break;
      }

      case 'submission.grade.draft':
      case 'submission.grade':
      case 'submission.return': {
        const result = await runGradingAction(
          client,
          user,
          action,
          payload
        );

        targetId = result.id;
        details = result.details;
        break;
      }

      case 'student.draft.save':
      case 'student.draft.delete':
      case 'submission.save': {
        const result = await runSubmissionAction(
          client,
          user,
          action,
          payload
        );

        targetId = result.id;
        details = result.details;
        break;
      }

      case 'school.release.save':
      case 'school.release.withdraw': {
        const result = await runReleaseAction(
          client,
          user,
          action,
          payload
        );

        targetId = result.id;
        details = result.details;
        break;
      }

      case 'school.material.save':
      case 'school.material.publish':
      case 'school.material.reuse':
      case 'school.material.revise':
      case 'school.material.archive': {
        const result = await runMaterialAction(
          client,
          user,
          action,
          payload
        );

        targetId = result.id;
        details = result.details;
        break;
      }
      
        case 'school.section.save': {
        const result = await saveSection(
          client,
          user,
          payload
        );

        targetId = result.id;
        details = result.details;
        break;
      }
      
            case 'school.enrollment.save': {
        const result = await saveEnrollment(
          client,
          user,
          payload
        );

        targetId = result.id;
        details = result.details;
        break;
      }


      case 'school.teaching.save': {
        const result = await saveTeachingAssignment(
          client,
          user,
          payload
        );

        targetId = result.id; 
        details = result.details;
        break;
      }

      case 'user.delete': {
        const result = await deleteAccount(client, user, payload);
        targetId = result.id;
        details = result.details;
        break;
      }
      case 'user.save': {
        const result = await saveAccount(
          client,
          user,
          payload
        );

        targetId = result.id;
        details = result.details;
        break;
      }

      case 'school.year.save': {
        const name = requiredText(
          payload.name,
          'School year'
        );

        const quarter = Number(payload.currentQuarter);

        if (
          !Number.isInteger(quarter) ||
          quarter < 1 ||
          quarter > 4
        ) {
          fail('Select a quarter from 1 to 4.');
        }

        const active = checkbox(payload.active);

        const existingId = payload.id
          ? requiredText(payload.id, 'School year ID')
          : null;

        if (existingId) {
          const result = await client.query(
            `
              SELECT *
              FROM elms.school_years
              WHERE id = $1
              FOR UPDATE
            `,
            [existingId]
          );

          const existing = result.rows[0];

          if (!existing) {
            fail(
              'School year not found. Refresh and try again.',
              404
            );
          }

          if (existing.active && !active) {
            fail(
              'Activate another school year before deactivating this one.'
            );
          }
        }

        const duplicate = await client.query(
          `
            SELECT id
            FROM elms.school_years
            WHERE LOWER(BTRIM(name)) = LOWER($1)
              AND ($2::text IS NULL OR id <> $2)
          `,
          [name, existingId]
        );

        if (duplicate.rowCount) {
          fail('School year already exists.', 409);
        }

        targetId = existingId || randomUUID();

        if (active) {
          await client.query(`
            UPDATE elms.school_years
            SET active = FALSE
            WHERE active = TRUE
          `);
        }

        if (existingId) {
          await client.query(
            `
              UPDATE elms.school_years
              SET
                name = $2,
                current_quarter = $3,
                active = $4
              WHERE id = $1
            `,
            [targetId, name, quarter, active]
          );
        } else {
          await client.query(
            `
              INSERT INTO elms.school_years (
                id,
                name,
                current_quarter,
                active
              )
              VALUES ($1, $2, $3, $4)
            `,
            [targetId, name, quarter, active]
          );
        }

        details = {
          name,
          currentQuarter: quarter,
          active
        };

        break;
      }

      case 'school.grade.save': {
        if (!payload.id) {
          fail(
            'Grades 1–6 are already configured. Use Rename beside an existing grade.'
          );
        }

        targetId = requiredText(
          payload.id,
          'Grade ID'
        );

        const name = requiredText(
          payload.name,
          'Grade name'
        );

        const duplicate = await client.query(
          `
            SELECT id
            FROM elms.grade_levels
            WHERE LOWER(BTRIM(name)) = LOWER($1)
              AND id <> $2
          `,
          [name, targetId]
        );

        if (duplicate.rowCount) {
          fail('Grade name already exists.', 409);
        }

        const updated = await client.query(
          `
            UPDATE elms.grade_levels
            SET name = $2
            WHERE id = $1
            RETURNING id
          `,
          [targetId, name]
        );

        if (!updated.rowCount) {
          fail('Grade level not found.', 404);
        }

        details = { name };
        break;
      }

      case 'school.subject.save': {
        const yearId = requiredText(
          payload.yearId,
          'School year'
        );

        const gradeId = requiredText(
          payload.gradeId,
          'Grade'
        );

        const name = requiredText(
          payload.name,
          'Subject'
        );

        const references = await client.query(
          `
            SELECT
              EXISTS (
                SELECT 1
                FROM elms.school_years
                WHERE id = $1
              ) AS year_exists,
              EXISTS (
                SELECT 1
                FROM elms.grade_levels
                WHERE id = $2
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

        const existingId = payload.id ? requiredText(payload.id, 'Subject offering') : null;
        const duplicate = await client.query(
          `SELECT id FROM elms.grade_subjects
           WHERE year_id=$1 AND grade_id=$2 AND lower(btrim(name))=lower($3)
             AND id IS DISTINCT FROM $4`,
          [yearId, gradeId, name, existingId]
        );
        if (duplicate.rowCount) fail('Subject already exists for this year and grade.', 409);

        targetId = existingId || randomUUID();
        if (existingId) {
          const updated = await client.query(
            'UPDATE elms.grade_subjects SET name=$1 WHERE id=$2 AND year_id=$3 AND grade_id=$4',
            [name, existingId, yearId, gradeId]
          );
          if (!updated.rowCount) fail('Subject offering has changed. Refresh the list.', 409);
        } else {
          await client.query(
            'INSERT INTO elms.grade_subjects (id, year_id, grade_id, name) VALUES ($1,$2,$3,$4)',
            [targetId, yearId, gradeId, name]
          );
        }

        details = {
          yearId,
          gradeId,
          name
        };

        break;
      }

      case 'school.weights.save': {
        const written = percentage(
          payload.written,
          'Written weight'
        );

        const exam = percentage(
          payload.exam,
          'Exam weight'
        );

        const performance = percentage(
          payload.performance,
          'Performance weight'
        );

        if (written + exam + performance !== 10000) {
          fail('Grading weights must total exactly 100%.');
        }

        await client.query(
          `
            INSERT INTO elms.grading_settings (
              id,
              written,
              exam,
              performance
            )
            VALUES ('school', $1, $2, $3)
            ON CONFLICT (id)
            DO UPDATE SET
              written = EXCLUDED.written,
              exam = EXCLUDED.exam,
              performance = EXCLUDED.performance,
              updated_at = NOW()
          `,
          [
            written / 100,
            exam / 100,
            performance / 100
          ]
        );

        targetId = 'school';

        details = {
          written: written / 100,
          exam: exam / 100,
          performance: performance / 100
        };

        break;
      }

      default:
        fail('Unsupported action.', 501);
    }

    if (!targetId) {
      throw new Error('Action did not return a record ID.');
    }

    await client.query(
      `
        INSERT INTO elms.audit_logs (
          id,
          actor_id,
          actor_name,
          action,
          target,
          details
        )
        VALUES ($1, $2, $3, $4, $5, $6::jsonb)
      `,
      [
        randomUUID(),
        user.id,
        user.name,
        action,
        targetId,
        JSON.stringify(details)
      ]
    );

    await client.query('COMMIT');

    return { id: targetId };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});

    if (error.code === '23505') {
      fail('A matching record already exists.', 409);
    }

    if (error.code === '23503') {
      fail(
        'A selected record is unavailable. Refresh and try again.',
        409
      );
    }

    if (error.code === '23514') {
      fail('The entered values do not meet the database rules.');
    }

    throw error;
  } finally {
    client.release();
  }
}