import { randomUUID } from 'node:crypto';

function fail(message, status = 400) {
  throw Object.assign(new Error(message), { status });
}

function text(value, label, required = false) {
  if (
    typeof value !== 'string' ||
    value.length > 4000 ||
    (required && !value.trim())
  ) {
    fail(
      `${label} must contain ${required ? '1' : '0'}–4000 characters.`
    );
  }

  return value.trim();
}

function integer(value, label) {
  if (
    !['string', 'number'].includes(typeof value) ||
    String(value).trim() === ''
  ) {
    fail(
      `${label} is missing. Refresh and reopen the form.`
    );
  }

  const number = Number(value);

  if (!Number.isSafeInteger(number) || number < 0) {
    fail(`Invalid ${label}.`);
  }

  return number;
}

function stamp(value) {
  return value == null || value === ''
    ? ''
    : new Date(value).toISOString();
}

function score(value, maximum, optional) {
  if (optional && (value === '' || value == null)) {
    return null;
  }

  if (
    !['string', 'number'].includes(typeof value) ||
    String(value).trim() === ''
  ) {
    fail('Enter a score before publishing.');
  }

  const number = Number(value);

  if (
    !Number.isFinite(number) ||
    number < 0 ||
    number > maximum ||
    Math.abs(
      number * 100 - Math.round(number * 100)
    ) > 0.000001
  ) {
    fail(
      `Score must be between 0 and ${maximum}, with at most two decimal places.`
    );
  }

  return number;
}

// Uses runAction's existing transaction and audit logging.
export async function runGradingAction(
  client,
  actor,
  action,
  payload
) {

  if (
    !actor?.active ||
    !['teacher', 'admin'].includes(actor.role)
  ) {
    fail('Teacher or administrator access required.', 403);
  }

  if (
    ![
      'submission.grade.draft',
      'submission.grade',
      'submission.return'
    ].includes(action)
  ) {
    fail('Unsupported grading action.', 501);
  }

  if (
    typeof payload.id !== 'string' ||
    !payload.id.trim() ||
    payload.id.length > 200
  ) {
    fail('Select a submission.');
  }

  // Lock the release first, matching the submission handlers.
  const link = await client.query(
    `
      SELECT release_id
      FROM elms.submissions
      WHERE id = $1
    `,
    [payload.id]
  );

  if (!link.rows[0]) {
    fail('Submission not found.', 404);
  }

  const releases = await client.query(
    `
      SELECT *
      FROM elms.class_releases
      WHERE id = $1
      FOR UPDATE
    `,
    [link.rows[0].release_id]
  );

  const release = releases.rows[0];

  if (!release) {
    fail('Activity not found.', 404);
  }

  if (
    release.status !== 'published' ||
    release.snapshot?.kind !== 'activity'
  ) {
    fail('Select a released written activity.', 409);
  }

  const year = await client.query(
    `
      SELECT id
      FROM elms.school_years
      WHERE id = $1
        AND active = TRUE
      FOR SHARE
    `,
    [release.year_id]
  );

  if (!year.rowCount) {
    fail(
      'Grading changes are limited to the active school year.',
      409
    );
  }

  if (actor.role === 'teacher') {
    const assigned = await client.query(
      `
        SELECT id
        FROM elms.teaching_assignments
        WHERE section_id = $1
          AND subject_id = $2
          AND teacher_id = $3
        FOR SHARE
      `,
      [
        release.section_id,
        release.subject_id,
        actor.id
      ]
    );

    if (!assigned.rowCount) {
      fail(
        'You are not the assigned teacher for this section and subject.',
        403
      );
    }
  }

  const rows = await client.query(
    `
      SELECT *
      FROM elms.submissions
      WHERE id = $1
      FOR UPDATE
    `,
    [payload.id]
  );

  const submission = rows.rows[0];

  if (!submission) {
    fail('Submission not found.', 404);
  }

  if (
    integer(
      payload.submissionVersion,
      'Submission version'
    ) !== submission.version
  ) {
    fail(
      'The student replaced this submission. Reopen it and review the latest version.',
      409
    );
  }

  if (
    typeof payload.gradedAt !== 'string' ||
    payload.gradedAt !== stamp(submission.graded_at)
  ) {
    fail(
      'The assessment changed. Reopen the review before saving.',
      409
    );
  }

  const pending = await client.query(
    `
      SELECT id
      FROM elms.submission_revision_requests
      WHERE submission_id = $1
        AND status = 'requested'
      FOR UPDATE
    `,
    [submission.id]
  );

  if (pending.rowCount) {
    fail(
      'This work is awaiting a student revision. Grade it after the student resubmits.',
      409
    );
  }

  if (action === 'submission.return') {
    const instructions = text(
      payload.instructions,
      'Revision instructions',
      true
    );

    if (
      typeof payload.dueAt !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(
        payload.dueAt
      )
    ) {
      fail('Choose a valid revision deadline.');
    }

    const deadline = new Date(payload.dueAt);

    if (
      !Number.isFinite(deadline.getTime()) ||
      deadline.getTime() <= Date.now() ||
      deadline.toISOString().slice(0, 19) !==
        payload.dueAt.slice(0, 19)
    ) {
      fail('Choose a revision deadline in the future.');
    }

    const requestId = randomUUID();

    // Retain the previous assessment in the revision record.
    await client.query(
      `
        INSERT INTO elms.submission_revision_requests (
          id,
          submission_id,
          requested_by,
          instructions,
          due_at,
          status,
          previous_score,
          previous_feedback,
          previous_grader_id,
          previous_graded_at
        )
        VALUES (
          $1, $2, $3, $4, $5,
          'requested',
          $6, $7, $8, $9
        )
      `,
      [
        requestId,
        submission.id,
        actor.id,
        instructions,
        deadline.toISOString(),
        submission.score,
        submission.feedback || '',
        submission.grader_id,
        submission.graded_at
      ]
    );

    await client.query(
      `
        UPDATE elms.submissions
        SET
          score = NULL,
          feedback = '',
          grader_id = NULL,
          graded_at = clock_timestamp()
        WHERE id = $1
      `,
      [submission.id]
    );

    await client.query(
      `
        DELETE FROM elms.grade_drafts
        WHERE submission_id = $1
      `,
      [submission.id]
    );

    return {
      id: submission.id,
      details: {
        operation: 'returned for revision',
        requestId,
        version: submission.version,
        dueAt: deadline.toISOString()
      }
    };
  }

  const maximum = Number(release.snapshot.maxScore);

  if (!Number.isFinite(maximum) || maximum <= 0) {
    fail('This activity has an invalid maximum score.', 409);
  }

  const isDraft = action === 'submission.grade.draft';

  const value = score(
    payload.score,
    maximum,
    isDraft
  );

  const feedback = text(
    payload.feedback ?? '',
    'Feedback'
  );

  const drafts = await client.query(
    `
      SELECT *
      FROM elms.grade_drafts
      WHERE submission_id = $1
        AND grader_id = $2
      FOR UPDATE
    `,
    [submission.id, actor.id]
  );

  const draft = drafts.rows[0];

  const expected = integer(
    isDraft
      ? payload.revision
      : payload.gradeDraftRevision,
    'Grade draft revision'
  );

  if (expected !== (draft?.revision || 0)) {
    fail(
      'Your grade draft changed in another tab. Reopen the review.',
      409
    );
  }

  if (isDraft) {
    const id = draft?.id || randomUUID();
    const revision = (draft?.revision || 0) + 1;

    if (draft) {
      await client.query(
        `
          UPDATE elms.grade_drafts
          SET
            score = $2,
            feedback = $3,
            revision = $4,
            updated_at = clock_timestamp()
          WHERE id = $1
        `,
        [id, value, feedback, revision]
      );
    } else {
      await client.query(
        `
          INSERT INTO elms.grade_drafts (
            id,
            submission_id,
            grader_id,
            score,
            feedback,
            revision
          )
          VALUES ($1, $2, $3, $4, $5, $6)
        `,
        [
          id,
          submission.id,
          actor.id,
          value,
          feedback,
          revision
        ]
      );
    }

    return {
      id,
      details: {
        operation: 'private grade draft saved',
        submissionId: submission.id,
        revision,
        version: submission.version
      }
    };
  }

  await client.query(
    `
      UPDATE elms.submissions
      SET
        score = $2,
        feedback = $3,
        grader_id = $4,
        graded_at = clock_timestamp()
      WHERE id = $1
    `,
    [
      submission.id,
      value,
      feedback,
      actor.id
    ]
  );

  // Clear drafts based on the previous published assessment.
  await client.query(
    `
      DELETE FROM elms.grade_drafts
      WHERE submission_id = $1
    `,
    [submission.id]
  );

  return {
    id: submission.id,
    details: {
      operation: 'grade published',
      version: submission.version,
      score: value,
      previousScore: submission.score == null
        ? null
        : Number(submission.score)
    }
  };
}