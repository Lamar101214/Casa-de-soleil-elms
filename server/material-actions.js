import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

function fail(message, status = 400) {
  throw Object.assign(new Error(message), { status });
}

function text(value, label, max, required = false) {
  if (value == null && !required) return '';

  if (typeof value !== 'string') {
    fail(`${label} must be text.`);
  }

  const result = value.trim();

  if ((required && !result) || result.length > max) {
    fail(
      `${label} must contain ${required ? 1 : 0}–${max} characters.`
    );
  }

  return result;
}

function number(value, label, min, max) {
  if (
    !['string', 'number'].includes(typeof value) ||
    String(value).trim() === ''
  ) {
    fail(`${label} is required.`);
  }

  const n = Number(value);

  if (!Number.isFinite(n) || n < min || n > max) {
    fail(`Invalid ${label}.`);
  }

  return n;
}

let storage;

function bucket() {
  if (!storage) {
    const url = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!url || !key) {
      fail('Server storage settings are missing.', 503);
    }

    storage = createClient(url, key, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false
      }
    });
  }

  return storage.storage.from(
    process.env.SUPABASE_MATERIALS_BUCKET || 'learning-materials'
  );
}

function validateFile(file, kind) {
  if (
    !file ||
    typeof file !== 'object' ||
    Array.isArray(file)
  ) {
    fail('Invalid attachment.');
  }

  const name = text(file.name, 'Filename', 200, true);

  if (/[\\/\x00-\x1f\x7f]/.test(name)) {
    fail('Invalid filename.');
  }

  const extension = name.split('.').pop().toLowerCase();

  const types = {
    pdf: 'application/pdf',
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    txt: 'text/plain'
  };

  const type = types[extension];

  if (!type || file.type !== type) {
    fail('Use PDF, PNG, JPG, or TXT.');
  }

  if (kind === 'lesson' && extension !== 'pdf') {
    fail('Lesson uploads must be PDF.');
  }

  if (
    typeof file.data !== 'string' ||
    file.data.length > 2796204 ||
    !file.data
  ) {
    fail('Attachment must be at most 2 MB.');
  }

  const bytes = Buffer.from(file.data, 'base64');

  if (
    bytes.toString('base64') !== file.data ||
    !bytes.length ||
    bytes.length > 2097152
  ) {
    fail('Invalid attachment data or size.');
  }

  const valid =
    extension === 'pdf'
      ? bytes.subarray(0, 5).toString() === '%PDF-'
      : extension === 'png'
        ? bytes.subarray(0, 8).equals(
            Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
          )
        : ['jpg', 'jpeg'].includes(extension)
          ? bytes[0] === 255 &&
            bytes[1] === 216 &&
            bytes[2] === 255
          : !bytes.includes(0);

  if (!valid) {
    fail('The file content does not match its type.');
  }

  return { name, type, bytes, extension };
}

async function upload(file) {
  const path = `materials/${randomUUID()}.${file.extension}`;

  const { error } = await bucket().upload(path, file.bytes, {
    contentType: file.type,
    upsert: false
  });

  if (error) {
  console.error('Material upload failed:', {
    name: error.name,
    statusCode: error.statusCode,
    message: error.message
  });

  fail(
    'Attachment upload failed. Check the server terminal for details.',
    502
  );
}

  return {
    name: file.name,
    type: file.type,
    size: file.bytes.length,
    storage: 'supabase',
    path
  };
}

export async function downloadMaterialFile(state, requestedPath) {
  // loadState already filters these records for the signed-in user.
  const items = [
  ...(state.curriculum || []),
  ...(state.modules || []),
  ...(state.assignments || []),
  ...(state.submissions || []),
  ...(state.submissionHistory || [])
];

  const file = items
    .map(item => item.file)
    .find(
      item =>
        item?.storage === 'supabase' &&
        item.path === requestedPath
    );

  if (!file) {
    fail('File not found or access denied.', 404);
  }

  const { data, error } = await bucket().download(file.path);

  if (error || !data) {
    fail('Unable to download the attachment.', 502);
  }

  return {
    file,
    bytes: Buffer.from(await data.arrayBuffer())
  };
}

const columns = [
  'subject_id',
  'year_id',
  'grade_id',
  'quarter_number',
  'kind',
  'category',
  'title',
  'body',
  'instructions',
  'rubric',
  'rubric_private',
  'resource_url',
  'max_score',
  'attachment',
  'questions'
];

function values(row) {
  return columns.map(key => {
    if (['attachment', 'questions'].includes(key)) {
      return row[key] == null
        ? null
        : JSON.stringify(row[key]);
    }

    return row[key];
  });
}

async function existing(client, id) {
  const result = await client.query(
    `
      SELECT *
      FROM elms.curriculum_materials
      WHERE id = $1
      FOR UPDATE
    `,
    [text(id, 'Material ID', 200, true)]
  );

  if (!result.rows[0]) {
    fail('Material not found. Refresh and try again.', 404);
  }

  return result.rows[0];
}

async function insert(
  client,
  row,
  userId,
  revisionOf = null,
  version = 1
) {
  const params = [
    row.id,
    ...values(row),
    userId,
    revisionOf,
    version
  ];

  // Column names come only from the fixed list above.
  await client.query(
    `
      INSERT INTO elms.curriculum_materials (
        id,
        ${columns.join(', ')},
        created_by,
        revision_of,
        version
      )
      VALUES (
        ${params.map((_, i) => '$' + (i + 1)).join(', ')}
      )
    `,
    params
  );
}

export async function runMaterialAction(
  client,
  user,
  action,
  p
) {
  if (!user?.active || user.role !== 'admin') {
    fail('Administrator access required.', 403);
  }

  if (action === 'school.material.save') {
    const old = p.id
      ? await existing(client, p.id)
      : null;

    if (old && old.status !== 'draft') {
      fail(
        'Create a revision to edit a published or archived material.',
        409
      );
    }

    const subjectId = text(
      p.subjectId,
      'Subject',
      200,
      true
    );

    const result = await client.query(
      `
        SELECT id, year_id, grade_id
        FROM elms.grade_subjects
        WHERE id = $1
      `,
      [subjectId]
    );

    const subject = result.rows[0];

    if (!subject) {
      fail('Select an existing subject offering.');
    }

    if (!['lesson', 'activity', 'quiz'].includes(p.kind)) {
      fail('Choose a material type.');
    }

    const quarter = number(p.quarter, 'quarter', 1, 4);

    if (!Number.isInteger(quarter)) {
      fail('Quarter must be a whole number.');
    }

    if (
      old?.revision_of &&
      (
        old.subject_id !== subjectId ||
        old.kind !== p.kind ||
        old.quarter_number !== quarter
      )
    ) {
      fail(
        'A revision must keep its original subject, type, and quarter.'
      );
    }

    const row = {
      id: old?.id || randomUUID(),
      subject_id: subjectId,
      year_id: subject.year_id,
      grade_id: subject.grade_id,
      quarter_number: quarter,
      kind: p.kind,
      category: p.kind === 'lesson' ? 'written' : p.category,
      title: text(p.title, 'Title', 200, true),
      body:
        p.kind === 'lesson'
          ? text(p.body, 'Lesson text', 20000)
          : '',
      instructions:
        p.kind === 'lesson'
          ? ''
          : text(p.instructions, 'Instructions', 10000, true),
      rubric: text(p.rubric, 'Rubric', 4000),
      rubric_private: old?.rubric_private || '',
      resource_url: old?.resource_url || '',
      max_score:
        p.kind === 'lesson'
          ? null
          : number(p.maxScore, 'maximum score', 1, 1000),
      attachment: old?.attachment || null,
      questions: []
    };

    if (
      !['written', 'performance', 'exam'].includes(row.category)
    ) {
      fail('Choose a grading category.');
    }

    if (
      row.max_score !== null &&
      Math.abs(
        row.max_score * 100 -
        Math.round(row.max_score * 100)
      ) > 0.000001
    ) {
      fail('Maximum score allows at most two decimal places.');
    }

    if (p.kind === 'quiz') {
      if (
        !Array.isArray(p.questions) ||
        p.questions.length < 1 ||
        p.questions.length > 100
      ) {
        fail('Add 1–100 quiz questions.');
      }

      row.questions = p.questions.map(q => {
        if (
          !q ||
          !['mcq', 'boolean'].includes(q.type)
        ) {
          fail('Invalid question type.');
        }

        if (
          q.type === 'mcq' &&
          !Array.isArray(q.options)
        ) {
          fail('Question options are required.');
        }

        const options = q.type === 'boolean'
          ? ['True', 'False']
          : q.options.map(value =>
              text(value, 'Option', 500, true)
            );

        if (options.length < 2 || options.length > 6) {
          fail('Use 2–6 options.');
        }

        const answer = number(
          q.answer,
          'correct answer',
          0,
          options.length - 1
        );

        if (!Number.isInteger(answer)) {
          fail('Select a correct answer.');
        }

        return {
          id: randomUUID(),
          type: q.type,
          prompt: text(q.prompt, 'Question', 2000, true),
          options,
          answer
        };
      });
    }

    const incoming = p.file === undefined
      ? null
      : validateFile(p.file, p.kind);

    if (
      p.kind === 'lesson' &&
      !incoming &&
      row.attachment &&
      row.attachment.type !== 'application/pdf'
    ) {
      fail('Lesson uploads must be PDF.');
    }

    if (
      p.kind === 'lesson' &&
      !row.body &&
      !incoming &&
      !row.attachment
    ) {
      fail('Add lesson text or a PDF.');
    }

    // Each upload gets a new path. Existing revision files stay intact.
    if (incoming) {
      row.attachment = await upload(incoming);
    }

    if (old) {
      await client.query(
        `
          UPDATE elms.curriculum_materials
          SET ${
            columns
              .map((key, i) => `${key} = $${i + 2}`)
              .join(', ')
          }
          WHERE id = $1
        `,
        [row.id, ...values(row)]
      );
    } else {
      await insert(client, row, user.id);
    }

    return {
      id: row.id,
      details: {
        title: row.title,
        kind: row.kind,
        status: 'draft',
        attachmentChanged: !!incoming
      }
    };
  }

  if (action === 'school.material.publish') {
    const input = p.ids ?? [p.id];

    if (
      !Array.isArray(input) ||
      !input.length ||
      input.length > 100
    ) {
      fail('Select 1–100 drafts.');
    }

    const ids = [
      ...new Set(
        input.map(id => text(id, 'Material ID', 200, true))
      )
    ];

    const rows = [];

    // Validate the whole selection before changing any status.
    for (const id of ids) {
      const row = await existing(client, id);

      if (row.status !== 'draft') {
        fail('Only drafts can be published.', 409);
      }

      if (row.revision_of) {
        const parent = await existing(
          client,
          row.revision_of
        );

        if (parent.status === 'draft') {
          fail('Cannot publish a revision of a draft.', 409);
        }

        const newer = await client.query(
          `
            SELECT id
            FROM elms.curriculum_materials
            WHERE revision_of = $1
              AND id <> $2
              AND published_at IS NOT NULL
          `,
          [parent.id, row.id]
        );

        if (newer.rowCount) {
          fail(
            'A newer revision already exists. Revise that version instead.',
            409
          );
        }

        if (
          rows.some(item =>
            item.revision_of === row.revision_of
          )
        ) {
          fail(
            'Publish only one revision of each material.',
            409
          );
        }
      }

      rows.push(row);
    }

    for (const row of rows) {
      if (row.revision_of) {
        await client.query(
          `
            UPDATE elms.curriculum_materials
            SET status = 'archived'
            WHERE id = $1
          `,
          [row.revision_of]
        );
      }

      await client.query(
        `
          UPDATE elms.curriculum_materials
          SET
            status = 'published',
            published_at = NOW(),
            published_by = $2
          WHERE id = $1
        `,
        [row.id, user.id]
      );
    }

    return {
      id: ids[0],
      details: {
        ids,
        count: ids.length
      }
    };
  }

  if (action === 'school.material.reuse') {
    const source = await existing(client, p.id);
    if (source.status === 'draft') fail('Select a published or archived material.', 409);
    const result = await client.query(
      'SELECT id, year_id, grade_id FROM elms.grade_subjects WHERE id=$1',
      [text(p.subjectId, 'Subject offering', 200, true)]
    );
    const target = result.rows[0];
    if (!target || target.year_id === source.year_id) fail('Choose a subject offering in another school year.');
    const quarter = number(p.quarter, 'quarter', 1, 4);
    if (!Number.isInteger(quarter)) fail('Quarter must be a whole number.');
    const copy = { ...source, id: randomUUID(), subject_id: target.id,
      grade_id: target.grade_id, year_id: target.year_id, quarter_number: quarter };
    await insert(client, copy, user.id);
    return { id: copy.id, details: { sourceId: source.id, yearId: target.year_id } };
  }

  if (action === 'school.material.revise') {
    const old = await existing(client, p.id);

    if (old.status === 'draft') {
      fail('Edit the existing draft instead.', 409);
    }

    const children = await client.query(
      `
        SELECT id
        FROM elms.curriculum_materials
        WHERE revision_of = $1
          AND (
            status = 'draft'
            OR published_at IS NOT NULL
          )
      `,
      [old.id]
    );

    if (children.rowCount) {
      fail(
        'A revision already exists. Open that version instead.',
        409
      );
    }

    const row = {
      ...old,
      id: randomUUID()
    };

    await insert(
      client,
      row,
      user.id,
      old.id,
      old.version + 1
    );

    return {
      id: row.id,
      details: {
        revisionOf: old.id,
        version: old.version + 1
      }
    };
  }

  if (action === 'school.material.archive') {
    const row = await existing(client, p.id);

    await client.query(
      `
        UPDATE elms.curriculum_materials
        SET status = 'archived'
        WHERE id = $1
      `,
      [row.id]
    );

    return {
      id: row.id,
      details: {
        title: row.title,
        status: 'archived'
      }
    };
  }

  fail('Unsupported material action.', 501);
}

export async function uploadSubmissionAttachment(file) {
  return upload(validateFile(file, 'activity'));
}