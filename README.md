# Casa De Soleil Child Development Center — Web eLMS

Responsive HTML5, compiled Tailwind CSS and modular Vanilla JavaScript. The original version used this Figma reference: https://www.figma.com/design/raDAFj9pTXlm9QQnaQmsVh/CasaDeSoleil

## Redesigned edition — December 2026

The main project now uses an original burgundy, muted gold and cream interface, authorized as a redesign of the original Figma implementation. The original school crest and assets remain, while navigation, typography, spacing, cards and dashboards have been rebuilt.

All four roles open on a tailored dashboard. Admins get the school overview, searchable account directory with side-panel editing, teacher cards, moderation, CSV reports, print summary, and a JSON backup export. Teachers get a review queue and side-by-side grading. Students get next activities and unfinished lessons; parents get linked-child progress and feedback. Existing server RBAC and academic rules are preserved.

The browser uses the Node API for all four roles. School records are stored in PostgreSQL.

## Academic revision — December 2, 2026

Start with [ACADEMIC_SETUP.md](ACADEMIC_SETUP.md) for the full setup order and migration notes. Admins now own the curriculum by school year, grade, subject and quarter; teachers release versioned activities to their own sections. Confirmed enrollment drives student content. Includes four-quarter lessons, PDF uploads, timed MCQ/True-False quizzes, quarterly grade views, configurable category weights, and preserved enrollment history. Existing older records migrate automatically.

## Run on your computer

Use Node.js 20 or later. Configure an initialized school database with PGHOST, PGDATABASE, PGUSER and PGPASSWORD. Configure the private attachment bucket with SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY on the server. Start the project with:

```sh
npm ci
npm start
```

Open http://localhost:3000 and sign in with a school account. Serve the frontend and API from the same origin.

## Implemented portals

- Students: dashboard, subjects, expandable lessons, completion tracking, deadline/status tables, written/file submissions, grading feedback, assigned-teacher messages, calendar and announcements.
- Teachers: dashboard and task list, class schedules, attendance recording, admin-published learning materials, per-section activity releases, timed quizzes, submission review, weighted grades, feedback, class announcements/events, assigned family/student communication.
- Parents: linked-child grades and work, feedback, class/school calendar, announcements, assigned-teacher communication. No parent-to-parent or student-peer messaging.
- Admins: teacher directory, all account creation/editing/deactivation/password resets, parent-child linking, academic years, grades, subject offerings, sections, subject teaching assignments, enrollment, curriculum upload/publication/revision, school-wide announcements/events, teacher messaging, message moderation and activity log.

All core tools are visible in the role-specific sidebar. The profile menu contains My Profile, Calendar and Sign Out. On phones, use the menu button to open navigation.

Uploads accept PDF, PNG, JPG and TXT up to 2 MB. Uploaded bytes are stored with records, downloaded as attachments, and are never rendered as executable HTML. Graded submissions cannot be replaced. Assignments with submissions cannot be edited or deleted. Initial grade weights are Written 30%, Exam 20%, Performance 50%; admins can change them under Academic setup. Overall remains blank until each nonzero-weight category has graded work. Grades are filtered by quarter and school year. Confirm grading policy with the school before real use.

Server clients refresh changes every 15 seconds while idle, and immediately after their own actions. This is polling, not WebSocket streaming.

## Clean first production setup

On Render, set NODE_ENV=production and APP_ORIGIN to the public HTTPS origin. For initial administrator provisioning, use server/create-admin.js with BOOTSTRAP_ADMIN_USERNAME, BOOTSTRAP_ADMIN_NAME and BOOTSTRAP_ADMIN_PASSWORD. Keep database and storage credentials in server-side environment settings.

School email/phone, actual rosters, school-approved lesson resources, automated account recovery, malware scanning, backup scheduling, and managed database provisioning are not configured. Messages support manual administrator moderation, not automatic content classification. No native iOS/Android code or external messaging integrations are included.

## Project layout

- `dist/index.html` — semantic app entry.
- `dist/js/app.js` — navigation, modal forms and interactive orchestration.
- `dist/js/api.js` — same-origin school API client.
- `dist/js/shared/domain.js` — validation, access policies, data projection, grade calculation.
- `dist/js/shared/school.js` — academic migration, enrollment permissions, curriculum versions, class releases and quiz attempts.
- `dist/js/views/school.js` — academic views and form controller.
- `tests/fixtures/seed.js` — fictional sample data.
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

Administrator downloads contain sensitive school data. Store exports securely. The in-app export excludes attendance and is not a full recovery backup. Use your PostgreSQL and private storage backup procedures for recovery.

## Validation

Run `npm test` for domain, UI-rendering, and HTTP workflow tests. Coverage includes grade separation, subject-teacher permissions, drafts and unreleased answer-key protection, enrollment confirmation, promotion/history, release timing and locking, immutable curriculum revisions, quiz scoring/time/attempt limits, persistence across a server restart, CSRF, backups and existing family communication controls. Browser checks cover the curriculum editor, publishing, class scheduling and student flows. Automated backups and cloud database provisioning are not included.
