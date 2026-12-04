# Academic setup and curriculum guide

This revision updates the real modular web project and its Node API. The published preview remains a separate browser-local demo. Run `npm start` for shared, persistent school records and server-enforced permissions.

## School administrator

1. Create teacher and student accounts in **All accounts**. A new student has no learning access until enrollment is confirmed. Link parent accounts to their children.
2. Open **Academic setup**. Create the school year, choose the current quarter (1–4), and mark the year active. Only one school year is active at a time.
3. Add the grade levels your school offers. Create subject offerings separately for each school year and grade. Grade 4 English and Grade 5 English are different offerings, even though they share a name.
4. Create sections under the correct year and grade. Select an adviser and room. Existing sections cannot move to a different year or grade.
5. Under **Subject teaching assignments**, assign a teacher, weekly days, time and room to each section/subject pair. The adviser is separate from these teaching assignments.
6. Open **Enrollment**. Select a student and section, check the subjects, and save as Confirmed. Draft or withdrawn enrollment grants no academic access. There can be one non-withdrawn enrollment per student per school year.
7. Open **Curriculum library → Add material**. Select the subject offering and quarter. Add a lesson, activity/performance task, or online quiz. Lessons accept PDF or text; activities accept instructions, an optional rubric and a PDF/image/TXT attachment. Every attachment has a 2 MB limit.
8. For quizzes, add multiple-choice or True/False questions and select the correct option number. Scores are calculated by the server, not accepted from the student's request. Questions are equally weighted within the configured maximum score.
9. Save a draft, preview it, then Publish. You may select several drafts and use Publish selected drafts.
10. Published lessons across all four quarters become available to enrolled learners, linked parents through their authorized records, and assigned teachers. Activities and quizzes go to teachers first. The parent portal focuses on progress and feedback rather than a separate lesson-library page.

## Teacher

1. Open **Activity releases** to see the admin-published activities for your assigned subjects and grades.
2. Select **Release to class**, choose the section, and set opening and due times. An optional closing time limits late submissions. All date fields use the browser's local time and are saved as UTC instants.
3. For quizzes, set attempts (1–5) and minutes per attempt (1–180). Highest completed attempt counts. Closing time and a no-late deadline can shorten the attempt window. Expired attempts are consumed and cannot be submitted.
4. Students see an activity only after opening time. Students in another section or grade cannot access it. Publish a separate release to each section to teach at different speeds.
5. Open **Gradebook** to choose the subject and quarter, review submitted files/text, and publish scores and feedback. Admins can also select historical school years. Graded written submissions cannot be replaced by students.
6. Once an activity is started or submitted, its release cannot be rescheduled or withdrawn. Create a new master revision and a new release when a replacement activity is needed.

## Student and parent

- Students use one dashboard layout populated by confirmed school-year enrollment. The banner shows their section, year and current quarter.
- My subjects lists their subject teachers and schedules. Learning library groups published lessons into four quarters.
- Assignments contains only opened releases for their enrolled section and subjects. A quiz starts a server-tracked timed attempt; closing the dialog does not pause it.
- Students submit written work/files and view their own grades. Parents see only linked children's work and feedback, and can contact assigned teachers.

## Revisions, archiving and promotion

Published materials are immutable. **Revise** creates an editable draft. Publishing the revision archives its predecessor. Existing releases retain the original material snapshot, rubric, questions and scoring maximum; submissions and grades remain tied to that release. Archiving a master does not delete its releases.

For a new school year, create new offerings, sections, teacher assignments and enrollment records. Do not rename an old section into a new grade. Activate the new year when ready. Historical enrollment, submissions and grades remain stored; admins can review past-year grades and export records. Curriculum carry-forward is manual in this release.

## Migration and operation

The first load upgrades older records to the academic schema. Legacy class names supply the initial grade number, existing subjects become grade-specific offerings, existing lessons become quarter-1 masters, and existing assignments become already-published releases with their original IDs. Existing submissions, grades and parent links remain. Initial migrated year is **2026–2027**; review these inferred placements and quarters before real use.

The Node server writes `data/school.json.before-academics.bak` before upgrading an existing old-format data file, once. Preserve it along with regular administrator exports. Migration is idempotent. No live production data was imported as part of this revision.

For a clean production instance, use a fresh data directory, `NODE_ENV=production`, and `ADMIN_PASSWORD` (12+ characters), with HTTPS. This starts with only the administrator and empty academic records. Running the static demo alone does not enforce secure permissions; all sample data is in that browser.

Persistence remains the existing atomic JSON store, with attachments embedded in records. This version supports a single Node process on a persistent disk; it does not provision Supabase, relational cloud storage or private object storage. Those deployment changes remain separate infrastructure work. No payment/billing system, live video, proctoring or automated malware scanner is added.

## Main files for manual revisions

- `dist/js/shared/school.js`: migration, academic entities, authorization, release snapshots, quiz scoring and timing.
- `dist/js/shared/domain.js`: scoped state projection, shared workflows, grades.
- `dist/js/views/school.js`: academic setup, enrollment, curriculum, release and quiz forms.
- `dist/js/views/academic.js`: assignment and grade displays.
- `dist/js/app.js`: route and interaction wiring.
- `src/redesign.css`: responsive academic styles; run `npm run build` after CSS changes.
- `server/index.js`: authenticated API, migration backup and persistent storage.

Demo comparison: username `student` is Grade 4; `student5demo` is Grade 5. Both use the public sample password `SoleilDemo!2026`. The demo login includes a Grade 5 shortcut. Existing browser samples receive these additional examples without resetting other records.
