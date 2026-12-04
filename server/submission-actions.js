import { randomUUID } from 'node:crypto';
import {
  uploadSubmissionAttachment
} from './material-actions.js';

function fail(message, status = 400) {
  throw Object.assign(new Error(message), { status });
}

function count(value, label) {
  if (
    !['string', 'number'].includes(typeof value) ||
    String(value).trim() === ''
  ) {
    fail(
      `${label} is required. Refresh and reopen the activity.`
    );
  }

  const number = Number(value);

  if (!Number.isSafeInteger(number) || number < 0) {
    fail(`Invalid ${label}.`);
  }

  return number;
}

function answer(value) {
  if (
    typeof value !== 'string' ||
    value.length > 10000
  ) {
    fail(
      'Answer must be text containing at most 10,000 characters.'
    );
  }

  return value.trim();
}

function checkWindow(
  release,
  submission,
  revision,
  now
) {
  if (release.status !== 'published') {
    fail('This activity has been withdrawn.', 409);
  }

  const opens = Date.parse(release.opens_at);

  if (!Number.isFinite(opens) || now < opens) {
    fail('This activity has not opened yet.', 409);
  }

  if (revision) {
    const deadline = Date.parse(revision.due_at);

    if (!Number.isFinite(deadline) || now > deadline) {
      fail('Your revision deadline has passed.', 409);
    }

    return;
  }

  if (submission?.score != null) {
    fail(
      'This work has already been graded. Your teacher must request a revision before you can replace it.',
      409
    );
  }

  if (
    release.closes_at &&
    now > Date.parse(release.closes_at)
  ) {
    fail('This activity is closed.', 409);
  }

  const due = Date.parse(release.due_at);

  if (
    !Number.isFinite(due) ||
    (!release.allow_late && now > due)
  ) {
    fail('The submission deadline has passed.', 409);
  }
}

async function saveHistory(client, submission) {
  await client.query(
    `
      INSERT INTO elms.submission_history (
        id,
        submission_id,
        version,
        answer_text,
        attachment,
        submitted_at
      )
      VALUES ($1, $2, $3, $4, $5::jsonb, $6)
      ON CONFLICT (submission_id, version) DO NOTHING
    `,
    [
      randomUUID(),
      submission.id,
      submission.version,
      submission.answer_text,
      submission.attachment == null
        ? null
        : JSON.stringify(submission.attachment),
      submission.submitted_at
    ]
  );
}

// Runs inside runAction's existing transaction.
export async function runSubmissionAction(
  client,
  actor,
  action,
  payload
) {
  if (!actor?.active || actor.role !== 'student') {
    fail('Only students can save their own work.', 403);
  }

  const supported = [
    'student.draft.save',
    'student.draft.delete',
    'submission.save'
  ];

  if (!supported.includes(action)) {
    fail('Unsupported submission action.', 501);
  }

  if (
    typeof payload.assignmentId !== 'string' ||
    !payload.assignmentId.trim() ||
    payload.assignmentId.length > 200
  ) {
    fail('Select an activity.');
  }

  const releaseId = payload.assignmentId.trim();

  const releaseResult = await client.query(
    `
      SELECT *
      FROM elms.class_releases
      WHERE id = $1
      FOR UPDATE
    `,
    [releaseId]
  );

  const release = releaseResult.rows[0];

  if (!release) {
    fail('Activity not found.', 404);
  }

  const enrollment = await client.query(
    `
      SELECT en.id
      FROM elms.enrollments en
      JOIN elms.subject_enrollments se
        ON se.enrollment_id = en.id
      JOIN elms.school_years y
        ON y.id = en.year_id
      WHERE en.student_id = $1
        AND en.section_id = $2
        AND se.subject_id = $3
        AND en.year_id = $4
        AND en.grade_id = $5
        AND en.status = 'confirmed'
        AND y.active = TRUE
      FOR SHARE OF en, se, y
    `,
    [
      actor.id,
      release.section_id,
      release.subject_id,
      release.year_id,
      release.grade_id
    ]
  );

  if (!enrollment.rowCount) {
    fail(
      'You are not enrolled in this activity’s section and subject for the active school year.',
      403
    );
  }

  if (release.snapshot?.kind !== 'activity') {
    fail(
      'Use the quiz form for quizzes. This action accepts written activities only.'
    );
  }

  const previous = await client.query(
    `
      SELECT *
      FROM elms.submissions
      WHERE release_id = $1
        AND student_id = $2
      FOR UPDATE
    `,
    [releaseId, actor.id]
  );

  const old = previous.rows[0] || null;

  const draftResult = await client.query(
    `
      SELECT *
      FROM elms.assignment_drafts
      WHERE release_id = $1
        AND student_id = $2
      FOR UPDATE
    `,
    [releaseId, actor.id]
  );

  const draft = draftResult.rows[0] || null;

  const expectedDraft = count(
    action === 'submission.save'
      ? payload.draftRevision
      : payload.revision,
    'Draft revision'
  );

  if (expectedDraft !== (draft?.revision || 0)) {
    fail(
      'Your draft changed in another tab. Reopen the activity before saving.',
      409
    );
  }

  if (action === 'student.draft.delete') {
    if (draft) {
      await client.query(
        `
          DELETE FROM elms.assignment_drafts
          WHERE id = $1
        `,
        [draft.id]
      );
    }

    return {
      id: draft?.id || releaseId,
      details: {
        operation: 'draft deleted',
        releaseId
      }
    };
  }

  let revision = null;

  if (old) {
    const requests = await client.query(
      `
        SELECT *
        FROM elms.submission_revision_requests
        WHERE submission_id = $1
          AND status = 'requested'
        FOR UPDATE
      `,
      [old.id]
    );

    revision = requests.rows[0] || null;
  }

  checkWindow(
    release,
    old,
    revision,
    Date.now()
  );

  const text = answer(payload.text);

  if (action === 'student.draft.save') {
    const id = draft?.id || randomUUID();
    const nextRevision = (draft?.revision || 0) + 1;

    if (draft) {
      await client.query(
        `
          UPDATE elms.assignment_drafts
          SET
            answer_text = $2,
            revision = $3,
            updated_at = clock_timestamp()
          WHERE id = $1
        `,
        [id, text, nextRevision]
      );
    } else {
      await client.query(
        `
          INSERT INTO elms.assignment_drafts (
            id,
            release_id,
            student_id,
            answer_text,
            revision
          )
          VALUES ($1, $2, $3, $4, $5)
        `,
        [
          id,
          releaseId,
          actor.id,
          text,
          nextRevision
        ]
      );
    }

    return {
      id,
      details: {
        operation: 'draft saved',
        releaseId,
        revision: nextRevision
      }
    };
  }

  const expectedVersion = count(
    payload.submissionVersion,
    'Submission version'
  );

  if (expectedVersion !== (old?.version || 0)) {
    fail(
      'Your submission changed in another tab, or an earlier save succeeded. Refresh and check your receipt before submitting again.',
      409
    );
  }

  let attachment = old?.attachment || null;

  if (
    !text &&
    !attachment &&
    payload.file === undefined
  ) {
    fail('Enter an answer or attach a file.');
  }

  // No new upload means retain the previous attachment.
  if (payload.file !== undefined) {
    attachment = await uploadSubmissionAttachment(
      payload.file
    );
  }

  // Enforce the deadline again after the upload completes.
  checkWindow(
    release,
    old,
    revision,
    Date.now()
  );

  const id = old?.id || randomUUID();
  const version = (old?.version || 0) + 1;

  if (old) {
    await saveHistory(client, old);
  }

  let saved;

  if (old) {
    saved = await client.query(
      `
        UPDATE elms.submissions
        SET
          answer_text = $2,
          attachment = $3::jsonb,
          version = $4,
          submitted_at = clock_timestamp(),
          score = NULL,
          feedback = '',
          grader_id = NULL,
          graded_at = NULL
        WHERE id = $1
        RETURNING *
      `,
      [
        id,
        text,
        attachment
          ? JSON.stringify(attachment)
          : null,
        version
      ]
    );
  } else {
    saved = await client.query(
      `
        INSERT INTO elms.submissions (
          id,
          release_id,
          student_id,
          answer_text,
          attachment,
          version,
          submitted_at
        )
        VALUES (
          $1, $2, $3, $4, $5::jsonb, $6,
          clock_timestamp()
        )
        RETURNING *
      `,
      [
        id,
        releaseId,
        actor.id,
        text,
        attachment
          ? JSON.stringify(attachment)
          : null,
        version
      ]
    );
  }

  await saveHistory(client, saved.rows[0]);

  if (revision) {
    await client.query(
      `
        UPDATE elms.submission_revision_requests
        SET
          status = 'resubmitted',
          resubmitted_at = $2
        WHERE id = $1
      `,
      [
        revision.id,
        saved.rows[0].submitted_at
      ]
    );
  }

  await client.query(
    `
      DELETE FROM elms.grade_drafts
      WHERE submission_id = $1
    `,
    [id]
  );

  await client.query(
    `
      DELETE FROM elms.assignment_drafts
      WHERE release_id = $1
        AND student_id = $2
    `,
    [releaseId, actor.id]
  );

  return {
    id,
    details: {
      operation: old
        ? 'submission replaced'
        : 'submitted',
      releaseId,
      version,
      revisionRequestId: revision?.id || null
    }
  };
}