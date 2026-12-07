import {
  randomBytes,
  createHash,
  scrypt,
  timingSafeEqual
} from 'node:crypto';

import { promisify } from 'node:util';
import { hashPassword } from './account-actions.js';
import { pool } from './database.js';

const scryptAsync = promisify(scrypt);

const SESSION_SECONDS = 8 * 60 * 60;
const LOGIN_LIMIT = 15;
const LOGIN_WINDOW_SECONDS = 15 * 60;

const roles = new Set([
  'admin',
  'teacher',
  'student',
  'parent'
]);

function fail(message, status) {
  const error = new Error(message);
  error.status = status;
  throw error;
}

function digest(value) {
  return createHash('sha256')
    .update(value)
    .digest('hex');
}

function publicUser(row) {
  return {
    id: row.id,
    username: row.username,
    name: row.name,
    role: row.role,
    active: row.active,
    email: row.email || ''
  };
}

// Used when an account doesn't exist so password checking
// still performs an expensive hash operation.
const dummySalt = randomBytes(16).toString('hex');

async function verifyPassword(password, storedHash) {
  const parts = String(storedHash || '').split(':');

  const validHash =
    parts.length === 2 &&
    /^[a-f0-9]{32}$/i.test(parts[0]) &&
    /^[a-f0-9]{128}$/i.test(parts[1]);

  const salt = validHash ? parts[0] : dummySalt;

  const actual = await scryptAsync(password, salt, 64);

  const expected = validHash
    ? Buffer.from(parts[1], 'hex')
    : Buffer.alloc(64);

  const matches = timingSafeEqual(actual, expected);

  return validHash && matches;
}

// Atomically reserves a login attempt.
// Failed attempts persist across server restarts.
async function reserveLoginAttempt(address) {
  const key = digest(`login-ip:${address || 'unknown'}`);

  const result = await pool.query(
    `
      INSERT INTO elms.login_attempts AS current (
        key_hash,
        attempt_count,
        window_ends_at
      )
      VALUES (
        $1,
        1,
        NOW() + ($2::integer * INTERVAL '1 second')
      )
      ON CONFLICT (key_hash)
      DO UPDATE SET
        attempt_count = CASE
          WHEN current.window_ends_at <= NOW()
            THEN 1
          ELSE current.attempt_count + 1
        END,
        window_ends_at = CASE
          WHEN current.window_ends_at <= NOW()
            THEN EXCLUDED.window_ends_at
          ELSE current.window_ends_at
        END
      WHERE
        current.window_ends_at <= NOW()
        OR current.attempt_count < $3
      RETURNING key_hash
    `,
    [key, LOGIN_WINDOW_SECONDS, LOGIN_LIMIT]
  );

  if (!result.rowCount) {
    fail(
      'Too many login attempts. Try again after 15 minutes.',
      429
    );
  }
}

export async function login({
  username,
  password,
  newPassword,
  role,
  address
}) {
  if (
    typeof username !== 'string' ||
    typeof password !== 'string' ||
    !roles.has(role)
  ) {
    fail('Enter your username, password, and role.', 400);
  }

  const normalizedUsername = username.trim().toLowerCase();

  if (
    !normalizedUsername ||
    normalizedUsername.length > 200 ||
    !password ||
    password.length > 256
  ) {
    fail('Invalid login details.', 400);
  }

  await reserveLoginAttempt(address);

  const result = await pool.query(
    `
      SELECT
        id,
        username,
        name,
        role,
        active,
        email,
        password_hash, must_change_password
      FROM elms.users
      WHERE username = $1 AND deleted_at IS NULL
        AND role = $2
      LIMIT 1
    `,
    [normalizedUsername, role]
  );

  const account = result.rows[0];

  const passwordMatches = await verifyPassword(
    password,
    account?.password_hash
  );

  if (!account?.active || !passwordMatches) {
    fail('Incorrect username, password, or role.', 401);
  }

  if (account.must_change_password) {
    if (!newPassword) fail('Choose your own password to finish signing in.', 428);
    if (typeof newPassword !== 'string' || newPassword.length < 12 || newPassword.length > 256 || newPassword === password) {
      fail('Choose a different password with 12–256 characters.', 400);
    }
    const nextHash = await hashPassword(newPassword);
    const changed = await pool.query(
      'UPDATE elms.users SET password_hash=$1, must_change_password=false WHERE id=$2 AND active AND must_change_password AND password_hash=$3',
      [nextHash, account.id, account.password_hash]
    );
    if (!changed.rowCount) fail('Account changed. Sign in again.', 409);
    account.password_hash = nextHash;
  }
  const token = randomBytes(32).toString('hex');
  const csrf = randomBytes(24).toString('hex');

  // Recheck that the account is still active and its password
  // hasn't changed while the password hash was being verified.
  const inserted = await pool.query(
    `
      INSERT INTO elms.sessions (
        token_hash,
        user_id,
        csrf_token,
        expires_at
      )
      SELECT
        $1,
        id,
        $2,
        NOW() + ($3::integer * INTERVAL '1 second')
      FROM elms.users
      WHERE id = $4
        AND active = TRUE
        AND password_hash = $5
        AND role = $6
      RETURNING expires_at
    `,
    [
      digest(token),
      csrf,
      SESSION_SECONDS,
      account.id,
      account.password_hash,
      role
    ]
  );

  if (!inserted.rowCount) {
    fail('Account changed. Please log in again.', 401);
  }

  return {
    token,
    csrf,
    user: publicUser(account),
    expiresAt: inserted.rows[0].expires_at
  };
}

export async function getSession(token) {
  if (
    typeof token !== 'string' ||
    !/^[a-f0-9]{64}$/.test(token)
  ) {
    fail('Please log in.', 401);
  }

  const result = await pool.query(
    `
      SELECT
        u.id,
        u.username,
        u.name,
        u.role,
        u.active,
        u.email,
        s.csrf_token,
        s.expires_at
      FROM elms.sessions s
      JOIN elms.users u ON u.id = s.user_id
      WHERE s.token_hash = $1
        AND s.expires_at > NOW()
        AND u.active = TRUE
      LIMIT 1
    `,
    [digest(token)]
  );

  const row = result.rows[0];

  if (!row) {
    fail('Your session has expired. Please log in.', 401);
  }

  return {
    csrf: row.csrf_token,
    expiresAt: row.expires_at,
    user: publicUser(row)
  };
}

export function verifyCsrf(session, suppliedToken) {
  if (typeof suppliedToken !== 'string') {
    fail('Invalid session token.', 403);
  }

  const expected = Buffer.from(session.csrf, 'utf8');
  const supplied = Buffer.from(suppliedToken, 'utf8');

  if (
    expected.length !== supplied.length ||
    !timingSafeEqual(expected, supplied)
  ) {
    fail('Invalid session token.', 403);
  }
}

export async function logout(token) {
  if (
    typeof token !== 'string' ||
    !/^[a-f0-9]{64}$/.test(token)
  ) {
    return;
  }

  await pool.query(
    'DELETE FROM elms.sessions WHERE token_hash = $1',
    [digest(token)]
  );
}

export async function revokeUserSessions(userId) {
  await pool.query(
    'DELETE FROM elms.sessions WHERE user_id = $1',
    [userId]
  );
}

export async function cleanExpiredAuthRecords() {
  await pool.query(
    'DELETE FROM elms.sessions WHERE expires_at <= NOW()'
  );

  await pool.query(
    'DELETE FROM elms.login_attempts WHERE window_ends_at <= NOW()'
  );
}

export function sessionCookie(token, production = false) {
  return [
    `casa_session=${token}`,
    'HttpOnly',
    'SameSite=Strict',
    'Path=/',
    `Max-Age=${SESSION_SECONDS}`,
    ...(production ? ['Secure'] : [])
  ].join('; ');
}

export function expiredSessionCookie(production = false) {
  return [
    'casa_session=',
    'HttpOnly',
    'SameSite=Strict',
    'Path=/',
    'Max-Age=0',
    ...(production ? ['Secure'] : [])
  ].join('; ');
}