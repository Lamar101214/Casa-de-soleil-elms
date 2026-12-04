# Casa De Soleil Child Development Center — Web eLMS

Responsive HTML5, compiled Tailwind CSS and modular Vanilla JavaScript. The original version used this Figma reference: https://www.figma.com/design/raDAFj9pTXlm9QQnaQmsVh/CasaDeSoleil

## Redesigned edition — December 2026

The main project now uses an original burgundy, muted gold and cream interface, authorized as a redesign of the original Figma implementation. The original school crest and assets remain, while navigation, typography, spacing, cards and dashboards have been rebuilt. The separate offline HTML is unchanged.

All four roles open on a tailored dashboard. Admins get the school overview, searchable account directory with side-panel editing, teacher cards, moderation, CSV reports, print summary, and a JSON backup export. Teachers get a review queue and side-by-side grading. Students get next activities and unfinished lessons; parents get linked-child progress and feedback. Existing server RBAC and academic rules are preserved.

The hosted Site is still a browser-local demo. Run this project with Node to use the real authenticated server and persistent school records. This redesign does not migrate storage to a hosted database.

## Academic revision — December 2, 2026

Start with [ACADEMIC_SETUP.md](ACADEMIC_SETUP.md) for the full setup order and migration notes. Admins now own the curriculum by school year, grade, subject and quarter; teachers release versioned activities to their own sections. Confirmed enrollment drives student content. Includes four-quarter lessons, PDF uploads, timed MCQ/True-False quizzes, quarterly grade views, configurable category weights, and preserved enrollment history. Existing older records migrate automatically.

## Run on your computer

Install Node.js 20 or later. Extract the project, open its folder in VS Code, then run:

```sh
npm install
npm start
```

Open http://localhost:3000. The compiled frontend is included, so `node server/index.js` also works without installing build dependencies. Do not open index.html by double-clicking: JavaScript modules require an HTTP server.

For sample data, select the matching role and use:

| Portal | Username | Password |
| --- | --- | --- |
| Grade 4 student | student | SoleilDemo!2026 |
| Grade 5 student | student5demo | SoleilDemo!2026 |
| Teacher | teacher | SoleilDemo!2026 |
| Parent | parent | SoleilDemo!2026 |
| Admin | admin | SoleilDemo!2026 |

The server's first non-production start creates sample records in `data/school.json`. Server sessions are in memory and expire after eight hours; restarting the server signs users out. School records persist across restarts. Keep the data directory outside the web root and back it up.

## Two execution modes

- **Hosted/static demo:** serve `dist/`. When `/api/health` is unavailable, the frontend uses sample records in browser localStorage. Demo sign-in is a UI simulation. Do not enter real student data. Different devices do not share this state. Same-browser tabs refresh via storage events.
- **Local/server application:** `npm start` serves the frontend and real APIs together. Passwords are hashed with scrypt; HttpOnly SameSite cookies establish sessions; CSRF tokens and origin checks protect mutations; every read and write enforces role/class/parent-link permissions on the server. It uses an atomic JSON file store suitable for a small single-process local/hybrid deployment. It is not a clustered or serverless database implementation.

## Implemented portals

- Students: dashboard, subjects, expandable lessons, completion tracking, deadline/status tables, written/file submissions, grading feedback, assigned-teacher messages, calendar and announcements.
- Teachers: dashboard and task list, class schedules, attendance recording, admin-published learning materials, per-section activity releases, timed quizzes, submission review, weighted grades, feedback, class announcements/events, assigned family/student communication.
- Parents: linked-child grades and work, feedback, class/school calendar, announcements, assigned-teacher communication. No parent-to-parent or student-peer messaging.
- Admins: teacher directory, all account creation/editing/deactivation/password resets, parent-child linking, academic years, grades, subject offerings, sections, subject teaching assignments, enrollment, curriculum upload/publication/revision, school-wide announcements/events, teacher messaging, message moderation and activity log.

All core tools are visible in the role-specific sidebar. The profile menu contains My Profile, Calendar and Sign Out. On phones, use the menu button to open navigation.

Uploads accept PDF, PNG, JPG and TXT up to 2 MB. Uploaded bytes are stored with records, downloaded as attachments, and are never rendered as executable HTML. Graded submissions cannot be replaced. Assignments with submissions cannot be edited or deleted. Initial grade weights are Written 30%, Exam 20%, Performance 50%; admins can change them under Academic setup. Overall remains blank until each nonzero-weight category has graded work. Grades are filtered by quarter and school year. Confirm grading policy with the school before real use.

Server clients refresh changes every 15 seconds while idle, and immediately after their own actions. This is polling, not WebSocket streaming.

## Clean first production setup

Use a fresh `data/` directory, set `NODE_ENV=production`, and set `ADMIN_PASSWORD` to a strong password of at least 12 characters before the first launch. This mode starts with only the admin account and empty academic records; it never seeds demo credentials. Existing data is preserved, so switching modes does not replace a demo dataset. Archive the sample data separately before creating a clean instance.

Production cookies require HTTPS. Put the Node server behind an HTTPS reverse proxy preserving the original Host header. It binds to 127.0.0.1 by default; set HOST and PORT for your server environment. Keep ADMIN_PASSWORD in deployment secrets, not source control. Follow Academic setup → accounts → teacher assignments → enrollment → curriculum → teacher releases; see ACADEMIC_SETUP.md. Real cloud operation needs a persistent disk or a database adapter; do not deploy this file store to ephemeral Vercel/Netlify functions.

School email/phone, actual rosters, school-approved lesson resources, automated account recovery, malware scanning, backup scheduling, and managed database provisioning are not configured. Messages support manual administrator moderation, not automatic content classification. No native iOS/Android code or external messaging integrations are included.

## Project layout

- `dist/index.html` — semantic app entry.
- `dist/js/app.js` — navigation, modal forms and interactive orchestration.
- `dist/js/api.js` — server API and isolated demonstration adapter.
- `dist/js/shared/domain.js` — validation, access policies, data projection, grade calculation.
- `dist/js/shared/school.js` — academic migration, enrollment permissions, curriculum versions, class releases and quiz attempts.
- `dist/js/views/school.js` — academic views and form controller.
- `dist/js/shared/seed.js` — fictional sample data.
- `dist/js/views/` — home, dashboard, academic and community views.
- `dist/js/components/ui.js` — shared controls, navigation and calendar.
- `dist/assets/`, `dist/fonts.css` — downloaded Figma assets and local fonts; no temporary URLs used at runtime.
- `src/styles.css` / `tailwind.config.js` — original responsive foundation and Tailwind source.
- `src/redesign.css` — new visual system and responsive overrides; appended by `scripts/append-theme.js` during `npm run build`.
- `dist/js/views/overview.js` — role dashboards, searchable directories, reports, backup view and CSV formatting.
- `dist/js/components/icons.js` — lightweight inline SVG icons.
- `server/index.js` — HTTP, sessions, password hashing, CSRF and durable storage.
- `tests/` — domain authorization and HTTP workflow tests.

```sh
npm run build
npm test
```

## Backups and reports

Admin → Reports exports student, attendance and grading CSV files; formula-like values are escaped. Print Report prints the current summary. Admin → Backup & settings downloads a dated JSON archive. Server export is POST /api/backup and requires an active admin session, CSRF token and a valid origin. It includes the complete school database and password hashes; store the archive securely. Browser demo exports only that browser's sample records. No in-app restore is performed. For server recovery, stop the server, preserve the current data file, validate an archive from your own instance, and restore its `data` object to `data/school.json` before restarting. Never restore untrusted files.

## Validation

Run `npm test` for domain, UI-rendering, and HTTP workflow tests. Coverage includes grade separation, subject-teacher permissions, drafts and unreleased answer-key protection, enrollment confirmation, promotion/history, release timing and locking, immutable curriculum revisions, quiz scoring/time/attempt limits, persistence across a server restart, CSRF, backups and existing family communication controls. Browser checks cover the curriculum editor, publishing, class scheduling and student flows. Automated backups and cloud database provisioning are not included.
