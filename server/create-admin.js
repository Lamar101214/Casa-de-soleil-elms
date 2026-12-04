import {
  randomUUID,
  randomBytes,
  scrypt
} from 'node:crypto';

import { promisify } from 'node:util';

import {
  pool,
  closeDatabase
} from './database.js';

const scryptAsync = promisify(scrypt);

async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const key = await scryptAsync(password, salt, 64);

  // Matches the password format used by your existing Node server.
  return `${salt}:${key.toString('hex')}`;
}

async function createAdministrator() {
  const username = String(
    process.env.BOOTSTRAP_ADMIN_USERNAME || ''
  ).trim().toLowerCase();

  const name = String(
    process.env.BOOTSTRAP_ADMIN_NAME || ''
  ).trim();

  // Do not trim passwords: spaces may be intentional.
  const password = process.env.BOOTSTRAP_ADMIN_PASSWORD || '';


  if (!/^[a-z0-9._-]{3,80}$/.test(username)) {
    throw new Error(
      'Administrator username must contain 3–80 characters: ' +
      'letters, numbers, periods, underscores, or hyphens.'
    );
  }

  if (!name || name.length > 200) {
    throw new Error(
      'Administrator name must contain 1–200 characters.'
    );
  }

  if (
    password.length < 12 ||
    password.length > 256 ||
    password === 'REPLACE_WITH_A_NEW_STRONG_PASSWORD'
  ) {
    throw new Error(
      'Set a new administrator password containing 12–256 characters.'
    );
  }

  const passwordHash = await hashPassword(password);
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // Serialize this one-time bootstrap operation.
    await client.query(
      'SELECT pg_advisory_xact_lock($1, $2)',
      [20261203, 1]
    );

    const existingAdmin = await client.query(`
      SELECT id
      FROM elms.users
      WHERE role = 'admin'
      LIMIT 1
    `);

    if (existingAdmin.rowCount > 0) {
      await client.query('ROLLBACK');

      console.log(
        'An administrator already exists. No account was changed.'
      );

      console.log(
        'This script does not reset passwords or create additional administrators.'
      );

      return;
    }

    const existingUsername = await client.query(
      `
        SELECT id
        FROM elms.users
        WHERE LOWER(username) = $1
        LIMIT 1
      `,
      [username]
    );

    if (existingUsername.rowCount > 0) {
      throw new Error(
        'That username is already in use. Choose another administrator username.'
      );
    }

    const userId = randomUUID();

    await client.query(
      `
        INSERT INTO elms.users (
          id,
          username,
          name,
          role,
          active,
          password_hash
        )
        VALUES ($1, $2, $3, 'admin', TRUE, $4)
      `,
      [userId, username, name, passwordHash]
    );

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
        userId,
        name,
        'system.admin.bootstrap',
        userId,
        JSON.stringify({
          method: 'local-setup-script'
        })
      ]
    );

    await client.query('COMMIT');

    console.log('Administrator created successfully.');
    console.log(`Username: ${username}`);
    console.log('Role: admin');
    console.log('The password was stored as a salted hash.');
    console.log('No demo accounts or school records were imported.');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

try {
  await createAdministrator();
} catch (error) {
  if (error.code) {
    console.error(
      'Administrator setup failed. Database error code:',
      error.code
    );
  } else {
    console.error('Administrator setup failed:', error.message);
  }

  process.exitCode = 1;
} finally {
  await closeDatabase();
}