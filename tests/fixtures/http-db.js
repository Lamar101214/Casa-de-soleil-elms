import EmbeddedPostgres from 'embedded-postgres';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

export async function schoolDatabase(t) {
  const probe = createServer();
  await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve));
  const port = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  const directory = await mkdtemp(join(tmpdir(), 'casa-http-'));
  const password = randomUUID();
  const db = new EmbeddedPostgres({
    databaseDir: directory, port, user: 'qa', password, persistent: false,
    postgresFlags: ['-c', 'listen_addresses=127.0.0.1','-c','unix_socket_directories='],
    onLog() {}, onError: console.error
  });
  let pool;
  let started = false;
  t.after(async () => {
    try { await pool?.end(); } finally {
      if (started) await db.stop();
      await rm(directory, {recursive:true, force:true});
    }
  });
  await db.initialise();
  await db.start();
  started = true;
  Object.assign(process.env, {PGHOST:'127.0.0.1', PGPORT:String(port),
    PGUSER:'qa', PGPASSWORD:password, PGDATABASE:'postgres', PGSSLROOTCERT:''});
  ({pool} = await import('../../server/database.js'));
  pool.options.ssl = false; // This disposable loopback database has no TLS listener.
  const {hashPassword} = await import('../../server/account-actions.js');
  await pool.query(await readFile(new URL('./http-school.sql', import.meta.url), 'utf8'));
  const hash = await hashPassword(password);
  for (const id of ['admin','teacher','parent','student','other']) {
    await pool.query('INSERT INTO elms.users(id,username,name,role,password_hash) VALUES($1,$1,$1,$2,$3)',
      [id, id === 'other' ? 'student' : id, hash]);
  }
  const {createApp} = await import('../../server/index.js');
  const origin = 'http://localhost:3000';
  return {pool, password, origin, createApp: () => createApp({production:false, appOrigin:origin})};
}
