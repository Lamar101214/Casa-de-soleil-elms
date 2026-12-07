import {
  createHash,
  randomUUID
} from 'node:crypto';

import { createClient } from '@supabase/supabase-js';
import { pool } from './database.js';

const TABLES = [
  'rooms',
  'grade_levels',
  'quarters',
  'school_years',
  'users',
  'parent_students',
  'grade_subjects',
  'sections',
  'teaching_assignments',
  'enrollments',
  'subject_enrollments',
  'curriculum_materials',
  'class_releases',
  'lesson_progress',
  'assignment_drafts',
  'submissions',
  'submission_history',
  'submission_revision_requests',
  'grade_drafts',
  'quiz_attempts',
  'attendance',
  'period_attendance',
  'announcements',
  'messages',
  'calendar_events',
  'tasks',
  'audit_logs',
  'grading_settings'
];

const attendanceTables = ['attendance', 'period_attendance'];
const adminTables = TABLES.filter(name => !attendanceTables.includes(name));

const EXCLUDED = [
  'sessions',
  'login_attempts'
];

const MAX_BYTES = 50 * 1024 * 1024;
const MAX_ROWS = 100000;

function fail(message, status = 400) {
  throw Object.assign(new Error(message), { status });
}

function hash(value) {
  return createHash('sha256')
    .update(value)
    .digest('hex');
}

function references(tables) {
  const refs = new Map();

  const attachments = [
    ...tables.curriculum_materials.map(
      row => row.attachment
    ),
    ...tables.class_releases.map(
      row => row.snapshot?.file
    ),
    ...tables.submissions.map(
      row => row.attachment
    ),
    ...tables.submission_history.map(
      row => row.attachment
    )
  ];

  for (const file of attachments) {
    if (file == null) continue;

    if (
      file.storage !== 'supabase' ||
      typeof file.path !== 'string' ||
      !file.path ||
      file.path.length > 300 ||
      file.path.startsWith('/') ||
      file.path.split('/').some(
        part => !part || part === '.' || part === '..'
      ) ||
      !/^[A-Za-z0-9_./-]+$/.test(file.path)
    ) {
      fail(
        'An attachment has unsupported storage metadata. Backup stopped.',
        409
      );
    }

    refs.set(file.path, file);
  }

  return refs;
}

export function verifyBackup(archive) {
  if (
    !archive ||
    archive.format !== 'casa-postgres-backup' ||
    ![1, 2, 3, 4].includes(archive.version) ||
    archive.schema !== 'elms'
  ) {
    fail('Unsupported backup format.');
  }

  const { sha256, ...content } = archive;

  if (
    typeof sha256 !== 'string' ||
    hash(JSON.stringify(content)) !== sha256
  ) {
    fail('Archive checksum mismatch.');
  }

  if (
    !archive.tables ||
    typeof archive.tables !== 'object' ||
    Array.isArray(archive.tables)
  ) {
    fail('Invalid backup tables.');
  }

  const inventory = archive.version === 4 ? adminTables : TABLES.filter(name => (archive.version >= 2 || name !== 'rooms') && (archive.version >= 3 || name !== 'period_attendance'));
  const names = Object.keys(archive.tables);

  if (
    names.length !== inventory.length ||
    inventory.some(
      name => !Array.isArray(archive.tables[name])
    )
  ) {
    fail(
      'The backup is missing tables or contains unexpected tables.'
    );
  }

  for (const name of inventory) {
    const rows = archive.tables[name];

    if (
      rows.length > MAX_ROWS ||
      rows.some(
        row =>
          !row ||
          typeof row !== 'object' ||
          Array.isArray(row)
      )
    ) {
      fail('Invalid table rows.');
    }
  }

  if (!Array.isArray(archive.files)) {
    fail('Invalid attachment archive.');
  }

  const refs = references(archive.tables);
  const found = new Set();

  for (const file of archive.files) {
    if (
      !file ||
      !refs.has(file.path) ||
      found.has(file.path)
    ) {
      fail('Unexpected or duplicate attachment.');
    }

    if (
      typeof file.data !== 'string' ||
      file.data.length > 2796204
    ) {
      fail('Invalid attachment size.');
    }

    const bytes = Buffer.from(file.data, 'base64');

    if (
      !bytes.length ||
      bytes.length > 2097152 ||
      bytes.toString('base64') !== file.data ||
      bytes.length !== file.size ||
      hash(bytes) !== file.sha256
    ) {
      fail('Attachment checksum or size mismatch.');
    }

    found.add(file.path);
  }

  if (found.size !== refs.size) {
    fail('The archive is missing a referenced attachment.');
  }

  if (
    Buffer.byteLength(JSON.stringify(archive)) > MAX_BYTES
  ) {
    fail('Archive exceeds the 50 MB limit.');
  }

  return {
    tables: inventory.length,
    rows: inventory.reduce(
      (total, name) => total + archive.tables[name].length,
      0
    ),
    files: found.size
  };
}

let busy = false;

export async function createBackup(userId) {
  if (busy) {
    fail(
      'A backup is already running. Try again after it finishes.',
      409
    );
  }

  busy = true;

  try {
    const tables = {};
    const client = await pool.connect();

    try {
      await client.query(
        'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY'
      );

      const actor = await client.query(
        `
          SELECT id
          FROM elms.users
          WHERE id = $1
            AND active = TRUE
            AND role = 'admin'
        `,
        [userId]
      );

      if (!actor.rowCount) {
        fail('Administrator access required.', 403);
      }

      const inventory = await client.query(
        `
          SELECT table_name
          FROM information_schema.tables
          WHERE table_schema = 'elms'
            AND table_type = 'BASE TABLE'
        `
      );

      const actual = new Set(
        inventory.rows.map(row => row.table_name)
      );

      if (
        [...actual].some(
          name =>
            !TABLES.includes(name) &&
            !EXCLUDED.includes(name)
        ) ||
        TABLES.some(name => !actual.has(name))
      ) {
        fail(
          'Database tables changed. Update the backup exporter before continuing.',
          409
        );
      }

      let used = 0;

      for (const name of adminTables) {
        // Table names come only from the fixed list above.
        // PostgreSQL JSON preserves database timestamp values.
        const result = await client.query(
          `
            SELECT to_jsonb(t) AS row
            FROM elms."${name}" t
            ${name === 'audit_logs' ? "WHERE action NOT LIKE 'attendance.%'" : ''}
            LIMIT $1
          `,
          [MAX_ROWS + 1]
        );

        if (result.rows.length > MAX_ROWS) {
          fail(
            `Table ${name} exceeds this exporter's row limit.`,
            413
          );
        }

        tables[name] = result.rows.map(
          item => item.row
        );

        used += Buffer.byteLength(
          JSON.stringify(tables[name])
        );

        if (used > MAX_BYTES) {
          fail(
            'School data exceeds the 50 MB browser-export limit.',
            413
          );
        }
      }

      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      client.release();
    }

    const refs = references(tables);
    const files = [];

    let used = Buffer.byteLength(
      JSON.stringify(tables)
    ) + 4096;

    if (refs.size) {
      const url = process.env.SUPABASE_URL;
      const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

      if (!url || !key) {
        fail('Server storage settings are missing.', 503);
      }

      const storage = createClient(url, key, {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false
        },
        global: {
          fetch: (requestUrl, options) =>
            fetch(requestUrl, {
              ...options,
              signal: AbortSignal.timeout(20000)
            })
        }
      });

      const bucket = storage.storage.from(
        process.env.SUPABASE_MATERIALS_BUCKET ||
        'learning-materials'
      );

      for (const [path, metadata] of refs) {
        const { data, error } = await bucket.download(path);

        if (error || !data) {
          fail(
            'A referenced attachment could not be downloaded. No complete backup was produced.',
            502
          );
        }

        if (!data.size || data.size > 2097152) {
          fail(
            'An attachment exceeds the supported 2 MB size.',
            413
          );
        }

        const bytes = Buffer.from(
          await data.arrayBuffer()
        );

        const file = {
          path,
          type: metadata.type || 'application/octet-stream',
          size: bytes.length,
          sha256: hash(bytes),
          data: bytes.toString('base64')
        };

        used += Buffer.byteLength(
          JSON.stringify(file)
        );

        if (used > MAX_BYTES) {
          fail(
            'Backup exceeds the 50 MB browser-export limit. Use a larger-scale backup procedure.',
            413
          );
        }

        files.push(file);
      }
    }

    const content = {
      format: 'casa-postgres-backup',
      version: 4,
      schema: 'elms',
      exportedAt: new Date().toISOString(),
      excludedTables: [...EXCLUDED, ...attendanceTables],
      scope:
        'School table data and referenced attachments; ' +
        'attendance records and attendance audit entries, schema DDL, sessions, keys, and unreferenced ' +
        'storage objects are excluded.',
      tables,
      files
    };

    const archive = {
      ...content,
      sha256: hash(JSON.stringify(content))
    };

    const summary = verifyBackup(archive);

    // Recheck admin access before returning private records.
    const audit = await pool.query(
      `
        INSERT INTO elms.audit_logs (
          id,
          actor_id,
          actor_name,
          action,
          target,
          details
        )
        SELECT
          $1,
          id,
          name,
          'backup.export',
          'elms',
          $3::jsonb
        FROM elms.users
        WHERE id = $2
          AND active = TRUE
          AND role = 'admin'
        RETURNING id
      `,
      [
        randomUUID(),
        userId,
        JSON.stringify(summary)
      ]
    );

    if (!audit.rowCount) {
      fail('Administrator access required.', 403);
    }

    return archive;
  } finally {
    busy = false;
  }
}