import {
  e,
  img,
  button,
  empty,
  table,
  pagination,
  fmt,
  badge,
  status,
  select,
  percent,
  today
} from '../components/ui.js';

import { timeRange } from '../shared/timetable.js';
import { gradeSummary } from '../shared/domain.js';

export function modules(ctx) {
  const d = ctx.data;
  const subjectList = [...new Set(d.gradeSubjects.map(s => s.name))];
  const staff = ['teacher', 'admin'].includes(d.user.role);

  return `
    ${staff ? `
      <div class="toolbar">
        <h2>Learning materials</h2>
        ${button('+ New lesson', 'module-new', '', 'btn primary')}
      </div>
    ` : ''}

    <div class="modules-list">
      ${subjectList.map((subject, index) => `
        <details class="module-group card">
          <summary>
            ${img(
              '78:91',
              `imgImage${index < 5 ? index + 1 : 2}`,
              'subject-image'
            )}
            <h2>${e(subject.toUpperCase())}</h2>
            <span>Section ${img('78:91', 'imgDropDownArrow')}</span>
          </summary>

          <div class="module-content">
            ${d.modules
              .filter(module => module.subject === subject)
              .map(module => `
                <div class="lesson-row">
                  <button
                    type="button"
                    data-action="lesson"
                    data-id="${e(module.id)}"
                    class="text-left"
                  >
                    <b>${e(module.title)}</b>
                    <small>
                      ${e(
                        d.classes.find(
                          item => item.id === module.classId
                        )?.name || ''
                      )}
                      ${module.published ? '' : '· Draft'}
                      ${d.progress.some(item =>
                        item.moduleId === module.id &&
                        item.studentId === d.user.id
                      ) ? '· Completed' : ''}
                    </small>
                  </button>

                  ${staff
                    ? button('Edit', 'module-edit', module.id, 'text-link')
                    : button('Open lesson', 'lesson', module.id, 'btn small')}
                </div>
              `).join('') ||
              empty('No published lessons in this subject yet.')}
          </div>
        </details>
      `).join('')}
    </div>
  `;
}

export function assignments(ctx) {
  const d = ctx.data;
  const staff = ['teacher', 'admin'].includes(d.user.role);
  const now = Date.now();

  const time = value => {
    const parsed = value ? Date.parse(value) : NaN;
    return Number.isFinite(parsed) ? parsed : null;
  };

  const displayDate = value => {
    const parsed = time(value);

    return parsed === null
      ? '—'
      : new Date(parsed).toLocaleString('en-PH');
  };

  const subjectNames = [
    ...new Set(d.gradeSubjects.map(item => item.name))
  ];

  const activities = d.assignments.filter(item =>
    (!ctx.filter || item.subject === ctx.filter) &&
    (!ctx.activityQuarter ||
      Number(item.quarter) === Number(ctx.activityQuarter)) &&
    (!ctx.activitySection || item.classId === ctx.activitySection)
  );

  const controls =
    select(
      'Subject',
      'subjectFilter',
      [['', 'All subjects'], ...subjectNames.map(name => [name, name])],
      ctx.filter,
      'data-action="subject-filter"'
    ) +
    select(
      'Quarter',
      'activityQuarter',
      [
        ['', 'All quarters'],
        ...[1, 2, 3, 4].map(q => [q, `Quarter ${q}`])
      ],
      ctx.activityQuarter,
      'data-action="activity-quarter"'
    ) +
    (staff
      ? select(
          'Section',
          'activitySection',
          [['', 'All sections'], ...d.classes.map(c => [c.id, c.name])],
          ctx.activitySection,
          'data-action="activity-section"'
        ) +
        '<a href="#releases" class="btn primary">Manage releases</a>'
      : '');

  if (!staff) {
    const size = 5;
    const page = Math.min(
      Math.max(0, Number(ctx.page) || 0),
      Math.max(0, Math.ceil(activities.length / size) - 1)
    );

    const rows = activities
      .slice(page * size, page * size + size)
      .map(activity => {
        const submission = d.submissions.find(item =>
          item.assignmentId === activity.id &&
          item.studentId === d.user.id
        );

        return [
          button(e(activity.title), 'assignment', activity.id, 'text-link'),
          e(activity.subject),
          `Q${activity.quarter}`,
          e(displayDate(activity.due)),
          badge(status(activity, submission))
        ];
      });

    return `
      <div class="toolbar">${controls}</div>
      ${table(
        ['Activity', 'Subject', 'Quarter', 'Deadline', 'Status'],
        rows
      )}
      ${pagination(page, activities.length, size)}
    `;
  }

  const labels = {
    revision_overdue: 'Revision overdue',
    missing: 'Missing',
    resubmitted: 'Resubmitted',
    late: 'Late',
    submitted: 'Submitted',
    needs_revision: 'Needs revision',
    pending: 'Not submitted',
    scheduled: 'Scheduled',
    graded: 'Graded'
  };

  const users = new Map(d.users.map(user => [user.id, user]));
  const rows = [];

  for (const activity of activities) {
    if (
      activity.releaseStatus &&
      activity.releaseStatus !== 'published'
    ) {
      continue;
    }

    const enrolledIds = new Set(
      d.enrollments
        .filter(enrollment =>
          enrollment.status === 'confirmed' &&
          enrollment.sectionId === activity.classId &&
          enrollment.yearId === activity.yearId &&
          d.subjectEnrollments.some(subject =>
            subject.enrollmentId === enrollment.id &&
            subject.subjectId === activity.subjectId
          )
        )
        .map(enrollment => enrollment.studentId)
    );

    const submissions = new Map(
      d.submissions
        .filter(item => item.assignmentId === activity.id)
        .map(item => [item.studentId, item])
    );

    const studentIds = new Set([
      ...enrolledIds,
      ...submissions.keys()
    ]);

    for (const studentId of studentIds) {
      const student = users.get(studentId);
      const submission = submissions.get(studentId);

      if (!submission && (!student || student.active === false)) {
        continue;
      }

      const request = activity.kind !== 'quiz'
        ? submission?.revisionRequest
        : null;

      const waiting = request?.status === 'requested';
      const revised = request?.status === 'resubmitted';
      const revisionDue = time(request?.dueAt);
      const originalDue = time(activity.due);

      const deadline = (waiting || revised) && revisionDue !== null
        ? revisionDue
        : originalDue;

      const submittedAt = time(submission?.submittedAt);
      const opensAt = time(activity.opensAt);

      const late =
        !!submission &&
        !waiting &&
        submittedAt !== null &&
        deadline !== null &&
        submittedAt > deadline;

      let state;

      if (waiting) {
        state = revisionDue !== null && now > revisionDue
          ? 'revision_overdue'
          : 'needs_revision';
      } else if (submission?.score != null) {
        state = 'graded';
      } else if (submission && revised) {
        state = 'resubmitted';
      } else if (submission) {
        state = late ? 'late' : 'submitted';
      } else if (opensAt !== null && now < opensAt) {
        state = 'scheduled';
      } else if (originalDue !== null && now > originalDue) {
        state = 'missing';
      } else {
        state = 'pending';
      }

      rows.push({
        activity,
        submission,
        studentName: student?.name || 'Former student',
        sectionName: d.classes.find(
          item => item.id === activity.classId
        )?.name || '—',
        request,
        waiting,
        revised,
        deadline,
        late,
        state
      });
    }
  }

  const counts = Object.fromEntries(
    Object.keys(labels).map(key => [key, 0])
  );

  for (const row of rows) counts[row.state] += 1;

  const selected = Object.prototype.hasOwnProperty.call(
    labels,
    ctx.teacherWorkStatus
  ) ? ctx.teacherWorkStatus : '';

  const priority = Object.keys(labels);

  const filteredRows = rows
    .filter(row => !selected || row.state === selected)
    .sort((a, b) =>
      priority.indexOf(a.state) - priority.indexOf(b.state) ||
      (a.deadline ?? Number.MAX_SAFE_INTEGER) -
        (b.deadline ?? Number.MAX_SAFE_INTEGER) ||
      a.studentName.localeCompare(b.studentName) ||
      a.activity.title.localeCompare(b.activity.title)
    );

  const size = 10;
  const page = Math.min(
    Math.max(0, Number(ctx.page) || 0),
    Math.max(0, Math.ceil(filteredRows.length / size) - 1)
  );

  const visibleRows = filteredRows
    .slice(page * size, page * size + size)
    .map(row => {
      const actionLabel = row.waiting
        ? 'View previous work'
        : row.state === 'resubmitted'
          ? 'Review revision'
          : row.state === 'graded'
            ? 'View / edit grade'
            : 'Review';

      return [
        e(row.studentName),

        button(
          e(row.activity.title),
          'assignment',
          row.activity.id,
          'text-link'
        ),

        e(row.activity.subject),
        e(row.sectionName),
        `Q${row.activity.quarter}`,

        row.waiting || row.revised
          ? `
            <strong>Revision deadline</strong>
            <span class="block">${e(displayDate(row.request.dueAt))}</span>
            <small class="block muted">
              Original: ${e(displayDate(row.activity.due))}
            </small>
          `
          : e(displayDate(row.activity.due)),

        badge(labels[row.state]) +
          (row.late && row.state !== 'late'
            ? '<small class="block muted">Submitted late</small>'
            : '') +
          (row.revised && row.state === 'graded'
            ? '<small class="block muted">Revised work graded</small>'
            : ''),

        row.submission
          ? e(displayDate(row.submission.submittedAt)) +
            (row.waiting
              ? '<small class="block muted">Previous submission</small>'
              : '')
          : '—',

        row.waiting
          ? 'Awaiting revision'
          : row.submission?.score != null
            ? `${e(row.submission.score)} / ${e(row.activity.maxScore)}`
            : '—',

        row.submission
          ? button(
              actionLabel,
              'submission',
              row.submission.id,
              'btn small'
            )
          : button(
              'View activity',
              'assignment',
              row.activity.id,
              'text-link'
            )
      ];
    });

  return `
    <div class="toolbar">
      <h2>Submission tracker</h2>
    </div>

    <div class="toolbar">
      ${controls}
      ${select(
        'Status',
        'teacherWorkStatus',
        [
          ['', `All (${rows.length})`],
          ...Object.entries(labels).map(([key, label]) => [
            key,
            `${label} (${counts[key]})`
          ])
        ],
        selected,
        'data-action="teacher-work-status"'
      )}
    </div>

    <section class="card section-panel">
      <h3>Submission overview</h3>

      <p class="muted">
        ${counts.submitted + counts.late + counts.resubmitted}
        awaiting review
      </p>

      ${table(
        ['Missing', 'Submitted', 'Late', 'Graded'],
        [[counts.missing, counts.submitted, counts.late, counts.graded]]
      )}

      ${table(
        ['Needs revision', 'Revision overdue', 'Resubmitted'],
        [[
          counts.needs_revision,
          counts.revision_overdue,
          counts.resubmitted
        ]]
      )}

      <p class="muted note">
        Not submitted: ${counts.pending}
        · Scheduled: ${counts.scheduled}
      </p>
    </section>

    <section class="assignment-table">
      ${filteredRows.length
        ? table(
            [
              'Student', 'Activity', 'Subject', 'Section',
              'Quarter', 'Deadline', 'Status',
              'Submitted at', 'Score', 'Action'
            ],
            visibleRows
          )
        : empty('No student activity records match these filters.')}

      ${pagination(page, filteredRows.length, size)}
    </section>
  `;
}

export function subjectView(ctx) {
  const d = ctx.data;
  const subjectList = [...new Set(d.gradeSubjects.map(s => s.name))];
  const section = d.classes[0];
  const page = Math.max(0, Number(ctx.page) || 0);

  const rows = subjectList
    .slice(page * 4, page * 4 + 4)
    .map(subject => [
      e(section?.name || '—'),
      `<a href="#modules">${e(subject)}</a>`,
      e(
        d.users.find(user => user.id === section?.teacherId)?.name ||
        'Assigned teacher'
      ),
      e(section?.room || '—')
    ]);

  return `
    <section class="subjects-table">
      ${table(['Section', 'Subject', 'Teacher', 'Room No.'], rows)}
      ${pagination(page, subjectList.length, 4)}
    </section>
  `;
}

export function grades(ctx) {
  const d = ctx.data;
  const staff = ['teacher', 'admin'].includes(d.user.role);

  const year = ctx.gradeYear ||
    d.schoolYears.find(item => item.active)?.id;

  const quarter = Number(
    ctx.gradeQuarter ||
    d.schoolYears.find(item => item.id === year)?.currentQuarter ||
    1
  );

  const enrollment = d.enrollments.filter(item =>
    item.yearId === year &&
    (item.status === 'confirmed' || d.user.role === 'admin')
  );

  const students = d.users.filter(user =>
    user.role === 'student' &&
    enrollment.some(item => item.studentId === user.id)
  );

  const studentId = students.some(item => item.id === ctx.child)
    ? ctx.child
    : students[0]?.id;

  const subjectList = [
    ...new Set(
      d.gradeSubjects
        .filter(subject =>
          subject.yearId === year &&
          (
            staff ||
            d.subjectEnrollments.some(item =>
              item.subjectId === subject.id &&
              enrollment.some(record =>
                record.id === item.enrollmentId &&
                record.studentId === studentId
              )
            )
          )
        )
        .map(subject => subject.name)
    )
  ];

  const subject = subjectList.includes(ctx.filter)
    ? ctx.filter
    : subjectList[0] || '';

  const pageSize = 7;
  const page = Math.min(
    Math.max(0, Number(ctx.page) || 0),
    Math.max(0, Math.ceil(students.length / pageSize) - 1)
  );

  const rows = staff
    ? students
        .slice(page * pageSize, page * pageSize + pageSize)
        .map(student => {
          const summary = gradeSummary(
            d, student.id, subject, quarter, year
          );

          const record = enrollment.find(
            item => item.studentId === student.id
          );

          return [
            e(
              d.classes.find(
                item => item.id === record?.sectionId
              )?.name || '—'
            ),
            e(student.name),
            percent(summary.written),
            percent(summary.exam),
            percent(summary.performance),
            percent(summary.overall)
          ];
        })
    : subjectList.map(subjectName => {
        const summary = gradeSummary(
          d, studentId, subjectName, quarter, year
        );

        const record = enrollment.find(
          item => item.studentId === studentId
        );

        const teaching = d.teachingAssignments.find(item =>
          item.sectionId === record?.sectionId &&
          d.gradeSubjects.some(offering =>
            offering.id === item.subjectId &&
            offering.name === subjectName
          )
        );

        return [
          e(subjectName),
          e(
            d.users.find(
              user => user.id === teaching?.teacherId
            )?.name || 'Not assigned'
          ),
          percent(summary.written),
          percent(summary.exam),
          percent(summary.performance),
          percent(summary.overall)
        ];
      });

  const work = d.submissions.filter(submission =>
    (staff || submission.studentId === studentId) &&
    d.assignments.some(assignment =>
      assignment.id === submission.assignmentId &&
      assignment.yearId === year &&
      assignment.quarter === quarter &&
      (!staff || assignment.subject === subject)
    )
  );

  const workRows = work.map(submission => {
    const assignment = d.assignments.find(
      item => item.id === submission.assignmentId
    );

    const waiting = submission.revisionRequest?.status === 'requested';

    return [
      e(
        d.users.find(
          user => user.id === submission.studentId
        )?.name || 'Student'
      ),
      button(
        e(assignment?.title || 'Activity'),
        'submission',
        submission.id,
        'text-link'
      ),
      fmt(submission.submittedAt),
      waiting
        ? badge('Needs revision')
        : submission.score == null
          ? badge('Pending')
          : `${e(submission.score)} / ${e(assignment?.maxScore)}`,
      e(
        waiting
          ? submission.revisionRequest.instructions
          : submission.feedback || 'Awaiting feedback'
      )
    ];
  });

  const weights = d.gradeWeights || {
    written: 30,
    exam: 20,
    performance: 50
  };

  return `
    <div class="toolbar">
      ${d.user.role === 'admin'
        ? select(
            'School year',
            'gradeYear',
            d.schoolYears.map(item => [item.id, item.name]),
            year,
            'data-action="grade-year"'
          )
        : ''}

      ${staff
        ? select(
            'Subject',
            'gradeSubject',
            subjectList.map(item => [item, item]),
            subject,
            'data-action="grade-filter"'
          )
        : select(
            d.user.role === 'student' ? 'Student' : 'Child',
            'child',
            students.map(item => [item.id, item.name]),
            studentId,
            'data-action="child-filter"'
          )}

      ${select(
        'Quarter',
        'gradeQuarter',
        [1, 2, 3, 4].map(q => [q, `Quarter ${q}`]),
        quarter,
        'data-action="grade-quarter"'
      )}
    </div>

    <p class="muted note">
      Written ${e(weights.written)}%
      · Exam ${e(weights.exam)}%
      · Performance ${e(weights.performance)}%
    </p>

    ${table(
      [
        staff ? 'Grade & Section' : 'Subject',
        staff ? 'Name' : 'Teacher',
        'Written', 'Exam', 'Performance', 'Overall'
      ],
      rows
    )}

    ${staff ? pagination(page, students.length, pageSize) : ''}

    <p class="muted note">
      These are weighted category contributions.
      A dash means no graded work; overall appears once each
      weighted category has a score.
    </p>

    <section class="card section-panel">
      <h2>Submissions & feedback</h2>
      ${table(
        ['Student', 'Activity', 'Submitted', 'Score', 'Feedback'],
        workRows
      )}
    </section>
  `;
}

const ATTENDANCE_OPTIONS = [
  ['', 'Not recorded'],
  ['present', 'Present'],
  ['late', 'Late'],
  ['absent', 'Absent'],
  ['excused', 'Excused'],
  ['offline', 'Offline work']
];

function attendanceRoster(data, section) {
  const studentIds = new Set(
    data.enrollments
      .filter(enrollment =>
        enrollment.status === 'confirmed' &&
        enrollment.sectionId === section.id &&
        enrollment.yearId === section.yearId
      )
      .map(enrollment => enrollment.studentId)
  );

  return data.users
    .filter(user =>
      user.role === 'student' &&
      user.active !== false &&
      studentIds.has(user.id)
    )
    .sort((left, right) =>
      left.name.localeCompare(right.name, 'en', {
        sensitivity: 'base',
        numeric: true
      })
    );
}

function attendanceRecord(data, section, studentId, date) {
  return data.attendance.find(record =>
    record.studentId === studentId &&
    record.date === date &&
    (record.sectionId || record.classId) === section.id &&
    (!record.yearId || record.yearId === section.yearId)
  );
}

function attendanceTotals(data, section, roster, date) {
  const totals = {
    present: 0,
    late: 0,
    absent: 0,
    excused: 0,
    offline: 0,
    unrecorded: 0
  };

  for (const student of roster) {
    const record = attendanceRecord(data, section, student.id, date);

    if (
      record &&
      ATTENDANCE_OPTIONS.some(([value]) =>
        value && value === record.status
      )
    ) {
      totals[record.status] += 1;
    } else {
      totals.unrecorded += 1;
    }
  }

  return totals;
}

function attendanceSummary(totals, totalStudents) {
  return `
    <section class="card section-panel" aria-label="Saved attendance totals">
      <h3>Saved attendance</h3>

      <p class="muted">
        ${totalStudents} enrolled students
        · ${totalStudents - totals.unrecorded} recorded
        · ${totals.unrecorded} not recorded
      </p>

      ${table(
        ['Present', 'Late', 'Absent', 'Excused', 'Offline work'],
        [[
          totals.present,
          totals.late,
          totals.absent,
          totals.excused,
          totals.offline
        ]]
      )}

      <p class="muted note">
        Totals reflect saved records. Unsaved changes appear in the
        roster until you select Save attendance.
      </p>
    </section>
  `;
}

function canEditAttendance(data, section) {
  const year = data.schoolYears.find(
    item => item.id === section.yearId
  );

  if (!year?.active) return false;
  if (data.user.role === 'admin') return true;

  return (
    data.user.role === 'teacher' &&
    (section.adviserId || section.teacherId) === data.user.id
  );
}

function attendanceRow(data, section, student, date, editable) {
  const record = attendanceRecord(data, section, student.id, date);
  const value = record?.status || '';

  const statusControl = editable
    ? select(
        `Attendance for ${student.name}`,
        `attendance-status-${student.id}`,
        ATTENDANCE_OPTIONS,
        value,
        `data-attendance-status data-student-id="${e(student.id)}"`
      )
    : e(
        ATTENDANCE_OPTIONS.find(([key]) => key === value)?.[1] ||
        'Not recorded'
      );

  const remarksControl = editable
    ? `
      <label class="field">
        <span class="sr-only">Remarks for ${e(student.name)}</span>
        <input
          type="text"
          name="attendance-remarks-${e(student.id)}"
          value="${e(record?.remarks || '')}"
          maxlength="500"
          placeholder="Optional remarks"
          data-attendance-remarks
          data-student-id="${e(student.id)}"
        >
      </label>
    `
    : e(record?.remarks || '—');

  const updated = record?.updatedAt || record?.createdAt;

  return [
    `
      <span
        data-attendance-student="${e(student.id)}"
        data-attendance-revision="${e(record?.revision ?? 0)}"
      >${e(student.name)}</span>
    `,
    statusControl,
    remarksControl,
    updated
      ? e(new Date(updated).toLocaleString('en-PH'))
      : '—'
  ];
}

function timetable(d) {
  const rows = [];
  for (const [day, label] of ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].entries()) {
    const slots = d.teachingAssignments.filter(t => t.days.includes(day) &&
      d.schoolYears.some(y => y.active && y.id === d.classes.find(c => c.id === t.sectionId)?.yearId));
    slots.sort((a,b) => (timeRange(a.time)?.[0] || '').localeCompare(timeRange(b.time)?.[0] || ''));
    for (const t of slots) rows.push([label,e(t.time),e(t.room),e(d.classes.find(c => c.id === t.sectionId)?.name),
      e(d.gradeSubjects.find(s => s.id === t.subjectId)?.name),e(d.users.find(u => u.id === t.teacherId)?.name),
      button('Edit','school-teaching',t.id,'btn small')]);
  }
  return '<section class="panel"><h3>Weekly Timetable</h3>' + button('Assign Teacher','school-teaching') +
    table(['Day','Time','Room','Section','Subject','Teacher','Actions'],rows) + '</section>';
}
export function classes(ctx) {
  const d = ctx.data;

  if (!['teacher', 'admin'].includes(d.user.role)) {
    return empty('This page is available to school staff only.');
  }

  const section = d.classes.find(item => item.id === ctx.classId);

  if (!section) {
    const rows = d.classes.map(item => {
      const roster = attendanceRoster(d, item);
      const adviserId = item.adviserId || item.teacherId;
      const adviser = d.users.find(user => user.id === adviserId);
      const year = d.schoolYears.find(record => record.id === item.yearId);

      return [
        button(
          e(item.name),
          'class-open',
          item.id,
          'text-link font-bold'
        ),
        e(year?.name || '—'),
        e(adviser?.name || (
          adviserId === d.user.id ? d.user.name : 'Assigned adviser'
        )),
        e(item.time || '—'),
        e(item.room || '—'),
        roster.length,
        button(
          canEditAttendance(d, item) ? 'Take attendance' : 'View class',
          'class-open',
          item.id,
          'btn small'
        )
      ];
    });

    return `
      <div class="toolbar">
        <h2>${d.user.role === 'admin' ? 'Classes &amp; Scheduling' : 'Classes &amp; Attendance'}</h2>

        ${d.user.role === 'admin'
          ? button('+ Class', 'class-new', '', 'btn primary')
          : `
            <a href="#modules" class="btn">Learning materials</a>
            <a href="#assignments" class="btn primary">Assignments</a>
          `}
      </div>

      <p class="muted note">
        Daily attendance is recorded once per section.
        Section advisers manage attendance; subject teachers can
        view the classes available to them.
      </p>

      ${d.user.role === 'admin' ? timetable(d) : ''}
      ${table(
        [
          'Grade & Section',
          'School year',
          'Adviser',
          'Time',
          'Room',
          'Enrolled students',
          ''
        ],
        rows
      )}
    `;
  }

  const date = ctx.attendanceDate || today();
  const roster = attendanceRoster(d, section);
  const totals = attendanceTotals(d, section, roster, date);
  const editable = canEditAttendance(d, section);
  const year = d.schoolYears.find(item => item.id === section.yearId);

  const rows = roster.map(student =>
    attendanceRow(d, section, student, date, editable)
  );

  const rosterTable = table(
    ['Student', 'Attendance', 'Remarks', 'Last updated'],
    rows
  );

  return `
    <div class="toolbar">
      ${button('All classes', 'class-back')}
      <h2>${e(section.name)}</h2>

      <label class="field">
        Attendance date
        <input
          type="date"
          value="${e(date)}"
          max="${e(today())}"
          data-action="attendance-date"
        >
      </label>

      ${d.user.role === 'admin'
        ? button('Edit class', 'class-edit', section.id)
        : ''}

      <a class="btn" href="#modules">Materials</a>
      <a class="btn" href="#assignments">Assignments</a>
    </div>

    <p class="muted">
      ${e(year?.name || '')}
      · ${fmt(date)}
      · Daily section attendance
    </p>

    ${attendanceSummary(totals, roster.length)}

    ${!editable ? `
      <p class="muted note">
        ${!year?.active
          ? 'Attendance for an inactive school year is read-only.'
          : 'Only the section adviser or an administrator can edit daily attendance.'}
      </p>
    ` : ''}

    ${!roster.length
      ? empty('No active students have confirmed enrollment in this section.')
      : editable
        ? `
          <form
            id="attendance-form"
            data-section-id="${e(section.id)}"
            data-year-id="${e(section.yearId)}"
            data-attendance-date="${e(date)}"
          >
            <div class="toolbar">
              ${button(
                'Mark unrecorded present',
                'attendance-fill-present',
                '',
                'btn'
              )}

              ${button(
                'Mark all present',
                'attendance-all-present',
                '',
                'btn'
              )}

              ${button(
                'Reset changes',
                'attendance-reset',
                '',
                'text-link'
              )}
            </div>

            <p class="muted note">
              Choose statuses, add remarks, then save.
              Mark unrecorded present preserves existing selections.
              Mark all present changes every status in this roster.
            </p>

            ${rosterTable}

            <p
              id="attendance-save-status"
              class="muted note"
              role="status"
              aria-live="polite"
            >No unsaved changes.</p>

            <p class="form-error" role="alert"></p>

            <div class="form-actions">
              <button type="submit" class="btn primary">
                Save attendance
              </button>
            </div>
          </form>
        `
        : rosterTable}
  `;
}