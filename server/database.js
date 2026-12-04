import dotenv from 'dotenv';
import pg from 'pg';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

dotenv.config({
  path: fileURLToPath(new URL('../.env', import.meta.url))
});

const { Pool } = pg;

const required = [
  'PGHOST',
  'PGDATABASE',
  'PGUSER',
  'PGPASSWORD'
];

for (const name of required) {
  if (!process.env[name]) {
    throw new Error(`Missing database setting: ${name}`);
  }
}

const port = Number(process.env.PGPORT || 5432);

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PGPORT must be a valid port number.');
}

// Optional CA certificate downloaded from your Supabase project.
// Certificate verification remains enabled.
const ssl = {
  rejectUnauthorized: true
};

if (process.env.PGSSLROOTCERT) {
  ssl.ca = fs.readFileSync(
    process.env.PGSSLROOTCERT,
    'utf8'
  );
}

export const pool = new Pool({
  host: process.env.PGHOST,
  port,
  database: process.env.PGDATABASE,
  user: process.env.PGUSER,
  password: process.env.PGPASSWORD,

  ssl,

  max: 5,
  connectionTimeoutMillis: 10000,
  idleTimeoutMillis: 30000,

  application_name: 'casa-de-soleil-elms'
});

pool.on('error', error => {
  // Avoid logging connection settings or passwords.
  console.error(
    'Idle database connection failed:',
    error.code || 'UNKNOWN'
  );
});

export async function closeDatabase() {
  await pool.end();
}