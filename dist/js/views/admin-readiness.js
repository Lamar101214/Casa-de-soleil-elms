import { e, table, empty } from '../components/ui.js';

export function adminReadiness(ctx) {
  const d = ctx.data;

  if (d.user.role !== 'admin') return '';

  const activeYears = d.schoolYears.filter(year => year.active);

  if (activeYears.length !== 1) {
    return `
      <section class="panel school-panel">
        <h3>Academic readiness</h3>
        <p>
          ${activeYears.length === 0
            ? 'No active school year is configured.'
            : 'More than one school year is active. Check your academic setup.'}
        </p>
        <a href="#setup" class="btn primary">Open academic setup</a>
      </section>
    `;
  }

  const year = activeYears[0];
  const sections = d.classes.filter(item => item.yearId === year.id);
  const offerings = d.gradeSubjects.filter(item => item.yearId === year.id);

  const users = new Map(d.users.map(user => [user.id, user]));
  const grades = new Map(d.gradeLevels.map(grade => [grade.id, grade.name]));

  const activeStudents = d.users.filter(user =>
    user.role === 'student' && user.active
  );

  const yearEnrollments = d.enrollments.filter(
    item => item.yearId === year.id
  );

  const publishedMaterials = d.curriculum.filter(item =>
    item.yearId === year.id &&
    item.status === 'published'
  );

  const validTeacher = id => {
    const user = users.get(id);
    return user?.role === 'teacher' && user.active;
  };

  const issues = [];

  const addIssue = (area, detail, route, action) => {
    issues.push([
      e(area),
      e(detail),
      `<a href="#${route}" class="btn small">${e(action)}</a>`
    ]);
  };

  if (
    !Number.isInteger(Number(year.currentQuarter)) ||
    Number(year.currentQuarter) < 1 ||
    Number(year.currentQuarter) > 4
  ) {
    addIssue(
      'School year',
      'The current quarter must be between 1 and 4.',
      'setup',
      'Check school year'
    );
  }

  if (!sections.length) {
    addIssue(
      'Sections',
      'No sections exist for the active school year.',
      'setup',
      'Create sections'
    );
  }

  if (!offerings.length) {
    addIssue(
      'Subjects',
      'No subject offerings exist for the active school year.',
      'setup',
      'Add subjects'
    );
  }

  const sectionRows = sections.map(section => {
    const adviserId = section.adviserId || section.teacherId;
    const adviser = users.get(adviserId);
    const adviserReady = validTeacher(adviserId);

    const sectionSubjects = offerings.filter(
      subject => subject.gradeId === section.gradeId
    );

    if (!adviserReady) {
      addIssue(
        'Adviser',
        `${section.name} needs an active teacher assigned as adviser.`,
        'setup',
        'Assign adviser'
      );
    }

    if (!sectionSubjects.length) {
      addIssue(
        'Subjects',
        `${section.name} has no subject offerings for its grade level.`,
        'setup',
        'Add subjects'
      );
    }

    let assignedCount = 0;

    for (const subject of sectionSubjects) {
      const assignments = d.teachingAssignments.filter(item =>
        item.sectionId === section.id &&
        item.subjectId === subject.id
      );

      if (
        assignments.length === 1 &&
        validTeacher(assignments[0].teacherId)
      ) {
        assignedCount += 1;
      } else {
        addIssue(
          'Subject teacher',
          assignments.length > 1
            ? `${section.name} · ${subject.name} has duplicate teaching assignments.`
            : `${section.name} · ${subject.name} needs an active subject teacher.`,
          'setup',
          'Check assignment'
        );
      }
    }

    const confirmedIds = new Set(
      yearEnrollments
        .filter(item =>
          item.sectionId === section.id &&
          item.status === 'confirmed' &&
          users.get(item.studentId)?.role === 'student' &&
          users.get(item.studentId)?.active
        )
        .map(item => item.studentId)
    );

    return [
      e(section.name),
      e(grades.get(section.gradeId) || 'Unknown grade'),
      e(adviserReady ? adviser.name : 'Adviser needed'),
      `${assignedCount} / ${sectionSubjects.length}`,
      confirmedIds.size
    ];
  });

  let confirmedStudents = 0;

  for (const student of activeStudents) {
    const confirmed = yearEnrollments.filter(item =>
      item.studentId === student.id &&
      item.status === 'confirmed'
    );

    if (!confirmed.length) {
      const draft = yearEnrollments.some(item =>
        item.studentId === student.id && item.status === 'draft'
      );

      addIssue(
        'Enrollment',
        `${student.name}: ${draft
          ? 'enrollment is still a draft.'
          : 'no confirmed enrollment in the active school year.'}`,
        'enrollment',
        'Review enrollment'
      );

      continue;
    }

    if (confirmed.length > 1) {
      addIssue(
        'Enrollment',
        `${student.name} has multiple confirmed enrollments in this school year.`,
        'enrollment',
        'Review enrollment'
      );

      continue;
    }

    const enrollment = confirmed[0];

    const section = sections.find(
      item => item.id === enrollment.sectionId
    );

    if (!section) {
      addIssue(
        'Enrollment',
        `${student.name}'s confirmed enrollment references an invalid section.`,
        'enrollment',
        'Review enrollment'
      );

      continue;
    }

    const subjectLinks = d.subjectEnrollments.filter(
      item => item.enrollmentId === enrollment.id
    );

    const validLinks = subjectLinks.filter(link =>
      offerings.some(subject =>
        subject.id === link.subjectId &&
        subject.gradeId === section.gradeId
      )
    );

    if (!validLinks.length || validLinks.length !== subjectLinks.length) {
      addIssue(
        'Enrollment subjects',
        `${student.name} has missing or invalid enrolled subjects.`,
        'enrollment',
        'Review subjects'
      );

      continue;
    }

    confirmedStudents += 1;
  }

  let missingLessonQuarters = 0;
  let missingActivityQuarters = 0;

  const coverageRows = offerings.flatMap(subject =>
    [1, 2, 3, 4].map(quarter => {
      const materials = publishedMaterials.filter(item =>
        item.subjectId === subject.id &&
        Number(item.quarter) === quarter
      );

      const lessons = materials.filter(item => item.kind === 'lesson').length;

      const activities = materials.filter(item =>
        ['activity', 'quiz'].includes(item.kind)
      ).length;

      if (!lessons) missingLessonQuarters += 1;
      if (!activities) missingActivityQuarters += 1;

      return [
        e(grades.get(subject.gradeId) || 'Unknown grade'),
        e(subject.name),
        `Quarter ${quarter}`,
        lessons,
        activities,
        lessons && activities
          ? 'Materials present'
          : !lessons && !activities
            ? 'No published materials'
            : !lessons
              ? 'No published lessons'
              : 'No published activities / quizzes'
      ];
    })
  );

  const draftEnrollments = yearEnrollments.filter(
    item => item.status === 'draft'
  ).length;

  return `
    <section class="panel school-panel">
      <div class="toolbar">
        <div>
          <h2>Academic readiness</h2>
          <p class="muted">
            ${e(year.name)} · Current quarter ${e(year.currentQuarter)}
          </p>
        </div>
        <a href="#setup" class="btn">Academic setup</a>
        <a href="#enrollment" class="btn primary">Enrollment</a>
      </div>

      ${table(
        [
          'Sections',
          'Subject offerings',
          'Students with valid confirmed enrollment',
          'Draft enrollments',
          'Setup issues'
        ],
        [[
          sections.length,
          offerings.length,
          `${confirmedStudents} / ${activeStudents.length}`,
          draftEnrollments,
          issues.length
        ]]
      )}

      <p class="muted note">
        These checks identify setup gaps. They do not automatically
        confirm enrollment or release activities.
      </p>
    </section>

    <section class="panel school-panel">
      <h3>Setup issues</h3>

      ${issues.length
        ? table(['Area', 'Issue', 'Action'], issues)
        : empty('No issues were found by the current setup checks.')}

      <p class="muted note">
        Active student accounts without confirmed enrollment are flagged
        for review, including students who may not be enrolling this year.
      </p>
    </section>

    <section class="panel school-panel">
      <h3>Section readiness</h3>

      ${sectionRows.length
        ? table(
            [
              'Section',
              'Grade',
              'Adviser',
              'Subjects with teachers',
              'Confirmed active students'
            ],
            sectionRows
          )
        : empty('Create sections in Academic setup.')}
    </section>

    <section class="panel school-panel">
      <div class="toolbar">
        <h3>Curriculum coverage</h3>
        <a href="#curriculum" class="btn">Open curriculum library</a>
      </div>

      <p>
        ${missingLessonQuarters} subject-quarter combinations without
        published lessons.
        ${missingActivityQuarters} without published activities or quizzes.
      </p>

      <details>
        <summary>View coverage across all four quarters</summary>

        ${coverageRows.length
          ? table(
              [
                'Grade',
                'Subject',
                'Quarter',
                'Lessons',
                'Activities / quizzes',
                'Coverage'
              ],
              coverageRows
            )
          : empty('Create subject offerings first.')}
      </details>

      <p class="muted note">
        Coverage counts published materials only. “Materials present”
        does not certify curriculum completeness. Future-quarter gaps
        are planning reminders, not release restrictions.
      </p>
    </section>
  `;
}