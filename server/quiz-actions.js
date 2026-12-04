import { randomUUID } from 'node:crypto';

function fail(message, status = 400) {
  throw Object.assign(new Error(message), { status });
}

function id(value, label) {
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    value.length > 200
  ) {
    fail(`${label} is required.`);
  }

  return value.trim();
}

function time(value) {
  return new Date(value).getTime();
}

async function serverTime(client) {
  const result = await client.query(
    'SELECT clock_timestamp() AS now'
  );

  return time(result.rows[0].now);
}

function rules(release) {
  const questions = release.snapshot?.questions;
  const maximum = Number(release.snapshot?.maxScore);

  if (
    !Array.isArray(questions) ||
    questions.length < 1 ||
    questions.length > 100 ||
    !Number.isFinite(maximum) ||
    maximum <= 0 ||
    maximum > 1000
  ) {
    fail(
      'This quiz has invalid scoring settings. Contact your teacher.',
      409
    );
  }

  for (const question of questions) {
    if (
      !question ||
      !Array.isArray(question.options) ||
      question.options.length < 2 ||
      question.options.length > 6 ||
      !Number.isInteger(question.answer) ||
      question.answer < 0 ||
      question.answer >= question.options.length
    ) {
      fail(
        'This quiz has an invalid answer key. Contact your teacher.',
        409
      );
    }
  }

  const limit = Number(release.attempt_limit);
  const minutes = Number(release.time_limit_minutes);

  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 5 ||
    !Number.isInteger(minutes) ||
    minutes < 1 ||
    minutes > 180
  ) {
    fail('This quiz has invalid attempt settings.', 409);
  }

  const opens = time(release.opens_at);
  const due = time(release.due_at);
  const closes = release.closes_at == null
    ? Infinity
    : time(release.closes_at);

  if (
    !Number.isFinite(opens) ||
    !Number.isFinite(due) ||
    Number.isNaN(closes) ||
    opens > due ||
    due > closes
  ) {
    fail('This quiz has invalid schedule settings.', 409);
  }

  return {
    questions,
    maximum,
    limit,
    minutes,
    opens,
    end: Math.min(
      closes,
      release.allow_late ? Infinity : due
    )
  };
}

function openWindow(settings, now) {
  if (now < settings.opens) {
    fail('This quiz has not opened yet.', 409);
  }

  if (now >= settings.end) {
    fail(
      'This quiz is closed or its deadline has passed.',
      409
    );
  }
}

// Runs inside runAction's existing transaction and audit logging.
export async function runQuizAction(
  client,
  actor,
  action,
  payload
) {
  if (!actor?.active || actor.role !== 'student') {
    fail('Only students can take quizzes.', 403);
  }

  if (
    ![
      'school.quiz.start',
      'school.quiz.submit'
    ].includes(action)
  ) {
    fail('Unsupported quiz action.', 501);
  }

  const releaseId = id(payload.releaseId, 'Quiz');

  const result = await client.query(
    `
      SELECT *
      FROM elms.class_releases
      WHERE id = $1
      FOR UPDATE
    `,
    [releaseId]
  );

  const release = result.rows[0];

  if (
    !release ||
    release.status !== 'published' ||
    release.snapshot?.kind !== 'quiz'
  ) {
    fail('This quiz is unavailable.', 404);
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
      'You are not enrolled in this quiz’s section and subject for the active school year.',
      403
    );
  }

  const settings = rules(release);

  const attemptsResult = await client.query(
    `
      SELECT *
      FROM elms.quiz_attempts
      WHERE release_id = $1
        AND student_id = $2
      ORDER BY attempt_number
      FOR UPDATE
    `,
    [releaseId, actor.id]
  );

  const attempts = attemptsResult.rows;
  const now = await serverTime(client);

  if (action === 'school.quiz.start') {
    openWindow(settings, now);

    const active = attempts.find(attempt =>
      !attempt.finished_at &&
      time(attempt.expires_at) > now
    );

    if (active) {
      return {
        id: active.id,
        details: {
          operation: 'quiz resumed',
          releaseId,
          attemptNumber: active.attempt_number
        }
      };
    }

    if (attempts.length >= settings.limit) {
      fail(
        'No attempts remain. Expired attempts also count toward the limit.',
        409
      );
    }

    const number = Math.max(
      0,
      ...attempts.map(attempt => attempt.attempt_number)
    ) + 1;

    if (number > settings.limit) {
      fail('No attempts remain.', 409);
    }

    const attemptId = randomUUID();

    const expiresAt = new Date(
      Math.min(
        now + settings.minutes * 60000,
        settings.end
      )
    ).toISOString();

    await client.query(
      `
        INSERT INTO elms.quiz_attempts (
          id,
          release_id,
          student_id,
          attempt_number,
          started_at,
          expires_at,
          answers
        )
        VALUES ($1, $2, $3, $4, $5, $6, '{}'::jsonb)
      `,
      [
        attemptId,
        releaseId,
        actor.id,
        number,
        new Date(now).toISOString(),
        expiresAt
      ]
    );

    return {
      id: attemptId,
      details: {
        operation: 'quiz started',
        releaseId,
        attemptNumber: number,
        expiresAt
      }
    };
  }

  const attemptId = id(payload.attemptId, 'Attempt');

  const attempt = attempts.find(
    item => item.id === attemptId
  );

  if (!attempt) {
    fail(
      'This attempt does not belong to your account and quiz.',
      404
    );
  }

  // Retrying a successful request must not change the answers.
  if (attempt.finished_at) {
    return {
      id: attempt.id,
      details: {
        operation: 'quiz already submitted',
        releaseId,
        score: Number(attempt.score)
      }
    };
  }

  openWindow(settings, now);

  if (now >= time(attempt.expires_at)) {
    fail(
      'Time has expired. This attempt is used. Start another attempt if any remain.',
      409
    );
  }

  if (
    !Array.isArray(payload.answers) ||
    payload.answers.length !== settings.questions.length ||
    !payload.answers.every((answer, index) =>
      Number.isInteger(answer) &&
      answer >= 0 &&
      answer < settings.questions[index].options.length
    )
  ) {
    fail('Answer every question with a valid option.');
  }

  const correct = settings.questions.filter(
    (question, index) =>
      question.answer === payload.answers[index]
  ).length;

  const score = Math.round(
    correct /
    settings.questions.length *
    settings.maximum *
    100
  ) / 100;

  // The database stores answers as a JSON object.
  const answers = Object.fromEntries(
    payload.answers.map((value, index) => [
      String(index),
      value
    ])
  );

  const finishedAt = new Date(now).toISOString();

  await client.query(
    `
      UPDATE elms.quiz_attempts
      SET
        answers = $2::jsonb,
        score = $3,
        finished_at = $4
      WHERE id = $1
    `,
    [
      attempt.id,
      JSON.stringify(answers),
      score,
      finishedAt
    ]
  );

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

  const old = previous.rows[0];

  // Every attempt keeps its result.
  // Only a better result replaces the gradebook score.
  if (
    !old ||
    old.score == null ||
    score > Number(old.score)
  ) {
    const submissionId = old?.id || randomUUID();

    const feedback =
      'Automatically scored. Highest completed attempt counts.';

    if (old) {
      await client.query(
        `
          UPDATE elms.submissions
          SET
            answer_text = 'Online quiz completed.',
            attachment = NULL,
            version = version + 1,
            submitted_at = $2,
            score = $3,
            feedback = $4,
            grader_id = NULL,
            graded_at = $2
          WHERE id = $1
        `,
        [
          submissionId,
          finishedAt,
          score,
          feedback
        ]
      );
    } else {
      await client.query(
        `
          INSERT INTO elms.submissions (
            id,
            release_id,
            student_id,
            answer_text,
            version,
            submitted_at,
            score,
            feedback,
            grader_id,
            graded_at
          )
          VALUES (
            $1,
            $2,
            $3,
            'Online quiz completed.',
            1,
            $4,
            $5,
            $6,
            NULL,
            $4
          )
        `,
        [
          submissionId,
          releaseId,
          actor.id,
          finishedAt,
          score,
          feedback
        ]
      );
    }
  }

  return {
    id: attempt.id,
    details: {
      operation: 'quiz submitted',
      releaseId,
      attemptNumber: attempt.attempt_number,
      score
    }
  };
}