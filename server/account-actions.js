import {
  randomUUID,
  randomBytes,
  scrypt
} from 'node:crypto';

import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt);

function fail(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  throw error;
}

function text(value, label, max) {
  if (typeof value !== 'string') {
    fail(`${label} is required.`);
  }

  const result = value.trim();

  if (!result || result.length > max) {
    fail(`${label} must contain 1–${max} characters.`);
  }

  return result;
}

function boolean(value) {
  if ([true, 'true', 'on', '1', 1].includes(value)) return true;
  if ([false, 'false', '', '0', 0, null, undefined].includes(value)) {
    return false;
  }

  fail('Invalid account status.');
}

export async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const key = await scryptAsync(password, salt, 64);

  return `${salt}:${key.toString('hex')}`;
}

// Called inside runAction's existing transaction and setup lock.
// Does not commit independently.
export async function saveAccount(client, actor, payload) {
  if (!actor.active || actor.role !== 'admin') {
    fail('Administrator access required.', 403);
  }

  const accountId = payload.id
    ? text(payload.id, 'Account ID', 200)
    : null;

  const name = text(payload.name, 'Full name', 200);
  const username = text(payload.username, 'Username', 60)
    .toLowerCase();

  if (!/^[a-z0-9._-]+$/.test(username)) {
    fail(
      'Username can contain letters, numbers, periods, underscores, and hyphens.'
    );
  }

  const role = payload.role;

  if (!['admin', 'teacher', 'student', 'parent'].includes(role)) {
    fail('Select a valid account role.');
  }

  const active = boolean(payload.active);

  const password = payload.password ?? '';

  if (typeof password !== 'string') {
    fail('Invalid password.');
  }

  if (
    (!accountId && !password) ||
    (password && (password.length < 12 || password.length > 256))
  ) {
    fail('Password must contain 12–256 characters.');
  }

  let existing = null;

  if (accountId) {
    const result = await client.query(
      `
        SELECT id, role, active
        FROM elms.users
        WHERE id = $1 AND deleted_at IS NULL
        FOR UPDATE
      `,
      [accountId]
    );

    existing = result.rows[0];

    if (!existing) {
      fail('Account not found. Refresh and try again.', 404);
    }

    // Changing roles could invalidate enrollment and teaching records.
    if (existing.role !== role) {
      fail('An existing account’s role cannot be changed.', 409);
    }

    if (accountId === actor.id && !active) {
      fail('You cannot deactivate your own account.');
    }
  }

  const duplicate = await client.query(
    `
      SELECT id
      FROM elms.users
      WHERE LOWER(username) = $1
        AND ($2::text IS NULL OR id <> $2)
    `,
    [username, accountId]
  );

  if (duplicate.rowCount) {
    fail('That username is already in use.', 409);
  }

  if (payload.children !== undefined && !Array.isArray(payload.children)) {
    fail('Linked children must be a list.');
  }

  const children = [...new Set(payload.children || [])];

  if (children.some(id => typeof id !== 'string' || !id)) {
    fail('Invalid linked student selection.');
  }

  if (role !== 'parent' && children.length) {
    fail('Only parent accounts can have linked children.');
  }

  if (children.length) {
    const result = await client.query(
      `
        SELECT id
        FROM elms.users
        WHERE id = ANY($1::text[])
          AND role = 'student' AND deleted_at IS NULL
        FOR SHARE
      `,
      [children]
    );

    if (result.rowCount !== children.length) {
      fail('One or more linked accounts are not students.');
    }
  }

  const targetId = accountId || randomUUID();

  const passwordHash = password
    ? await hashPassword(password)
    : null;

  if (existing) {
    await client.query(
      `
        UPDATE elms.users
        SET name = $2,
            username = $3,
            active = $4,
            password_hash = COALESCE($5, password_hash)
        WHERE id = $1
      `,
      [targetId, name, username, active, passwordHash]
    );
  } else {
    await client.query(
      `
        INSERT INTO elms.users (
          id, name, username, role, active, password_hash
        )
        VALUES ($1, $2, $3, $4, $5, $6)
      `,
      [targetId, name, username, role, active, passwordHash]
    );
  }

  if (role === 'student' && Object.hasOwn(payload, 'learnerReference')) {
    const reference = String(payload.learnerReference || '').trim();
    const birthDate = String(payload.birthDate || '');
    const gender = String(payload.gender || '').trim();
    if (reference && !/^[A-Za-z0-9-]{1,40}$/.test(reference)) fail('Use up to 40 letters, numbers or hyphens for the learner ID.');
    const parsed = new Date(birthDate + 'T00:00:00Z');
    if (birthDate && (!Number.isFinite(+parsed) || parsed.toISOString().slice(0,10) !== birthDate || +parsed > Date.now())) fail('Enter a valid birth date in the past.');
    if (gender.length > 60) fail('Gender must be 60 characters or fewer.');
    const duplicate = reference && await client.query('SELECT id FROM elms.users WHERE lower(learner_reference) = lower($1) AND id <> $2', [reference, targetId]);
    if (duplicate?.rowCount) fail('A student already uses this learner ID.', 409);
    await client.query('UPDATE elms.users SET learner_reference=$1,birth_date=$2,gender=$3 WHERE id=$4', [reference || null,birthDate || null,gender || null,targetId]);
  }
  if (passwordHash && ['student','parent'].includes(role)) {
    await client.query('UPDATE elms.users SET must_change_password=$1 WHERE id=$2', [payload.temporary === 'on' || payload.temporary === true,targetId]);
  }
  if (role === 'parent') {
    await client.query(
      'DELETE FROM elms.parent_students WHERE parent_id = $1',
      [targetId]
    );

    if (children.length) {
      await client.query(
        `
          INSERT INTO elms.parent_students (parent_id, student_id)
          SELECT $1, student_id
          FROM unnest($2::text[]) AS selected(student_id)
        `,
        [targetId, children]
      );
    }
  }

  // Invalidate sessions when credentials or account status change.
  if (existing && (passwordHash || !active)) {
    await client.query(
      'DELETE FROM elms.sessions WHERE user_id = $1',
      [targetId]
    );
  }

  return {
    id: targetId,
    details: {
      operation: existing ? 'updated' : 'created',
      username,
      name,
      role,
      active,
      linkedChildren: role === 'parent' ? children : [],
      passwordChanged: Boolean(passwordHash)
    }
  };
}

// runAction holds the school write lock and commits the audit entry with the deletion.
export async function deleteAccount(client, actor, payload) {
  if (!actor.active || actor.role !== 'admin') fail('Administrator access required.', 403);
  const id = text(payload.id, 'Account ID', 200);
  if (id === actor.id) fail('You cannot delete your own account.', 403);
  const result = await client.query('SELECT username, role, active FROM elms.users WHERE id=$1 AND deleted_at IS NULL FOR UPDATE', [id]);
  const account = result.rows[0];
  if (!account) fail('Account no longer exists. Refresh the directory.', 404);
  if ((typeof payload.confirmUsername !== 'string' || payload.confirmUsername.trim() !== account.username)) fail('Type the current username exactly to confirm deletion.', 400);

  const links = await accountLinks(client, actor, id);
  let preserveHistory = false;
  if (links.length && !account.active && ['student','teacher'].includes(account.role)) {
    const current = await client.query(account.role === 'student' ? `
      SELECT 1 FROM elms.enrollments e JOIN elms.school_years y ON y.id=e.year_id
      WHERE e.student_id=$1 AND y.active AND e.status IN ('draft','confirmed') LIMIT 1
    ` : `
      SELECT 1 FROM elms.sections s JOIN elms.school_years y ON y.id=s.year_id
      WHERE y.active AND (s.adviser_id=$1 OR EXISTS (
        SELECT 1 FROM elms.teaching_assignments t WHERE t.section_id=s.id AND t.teacher_id=$1
      )) LIMIT 1
    `, [id]);
    preserveHistory = current.rowCount === 0;
  }
  if (links.length && !preserveHistory) {
    const error = new Error('Linked records prevent permanent deletion.');
    throw Object.assign(error, {status:409, accountLinks:links});
  }

  await client.query('DELETE FROM elms.sessions WHERE user_id=$1', [id]);
  if (preserveHistory) {
    await client.query('DELETE FROM elms.parent_students WHERE student_id=$1', [id]);
    await client.query(`
      UPDATE elms.users SET deleted_at=now(), username=$2, password_hash='!',
        email='', must_change_password=false WHERE id=$1
    `, [id, 'deleted:' + randomUUID()]);
  } else {
    await client.query('DELETE FROM elms.users WHERE id=$1', [id]);
  }
  return {id, details:{username:account.username, role:account.role}};
}

export async function accountLinks(client, actor, id) {
  if (!actor?.active || actor.role !== 'admin') fail('Administrator access required.', 403);
  id = text(id, 'Account ID', 200);
  // Check both declared foreign keys (including cascading ones) and school
  // ownership columns used by deployments without a declared foreign key.
  const references = await client.query(`
    SELECT DISTINCT n.nspname AS schema, t.relname AS name, format('%I.%I', n.nspname, t.relname) AS relation, quote_ident(a.attname) AS column_name
    FROM pg_class t
    JOIN pg_namespace n ON n.oid=t.relnamespace
    JOIN pg_attribute a ON a.attrelid=t.oid
    WHERE t.relkind IN ('r','p') AND a.attnum>0 AND NOT a.attisdropped
      AND t.oid <> 'elms.sessions'::regclass
      AND (EXISTS (SELECT 1 FROM pg_constraint fk WHERE fk.contype='f'
           AND fk.conrelid=t.oid AND fk.confrelid='elms.users'::regclass AND a.attnum=ANY(fk.conkey))
        OR (n.nspname='elms' AND a.attname=ANY($1::text[])))
  `, [['actor_id','adviser_id','author_id','created_by','grader_id','moderated_by',
    'owner_id','parent_id','previous_grader_id','published_by','recipient_id','requested_by',
    'sender_id','student_id','teacher_id','updated_by','user_id']]);
  const tables = new Map();
  for (const row of references.rows) {
    if (!tables.has(row.relation)) tables.set(row.relation, {key:row.schema === 'elms' ? row.name : row.relation, columns:[]});
    tables.get(row.relation).columns.push(row.column_name);
  }
  if (!tables.size) return [];
  const params = [id];
  const counts = [];
  for (const [relation,table] of tables) {
    params.push(table.key);
    const matches = table.columns.map(col => col + '::text=$1').join(' OR ');
    counts.push(`SELECT $${params.length}::text AS kind, count(*)::int AS count FROM ${relation} WHERE ${matches} HAVING count(*)>0`);
  }
  const links = (await client.query(counts.join(' UNION ALL ')+' ORDER BY kind', params)).rows;
  const family = links.find(item => item.kind === 'parent_students');
  if (family) {
    family.parents = (await client.query(`
      SELECT DISTINCT p.id,p.name,p.username FROM elms.parent_students link
      JOIN elms.users p ON p.id=link.parent_id WHERE link.student_id=$1 OR link.parent_id=$1 ORDER BY p.name,p.id
    `,[id])).rows;
  }
  const enrollment = links.find(item => item.kind === 'enrollments');
  if (enrollment) {
    enrollment.examples = (await client.query(`
      SELECT concat_ws(' · ',y.name,s.name,en.status) AS label
      FROM elms.enrollments en LEFT JOIN elms.sections s ON s.id=en.section_id
      LEFT JOIN elms.school_years y ON y.id=en.year_id WHERE en.student_id=$1
      ORDER BY y.name DESC,s.name LIMIT 5
    `,[id])).rows.map(r => r.label);
  }
  return links;
}
