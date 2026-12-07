import { accountLinks } from './account-actions.js';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBackup } from './backup.js';

import { downloadMaterialFile } from './material-actions.js';

import {
  runAction,
  supportedActions
} from './actions.js';

import {
  login,
  getSession,
  verifyCsrf,
  logout,
  sessionCookie,
  expiredSessionCookie
} from './auth.js';

import { loadState } from './repository.js';
import { pool, closeDatabase } from './database.js';

const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..'
);

const dist = path.join(root, 'dist');

function fail(message, status) {
  const error = new Error(message);
  error.status = status;
  throw error;
}

function json(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });

  res.end(JSON.stringify(data));
}

async function readBody(req) {
  const chunks = [];
  let size = 0;

  for await (const chunk of req) {
    size += chunk.length;

    if (size > 3_000_000) {
      fail('Request too large.', 413);
    }

    chunks.push(chunk);
  }

  let value;

  try {
    value = JSON.parse(
      Buffer.concat(chunks).toString('utf8') || '{}'
    );
  } catch {
    fail('Invalid JSON.', 400);
  }

  if (
    value === null ||
    typeof value !== 'object' ||
    Array.isArray(value)
  ) {
    fail('Request body must be a JSON object.', 400);
  }

  return value;
}

function requestToken(req) {
  return (req.headers.cookie || '').match(
    /(?:^|;\s*)casa_session=([a-f0-9]{64})(?:;|$)/
  )?.[1];
}

function requirePost(req) {
  if (req.method !== 'POST') {
    fail('Method not allowed.', 405);
  }
}

function secureHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');

  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; " +
    "img-src 'self' blob: data:; " +
    "style-src 'self' 'unsafe-inline'; " +
    "script-src 'self'; " +
    "font-src 'self'; " +
    "connect-src 'self'; " +
    "object-src 'none'; " +
    "base-uri 'self'; " +
    "frame-ancestors 'self'"
  );
}

function serveStatic(req, res, pathname) {
  if (!['GET', 'HEAD'].includes(req.method)) {
    fail('Method not allowed.', 405);
  }

  let decoded;

  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    fail('Invalid URL.', 400);
  }

  if (
    decoded.includes('\0') ||
    decoded.includes('\\') ||
    decoded.split('/').some(part => part.startsWith('.'))
  ) {
    fail('Not found.', 404);
  }

  const relativeName = decoded === '/'
    ? 'index.html'
    : decoded.slice(1);

  const target = path.resolve(dist, relativeName);

  if (!target.startsWith(dist + path.sep)) {
    fail('Not found.', 404);
  }

  let stat;

  try {
    stat = fs.statSync(target);
  } catch {
    fail('Not found.', 404);
  }

  if (!stat.isFile()) {
    fail('Not found.', 404);
  }

  // Do not let a symlink expose files outside dist.
  const realTarget = fs.realpathSync(target);
  const realDist = fs.realpathSync(dist);

  if (!realTarget.startsWith(realDist + path.sep)) {
    fail('Not found.', 404);
  }

  const types = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.ico': 'image/x-icon',
    '.ttf': 'font/ttf',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2'
  };

  const contentType = types[path.extname(target).toLowerCase()];

  if (!contentType) {
    fail('Not found.', 404);
  }

  res.setHeader('Content-Type', contentType);
  res.setHeader('Cache-Control', 'no-cache');

  if (req.method === 'HEAD') {
    res.end();
    return;
  }

  const stream = fs.createReadStream(realTarget);

  stream.on('error', () => {
    if (!res.headersSent) {
      json(res, 500, { error: 'Unable to load this file.' });
    } else {
      res.destroy();
    }
  });

  stream.pipe(res);
}

export function createApp({
  production = process.env.NODE_ENV === 'production',
  appOrigin = process.env.APP_ORIGIN
} = {}) {
  const allowedOrigin = new URL(
    appOrigin || 'http://localhost:3000'
  ).origin;

  if (production && !allowedOrigin.startsWith('https://')) {
    throw new Error(
      'Production requires an HTTPS APP_ORIGIN.'
    );
  }

  const server = http.createServer(async (req, res) => {
    secureHeaders(res);

    try {
      const url = new URL(req.url, allowedOrigin);

      if (!url.pathname.startsWith('/api/')) {
        serveStatic(req, res, url.pathname);
        return;
      }

      // Browsers send Origin for these same-origin POST requests.
      if (req.method === 'POST') {
        if (req.headers.origin !== allowedOrigin) {
          fail(
            'Origin rejected. Open the app using its configured address.',
            403
          );
        }
      }

      if (
        url.pathname === '/api/health' &&
        req.method === 'GET'
      ) {
        // Identifies this as the real backend even if its database
        // temporarily becomes unavailable.
        json(res, 200, {
          service: 'casa-elms',
          storage: 'postgres',
          readOnly: false,
          supportedActions
        });
        return;
      }

      if (
        url.pathname === '/api/ready' &&
        req.method === 'GET'
      ) {
        try {
          await pool.query('SELECT 1');
          json(res, 200, { ready: true });
        } catch {
          json(res, 503, { ready: false });
        }
        return;
      }

      if (url.pathname === '/api/login') {
        requirePost(req);

        const payload = await readBody(req);

        const session = await login({
          username: payload.username,
          password: payload.password,
          newPassword: payload.newPassword,
          role: payload.role,

          // Do not trust arbitrary forwarded IP headers.
          // Hosting proxy configuration will be addressed before deployment.
          address: req.socket.remoteAddress
        });

        let state;

        try {
          state = await loadState(session.user.id);
        } catch (error) {
          await logout(session.token).catch(() => {});
          throw error;
        }

        res.setHeader(
          'Set-Cookie',
          sessionCookie(session.token, production)
        );

        json(res, 200, {
          csrf: session.csrf,
          state: {
            ...state,
            readOnly: false,
            supportedActions
          }

        });
        return;
      }

      const token = requestToken(req);
      const session = await getSession(token);
      if (url.pathname === '/api/account-links' && req.method === 'GET') {
        const links = await accountLinks(pool, session.user, url.searchParams.get('id'));
        json(res, 200, {links});
        return;
      }

            if (
        url.pathname === '/api/material-file' &&
        req.method === 'GET'
      ) {
        const requestedPath = url.searchParams.get('path');

        if (
          !requestedPath ||
          requestedPath.length > 300
        ) {
          fail('Invalid file request.', 400);
        }

        const state = await loadState(session.user.id);

        const { file, bytes } = await downloadMaterialFile(
          state,
          requestedPath
        );

        const encodedName = encodeURIComponent(file.name)
          .replace(
            /['()*]/g,
            character =>
              '%' + character.charCodeAt(0).toString(16)
          );

        res.writeHead(200, {
          'Content-Type': 'application/octet-stream',
          'Content-Length': bytes.length,
          'Content-Disposition':
            `attachment; filename="attachment"; filename*=UTF-8''${encodedName}`,
          'Cache-Control': 'private, no-store'
        });

        res.end(bytes);
        return;
      }

      if (
        url.pathname === '/api/state' &&
        req.method === 'GET'
      ) {
        const state = await loadState(session.user.id);

        json(res, 200, {
          csrf: session.csrf,
          state: {
            ...state,
           readOnly: false,
          supportedActions
          }

        });
        return;
      }

      requirePost(req);
      verifyCsrf(session, req.headers['x-csrf-token']);

      if (url.pathname === '/api/logout') {
        await logout(token);

        res.setHeader(
          'Set-Cookie',
          expiredSessionCookie(production)
        );

        json(res, 200, { ok: true });
        return;
      }

      if (url.pathname === '/api/action') {
  const { action, payload = {} } = await readBody(req);

  const result = await runAction(
    session.user.id,
    action,
    payload
  );

  let state;

  try {
    state = await loadState(session.user.id);
  } catch {
    // The transaction already committed. Do not suggest repeating it.
    fail(
      'Your change was saved, but the refreshed dashboard could not be loaded. Refresh the page before trying again.',
      503
    );
  }

  json(res, 200, {
    id: result.id,
    state: {
      ...state,
      readOnly: false,
      supportedActions
    }
  });

  return;
}

        if (url.pathname === '/api/backup') {
        if (session.user.role !== 'admin') {
          fail('Administrator access required.', 403);
        }

        const archive = await createBackup(
          session.user.id
        );

        json(res, 200, archive);
        return;
      }

      fail('Not found.', 404);
    } catch (error) {
      if (res.headersSent) {
        res.destroy();
        return;
      }

      const status = Number.isInteger(error.status)
        ? error.status
        : 500;

      json(res, status, {
        ...(error.accountLinks ? {accountLinks:error.accountLinks} : {}),
        error: error.status
          ? error.message
          : 'Server error. Please try again.'
      });

      if (!error.status) {
        console.error(
              'Request failed:',
              error.stack || error.message
          );
      }
    }
  });

  server.requestTimeout = 30000;
  server.headersTimeout = 15000;

  return server;
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const port = Number(process.env.PORT || 3000);
  const host = process.env.HOST || '127.0.0.1';

  const app = createApp({
    appOrigin:
      process.env.APP_ORIGIN || `http://localhost:${port}`
  });

app.listen(port, host, () => {
  console.log(
    `Casa De Soleil: ${
      process.env.APP_ORIGIN || `http://localhost:${port}`
    }`
  );

  console.log('PostgreSQL mode enabled.');
});

  const shutdown = () => {
    app.close(async () => {
      await closeDatabase();
      process.exit(0);
    });
  };

  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}