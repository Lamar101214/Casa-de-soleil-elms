import { schoolClock, periodOpen, registerKey } from '../shared/attendance-period.js';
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

import { formatScheduleTime, timeRange } from '../shared/timetable.js';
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
        ${editable ? 'data-attendance-student="' + e(student.id) + '"' : ''}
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

function timetable(ctx) {
  const d = ctx.data;
  const year = ctx.boardYear || d.schoolYears.find(y => y.active)?.id || d.schoolYears[0]?.id;
  const sections = d.classes.filter(c => c.yearId === year);
  const options = rows => rows.map(row => [row.id, row.name]);
  const filters = [
    ['School Year','boardYear',options(d.schoolYears),year],
    ['Section','boardSection',[['','All sections'],...sections.map(c => [c.id,[d.gradeLevels.find(g => g.id === c.gradeId)?.name,c.name].filter(Boolean).join(' · ')])],ctx.boardSection],
    ['Teacher','boardTeacher',[['','All teachers'],...options(d.users.filter(u => u.role === 'teacher'))],ctx.boardTeacher],
    ['Room','boardRoom',[['','All rooms'],...(d.rooms || []).map(name => [name,name])],ctx.boardRoom]
  ];
  const records = d.teachingAssignments.filter(t => sections.some(c => c.id === t.sectionId) &&
    (!ctx.boardSection || ctx.boardSection === t.sectionId) &&
    (!ctx.boardTeacher || ctx.boardTeacher === t.teacherId) && (!ctx.boardRoom || ctx.boardRoom === t.room));
  const days = [1,2,3,4,5,...[6,0].filter(day => records.some(t => t.days.includes(day)))];
  const labels = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
  const start = t => timeRange(formatScheduleTime(t.time))?.[0] || 'Other times';
  const times = [...new Set(records.map(start))].sort();
  function card(t) {
    const subject = d.gradeSubjects.find(s => s.id === t.subjectId)?.name || 'Subject';
    const teacher = d.users.find(u => u.id === t.teacherId)?.name || 'Unassigned';
    const section = sections.find(c => c.id === t.sectionId)?.name || '';
    const tone = [...subject].reduce((sum,c) => sum + c.charCodeAt(0),0) % 5;
    return button('<strong>'+e(subject)+'</strong><small>'+e(teacher)+'</small><small>'+e(section)+' · '+e(t.room)+'</small><small>'+e(formatScheduleTime(t.time))+'</small>', 'school-teaching', t.id, 'board-slot tone-'+tone);
  }
  const rows = times.map(time => [e(formatScheduleTime(time)), ...days.map(day =>
    records.filter(t => start(t) === time && t.days.includes(day)).map(card).join(''))]);
  const list = days.flatMap(day => records.filter(t => t.days.includes(day)).sort((a,b) => start(a).localeCompare(start(b)))
    .map(t => [labels[day],e(formatScheduleTime(t.time)),card(t)]));
  return '<section class="panel schedule-board"><header><h2>Class Schedule</h2>'+button('+ Assign Teacher','school-teaching','','btn primary')+'</header>' +
    '<div class="board-filters">'+filters.map(([label,name,items,value]) => select(label,name,items,value,'data-action="board-filter"')).join('')+'</div>' +
    '<div class="board-editor-host"></div><header><h3>Weekly Timetable</h3><div>'+['week','list'].map(mode =>
      button(mode === 'week' ? 'Week' : 'List','board-mode',mode,(ctx.boardMode || 'week') === mode ? 'btn small primary' : 'btn small')).join(' ')+'</div></header>'+
    (records.length ? ctx.boardMode === 'list' ? table(['Day','Time','Class'],list) : table(['Start',...days.map(day => labels[day])],rows) :
    empty('No classes match this schedule. Choose Assign Teacher to add one.'))+'</section>';
}
export function classes(ctx) {
  const d = ctx.data;

  if (!['teacher', 'admin'].includes(d.user.role)) {
    return empty('This page is available to school staff only.');
  }

  const teacher = d.user.role === 'teacher';
  const section = teacher && d.classes.find(item => item.id === ctx.classId);

  if (!section) {
    const rows = d.classes.map(item => {
      const roster = attendanceRoster(d, item);
      const adviserId = item.adviserId || item.teacherId;
      const adviser = d.users.find(user => user.id === adviserId);
      const year = d.schoolYears.find(record => record.id === item.yearId);

      return [
        teacher ? button(
          e(item.name),
          'class-open',
          item.id,
          'text-link font-bold'
        ) : e(item.name),
        e(year?.name || '—'),
        e(adviser?.name || (
          adviserId === d.user.id ? d.user.name : 'Assigned adviser'
        )),
        e(formatScheduleTime(item.time) || '—'),
        e(item.room || '—'),
        roster.length,
        ...(teacher ? [button(
          'Open attendance',
          'class-open',
          item.id,
          'btn small'
        )] : [])
      ];
    });

    return `
      ${d.user.role === 'admin' ? timetable(ctx) : ''}
      <div class="toolbar">
        <h2>${d.user.role === 'admin' ? 'Classes &amp; Scheduling' : 'Classes &amp; Attendance'}</h2>

        ${d.user.role === 'admin'
          ? button('+ Class', 'class-new', '', 'btn primary')
          : `
            <a href="#modules" class="btn">Learning materials</a>
            <a href="#assignments" class="btn primary">Assignments</a>
          `}
      </div>

      ${teacher ? `<p class="muted note">
        Each scheduled class has its own attendance register. Teachers record attendance during their assigned period (Philippine time).
      </p>` : ''}


      ${table(
        [
          'Grade & Section',
          'School year',
          'Adviser',
          'Time',
          'Room',
          'Enrolled students',
          ...(teacher ? ['Actions'] : [])
        ],
        rows
      )}
    `;
  }

  const date = ctx.attendanceDate || schoolClock().date;
  const day = new Date(date + 'T00:00:00Z').getUTCDay();
  const year = d.schoolYears.find(item => item.id === section.yearId);
  const slots = d.teachingAssignments.filter(t => t.sectionId === section.id && t.days.includes(day) &&
    (d.user.role === 'admin' || t.teacherId === d.user.id));
  const records = d.attendance.filter(r => (r.sectionId || r.classId) === section.id && r.date === date &&
    (!r.assignmentId || d.user.role === 'admin' || r.teacherId === d.user.id));
  const choices = new Map();
  function addChoice(id, teacher, time, subject) {
    const key = registerKey(id,teacher,time);
    const name = d.gradeSubjects.find(s => s.id === subject)?.name || 'Subject';
    choices.set(key, name + ' · ' + formatScheduleTime(time) + ' · ' + (d.users.find(u => u.id === teacher)?.name || 'Teacher'));
  }
  for (const r of records) {
    if (r.assignmentId) addChoice(r.assignmentId,r.teacherId,r.periodTime,r.subjectId);
    else choices.set('legacy','Historical daily register');
  }
  for (const t of slots) addChoice(t.id,t.teacherId,t.time,t.subjectId);
  const keyOf = t => registerKey(t.id,t.teacherId,t.time);
  const current = slots.find(t => periodOpen(t,date));
  const key = choices.has(ctx.periodKey) ? ctx.periodKey : current ? keyOf(current) : choices.keys().next().value;
  const slot = slots.find(t => keyOf(t) === key);
  const filtered = records.filter(r => (r.assignmentId ? registerKey(r.assignmentId,r.teacherId,r.periodTime) : 'legacy') === key);
  const view = {...d,attendance:filtered};
  const editable = Boolean(year?.active && d.user.role === 'teacher' && slot?.teacherId === d.user.id && periodOpen(slot,date));
  const roster = attendanceRoster(d,section).filter(u => slot && d.enrollments.some(en => en.studentId === u.id && en.sectionId === section.id && en.status === 'confirmed' &&
    d.subjectEnrollments.some(se => se.enrollmentId === en.id && se.subjectId === slot.subjectId)));
  const writableStudents = new Set(roster.map(student => student.id));
  for (const record of filtered) {
    if (!roster.some(u => u.id === record.studentId)) roster.push(d.users.find(u => u.id === record.studentId) || {id:record.studentId,name:record.studentId});
  }
  const totals = attendanceTotals(view,section,roster,date);
  const rows = roster.map(student =>
    attendanceRow(view, section, student, date, editable && writableStudents.has(student.id))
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
          max="${e(schoolClock().date)}"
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
      · Philippine time
    </p>

    ${choices.size ? select('Class period','attendancePeriod',[...choices],key,'data-action="attendance-period"') : empty('No scheduled class periods for this date.')}
    ${attendanceSummary(totals, roster.length)}

    ${!editable ? `
      <p class="muted note">
        ${!year?.active
          ? 'Attendance for an inactive school year is read-only.'
          : 'Read-only. Only the assigned teacher can record attendance during the scheduled period.'}
      </p>
    ` : ''}

    ${!roster.length
      ? empty('No active students have confirmed enrollment in this section.')
      : editable
        ? `
          <form
            id="attendance-form"
            data-section-id="${e(section.id)}"
            data-year-id="${e(section.yearId)}" data-assignment-id="${e(slot.id)}" data-period-time="${e(timeRange(slot.time).join('-'))}"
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