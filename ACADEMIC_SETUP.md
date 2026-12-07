# Academic setup and curriculum guide

Run the Node service for shared PostgreSQL records and authenticated school accounts.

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

## Operation

Use the server configuration in README.md. Sample records used by automated tests live under tests/fixtures/.

## Main files for manual revisions

- `dist/js/shared/school.js`: migration, academic entities, authorization, release snapshots, quiz scoring and timing.
- `dist/js/shared/domain.js`: scoped state projection, shared workflows, grades.
- `dist/js/views/school.js`: academic setup, enrollment, curriculum, release and quiz forms.
- `dist/js/views/academic.js`: assignment and grade displays.
- `dist/js/app.js`: route and interaction wiring.
- `src/redesign.css`: responsive academic styles; run `npm run build` after CSS changes.
- `server/index.js`: authenticated HTTP API.
