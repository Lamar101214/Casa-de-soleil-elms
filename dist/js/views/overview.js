import { adminReadiness } from './admin-readiness.js';
import { formatScheduleTime, timeRange } from '../shared/timetable.js';
import {
  e,
  button,
  table,
  fmt,
  today,
  calendar,
  empty,
  select, pagination
} from '../components/ui.js';

import { icon } from '../components/icons.js';

const link = (text, href, cls = 'text-link') =>
  `<a class="${cls}" href="#${href}">${text}</a>`;

const heading = (title, caption, action = '') => `
  <div class="page-intro">
    <div>

      <h2>${title}</h2>
      <p>${caption}</p>
    </div>
    ${action}
  </div>
`;

const metric = (
  label,
  value,
  caption,
  name,
  route,
  tone = ''
) => `
  <a href="#${route}" class="metric ${tone}">
    <div class="metric-top">
      <span>${label}</span>
      <span class="metric-icon">${icon(name)}</span>
    </div>
    <strong>${value}</strong>
    <small>${caption}</small>
  </a>
`;

const panel = (title, caption, body, action = '') => `
  <section class="panel">
    <div class="panel-heading">
      <div>
        <h3>${title}</h3>
        ${caption ? `<p>${caption}</p>` : ''}
      </div>
      ${action}
    </div>
    ${body}
  </section>
`;

const updates = d =>
  d.announcements.slice(0, 3).map(a => `
    <button
      class="update-row"
      data-action="announcement"
      data-id="${e(a.id)}"
    >
      <span class="soft-icon">${icon('announcements')}</span>
      <span>
        <b>${e(a.title)}</b>
        <small>
          ${fmt(a.createdAt)} ·
          ${a.classId ? 'Class update' : 'School-wide'}
        </small>
      </span>
    </button>
  `).join('') || empty('No announcements yet.');

const activity = d =>
  d.audit.slice(0, 4).map(a => `
    <div class="activity-row">
      <span class="activity-mark">${icon('check')}</span>
      <div>
        <b>${e(a.action.replaceAll('.', ' '))}</b>
        <p>
          ${e(d.users.find(u => u.id === a.actor)?.name || a.actor)}
          · ${fmt(a.at)}
        </p>
      </div>
    </div>
  `).join('') || `
    <div class="quiet-state">
      ${icon('audit')}
      <b>A fresh start</b>
      <p>School changes will appear here as your team works.</p>
    </div>
  `;

function classRows(d) {
  return d.classes.slice(0, 5).map(c => `
    <a class="class-row" href="#classes">
      <span class="class-initial">
        ${e(c.name.replaceAll(' ', ''))}
      </span>

      <div>
        <b>Grade ${e(c.name)}</b>
        <small>
          ${e(
            d.users.find(u => u.id === c.teacherId)?.name ||
            'Teacher unassigned'
          )}
        </small>
      </div>

      <div class="class-time">
        <b>${e(formatScheduleTime(c.time))}</b>
        <small>Room ${e(c.room)}</small>
      </div>
    </a>
  `).join('') || empty('Create a class to get started.');
}

// Uses only announcements already authorized by the data projection.
// Copy before sorting so the original state is not modified.
function studentAnnouncements(d) {
  const announcements = [...d.announcements].sort(
    (a, b) =>
      (Date.parse(b.createdAt) || 0) -
      (Date.parse(a.createdAt) || 0)
  );

  const body = announcements.length
    ? updates({ ...d, announcements })
    : empty('No new announcements.');

  return panel(
    'Announcements',
    'Latest updates from your school and class.',
    body,
    link('View all', 'announcements')
  );
}

function workDeadlines(work,submitted) {
    return work.flatMap(a => {
      const submission = submitted.find(row => row.assignmentId === a.id);
      const revision = submission?.revisionRequest?.status === 'requested';
      if (submission && !revision) return [];
      const due = revision ? submission.revisionRequest.dueAt : a.due;
      return [{ title: a.title, due, label: revision ? 'Revision requested' : Date.parse(due) < Date.now() ? 'Overdue' : 'Upcoming' }];
    }).sort((a,b) => Date.parse(a.due) - Date.parse(b.due));
}

function progressByQuarter(d) {
  const complete = new Set(d.progress.filter(p => p.studentId === d.user.id).map(p => p.moduleId));
  const work = new Map(d.submissions.filter(s => s.studentId === d.user.id).map(s => [s.assignmentId,s]));
  const rows = [];
  for (const subject of d.gradeSubjects) {
    for (let quarter = 1; quarter <= 4; quarter++) {
      const matches = item => item.subjectId === subject.id && Number(item.quarter) === quarter;
      const lessons = d.modules.filter(matches);
      const activities = d.assignments.filter(matches);
      if (!lessons.length && !activities.length) continue;
      const submitted = activities.map(a => work.get(a.id)).filter(Boolean);
      const revisions = submitted.filter(s => s.revisionRequest?.status === 'requested').length;
      rows.push([e(subject.name),String(quarter),lessons.filter(l => complete.has(l.id)).length + ' / ' + lessons.length,
        submitted.length,submitted.filter(s => s.score != null && s.revisionRequest?.status !== 'requested').length,
        activities.length - submitted.length + revisions]);
    }
  }
  return panel('My Subject Progress','Submitted includes work that has already been graded.',
    rows.length ? table(['Subject','Quarter','Lessons completed','Submitted','Graded','Still to do'],rows) : empty('Progress appears when your school publishes lessons or activities.'));
}

function deadlinePanel(work,submitted) {
  return panel('Upcoming Work and Revisions', '',
            workDeadlines(work,submitted).slice(0, 6).map(item => `<p><strong>${e(item.title)}</strong> · ${e(item.label)} · ${fmt(item.due)}</p>`).join('') || empty('No pending work for this learner.'));
}

function teacherTimetable(d) {
  const year = d.schoolYears.find(y => y.active);
  const sections = new Map(d.classes.filter(c => year && c.yearId === year.id).map(c => [c.id, c]));
  const periods = new Map();
  const unscheduled = [];
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const visibleDays = new Set([1, 2, 3, 4, 5]);
  for (const assignment of d.teachingAssignments) {
    const section = sections.get(assignment.sectionId);
    if (!section || assignment.teacherId !== d.user.id) continue;
    const subject = d.gradeSubjects.find(s => s.id === assignment.subjectId);
    const grade = d.gradeLevels.find(g => g.id === section.gradeId);
    const room = assignment.room || section.room;
    const card = `<div class="board-slot"><strong>${e(subject?.name || 'Subject')}</strong>
      <small>${e([grade?.name, section.name].filter(Boolean).join(' · '))}</small>
      <small>${room ? 'Room ' + e(room) : 'Room pending'}</small></div>`;
    const range = timeRange(assignment.time);
    const weekdays = (assignment.days || []).map(Number).filter(day => Number.isInteger(day) && day >= 0 && day <= 6);
    if (!range || !weekdays.length) {
      unscheduled.push(card);
      continue;
    }
    const period = range.join('–');
    if (!periods.has(period)) periods.set(period, new Map());
    const slots = periods.get(period);
    for (const day of new Set(weekdays)) {
      visibleDays.add(day);
      slots.set(day, (slots.get(day) || '') + card);
    }
  }
  const columns = [1, 2, 3, 4, 5, 6, 0].filter(day => visibleDays.has(day));
  const rows = [...periods.keys()].sort().map(period => [
    formatScheduleTime(period), ...columns.map(day => periods.get(period).get(day) || '—')
  ]);
  const grid = rows.length ? table(['Time', ...columns.map(day => days[day])], rows) : '';
  const pending = unscheduled.length ? '<h4>Schedule pending</h4>' + unscheduled.join('') : '';
  return panel('My weekly timetable', [year?.name, 'Philippine time'].filter(Boolean).map(e).join(' · '),
    (grid + pending) || empty('No teaching periods assigned for the active school year.'));
}

export function overview(ctx) {
  const d = ctx.data;
  const role = d.user.role;

  const students = d.users.filter(
    u => u.role === 'student' && u.active
  );

  const ungraded = d.submissions.filter(s => s.score == null);

  if (role === 'admin') {
    const unassigned = students.filter(
      u => !d.classes.some(c => c.id === u.classId)
    );

    const inactive = d.users.filter(u => !u.active);
    const hidden = d.messages.filter(m => m.status === 'hidden');

    const enrolled = d.enrollments.filter(en =>
      en.status === 'confirmed' &&
      d.schoolYears.some(y => y.id === en.yearId && y.active) &&
      students.some(s => s.id === en.studentId)
    ).length;

    return heading(
      'A brighter day starts here.',
      'Your school, your people, and what needs your attention.',
      button(
        icon('users') + ' Add account',
        'user-new',
        '',
        'btn primary'
      )
    ) + `
      <div class="metrics">
        ${metric(
          'Enrolled students',
          enrolled,
          'Confirmed in the active school year',
          'users',
          'students'
        )}

        ${metric(
          'Teaching team',
          d.users.filter(
            u => u.role === 'teacher' && u.active
          ).length,
          'Supporting every learner',
          'teachers',
          'teachers'
        )}

        ${metric(
          'Classes',
          d.classes.length,
          'Across your school',
          'classes',
          'classes'
        )}

      </div>

      ${adminReadiness(ctx)}

      <div class="overview-columns">
        <div class="overview-primary">
          ${panel(
            'School at a glance',
            'Regular class schedules',
            classRows(d),
            link('View classes', 'classes')
          )}

          ${panel(
            'Needs attention',
            'Small actions that keep the school moving.',
            `
              <div class="attention-grid">
                <a href="#students">
                  <strong>${unassigned.length}</strong>
                  <b>Unassigned students</b>
                  <span>Check class placement</span>
                </a>

                <a href="#users">
                  <strong>${inactive.length}</strong>
                  <b>Inactive accounts</b>
                  <span>Review account status</span>
                </a>

                <a href="#moderation">
                  <strong>${hidden.length}</strong>
                  <b>Hidden messages</b>
                  <span>Review moderation</span>
                </a>
              </div>
            `
          )}

          ${panel(
            'Recent activity',
            'Latest changes across the school',
            activity(d),
            link('Activity log', 'audit')
          )}
        </div>

        <aside class="overview-secondary">
          <section class="welcome-card">
            ${icon('sun')}
            <p>GROWING TOGETHER</p>
            <h3>Make room for<br>bright beginnings.</h3>
            <span>
              One lesson. One connection.<br>
              One little milestone at a time.
            </span>
          </section>

          ${panel(
            'Quick actions',
            '',
            `
              <div class="quick-actions">
                ${button(
                  icon('users') + ' Add student',
                  'student-new'
                )}

                ${button(
                  icon('classes') + ' Create class',
                  'class-new'
                )}

                ${button(
                  icon('announcements') + ' Post update',
                  'announcement-new'
                )}

                ${link(
                  icon('download') + ' Export records',
                  'settings',
                  'btn'
                )}
              </div>
            `
          )}

          ${panel(
            'School updates',
            '',
            updates(d),
            link('View all', 'announcements')
          )}
        </aside>
      </div>
    `;
  }

  if (role === 'parent') {
    const child =
      students.find(u => u.id === ctx.child) || students[0];

    const sid = child?.id;

    const work = d.assignments.filter(
      a => a.classId === child?.classId && d.enrollments.some(en =>
        en.studentId === sid && en.sectionId === a.classId && en.status === 'confirmed' &&
        d.subjectEnrollments.some(se => se.enrollmentId === en.id && se.subjectId === a.subjectId))
    );

    const submitted = d.submissions.filter(
      s => s.studentId === sid
    );


    const feedback = submitted
      .filter(s => s.score != null)
      .slice(-3)
      .reverse();

    return heading(
      'Every little step matters.',
      'Stay close to your child’s learning journey.',
      select(
        'Your child',
        'child',
        students.map(s => [s.id, s.name]),
        sid,
        'data-action="child-filter"'
      )
    ) + `
      <div class="child-banner">
        <span class="avatar">
          ${e(child?.name.charAt(0) || '?')}
        </span>

        <div>
          <h3>${e(child?.name || 'No child linked yet')}</h3>
          <p>
            ${e(
              d.classes.find(c => c.id === child?.classId)?.name ||
              'Contact the school to link a child'
            )}
          </p>
        </div>

        ${link('Message teacher', 'messages', 'btn primary')}
      </div>

      <div class="metrics three">
        ${metric(
          'Work submitted',
          submitted.length,
          `${work.length} assigned activities`,
          'assignments',
          'grades'
        )}

        ${metric(
          'Graded activities',
          submitted.filter(s => s.score != null).length,
          'Feedback from your teacher',
          'grades',
          'grades'
        )}

      </div>

      <div class="overview-columns">
        <div>
          ${deadlinePanel(work,submitted)}
          ${panel(
            'Latest feedback',
            'Celebrate progress, together.',
            feedback.map(s => `
              <button
                class="feedback-row"
                data-action="submission"
                data-id="${s.id}"
              >
                <span class="score-pill">
                  ${s.score}/${
                    d.assignments.find(
                      a => a.id === s.assignmentId
                    )?.maxScore || 100
                  }
                </span>

                <div>
                  <b>
                    ${e(
                      d.assignments.find(
                        a => a.id === s.assignmentId
                      )?.title
                    )}
                  </b>
                  <p>${e(s.feedback || 'Grade published')}</p>
                </div>
              </button>
            `).join('') ||
              empty('Feedback will appear when work is graded.'),
            link('View grades', 'grades')
          )}

          ${panel('School updates', '', updates(d))}
        </div>

        <aside>
          ${calendar(ctx)}
          ${panel('Coming up', '', upcoming(d))}
        </aside>
      </div>
    `;
  }

  const own = d.submissions.filter(
    s => s.studentId === d.user.id
  );

  const pending = d.assignments.filter(
    a => !own.some(s => s.assignmentId === a.id)
  );

  const done = d.progress.filter(
    p => p.studentId === d.user.id
  ).length;

  // The shell already renders the enrollment banner.
  // Student announcements therefore appear immediately below it.
 return heading(
  role === 'teacher'
    ? 'Ready for another day of discovery?'
    : 'Hello, bright mind. Let’s grow!',

  role === 'teacher'
    ? 'Your classes, teaching tasks, and student progress in one place.'
    : 'Your next lesson and little victories are waiting.',

  role === 'teacher'
    ? link(
        icon('assignments') + ' Release activity',
        'releases',
        'btn primary'
      )
    : link('Explore lessons', 'modules', 'btn primary')
)
+ (role === 'student'
  ? `<div style="margin-bottom: 24px;">
       ${studentAnnouncements(d)}
       ${deadlinePanel(d.assignments,own)}
       ${progressByQuarter(d)}
     </div>`
  : '')
+ `
  <div class="metrics">
  
      ${
        role === 'teacher'
          ? metric(
              'My students',
              students.length,
              'Across assigned classes',
              'users',
              'classes'
            ) +
            metric(
              'My classes',
              d.classes.length,
              'Your teaching schedule',
              'classes',
              'classes'
            ) +
            metric(
              'To review',
              ungraded.length,
              'Submissions waiting for feedback',
              'grades',
              'grades',
              'gold'
            ) +
            metric(
              'Lessons',
              d.modules.length,
              'Admin-published lessons',
              'modules',
              'modules'
            )
          : metric(
              'To complete',
              pending.length,
              'Assignments to work on',
              'assignments',
              'assignments',
              'gold'
            ) +
            metric(
              'Submitted',
              own.length,
              'Your work is with your teacher',
              'check',
              'assignments'
            ) +
            metric(
              'Lessons completed',
              done,
              `${d.modules.length} available lessons`,
              'modules',
              'modules'
            ) +
            metric(
              'Graded work',
              own.filter(s => s.score != null).length,
              'See your teacher’s feedback',
              'grades',
              'grades'
            )
      }
    </div>

    ${role === 'teacher' ? teacherTimetable(d) : ''}

    <div class="overview-columns">
      <div>
        ${
          role === 'teacher'
            ? panel(
                'Ready for your feedback',
                'A little encouragement goes a long way.',
                ungraded.slice(0, 5).map(s => `
                  <button
                    class="review-row"
                    data-action="submission"
                    data-id="${s.id}"
                  >
                    <span class="soft-icon">
                      ${icon('assignments')}
                    </span>

                    <div>
                      <b>
                        ${e(
                          d.assignments.find(
                            a => a.id === s.assignmentId
                          )?.title
                        )}
                      </b>
                      <small>
                        ${e(
                          d.users.find(
                            u => u.id === s.studentId
                          )?.name
                        )}
                        · ${fmt(s.submittedAt)}
                      </small>
                    </div>

                    <span class="badge">Review</span>
                  </button>
                `).join('') ||
                  empty(
                    'You’re all caught up. No work waiting for review.'
                  ),
                link('Gradebook', 'grades')
              )
            : panel(
                'Your next steps',
                'Pick an activity and give it your best.',
                pending.slice(0, 4).map(a => `
                  <button
                    class="review-row"
                    data-action="assignment"
                    data-id="${a.id}"
                  >
                    <span class="soft-icon">
                      ${icon('assignments')}
                    </span>

                    <div>
                      <b>${e(a.title)}</b>
                      <small>
                        ${e(a.subject)} · Due ${fmt(a.due)}
                      </small>
                    </div>

                    <span class="badge ${
                      new Date(a.due) < new Date() ? 'danger' : ''
                    }">
                      ${
                        new Date(a.due) < new Date()
                          ? 'Overdue'
                          : 'To do'
                      }
                    </span>
                  </button>
                `).join('') ||
                  empty('All assigned work has been submitted.'),
                link('All assignments', 'assignments')
              )
        }

        ${
          role === 'teacher'
            ? panel(
                'My classes',
                'Your regular teaching schedule',
                classRows(d),
                link('Take attendance', 'classes')
              )
            : panel(
                'Continue learning',
                'A little curiosity goes a long way.',
                d.modules.filter(m =>
                  !d.progress.some(p =>
                    p.moduleId === m.id &&
                    p.studentId === d.user.id
                  )
                ).slice(0, 3).map(m => `
                  <button
                    class="review-row"
                    data-action="lesson"
                    data-id="${m.id}"
                  >
                    <span class="soft-icon">
                      ${icon('modules')}
                    </span>

                    <div>
                      <b>${e(m.title)}</b>
                      <small>${e(m.subject)}</small>
                    </div>

                    <span class="badge success">Open</span>
                  </button>
                `).join('') ||
                  empty('You’ve completed every available lesson.')
              )
        }

        ${
          role === 'teacher'
            ? panel(
                'School updates',
                '',
                updates(d),
                link('View all', 'announcements')
              )
            : ''
        }
      </div>

      <aside>
        ${calendar(ctx)}

        ${
          role === 'teacher'
            ? panel(
                'My checklist',
                '',
                d.tasks.map(t => `
                  <label class="task">
                    <input
                      type="checkbox"
                      data-action="task-toggle"
                      data-id="${t.id}"
                      ${t.done ? 'checked' : ''}
                    >
                    <span class="${t.done ? 'line-through' : ''}">
                      ${e(t.title)}
                    </span>
                  </label>
                `).join('') ||
                  empty('Add a task to plan your day.'),
                button('Add task', 'task-new', '', 'text-link')
              )
            : panel('Coming up', '', upcoming(d))
        }
      </aside>
    </div>
  `;
}

function upcoming(d) {
  return d.events
    .filter(ev => ev.date >= today())
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 4)
    .map(ev => `
      <button
        class="update-row"
        data-action="day"
        data-id="${ev.date}"
      >
        <span class="soft-icon">${icon('calendar')}</span>
        <span>
          <b>${e(ev.title)}</b>
          <small>${fmt(ev.date)} · ${e(ev.time)}</small>
        </span>
      </button>
    `).join('') ||
    empty('No upcoming events. Check the calendar for past events.');
}

export function directory(ctx) {
  const d = ctx.data;
  const studentsPage = ctx.route === 'students';
  const q = (ctx.directorySearch || '').toLowerCase();
  const teachersPage = ctx.route === 'teachers';
  const role = studentsPage ? (ctx.familyTab === 'parent' ? 'parent' : 'student') :
    teachersPage ? 'teacher' : ctx.directoryRole || '';

  function matchesTeachingFilters(user) {
    if (!ctx.directoryGrade && !ctx.directorySubject) return true;
    if (teachersPage) return d.teachingAssignments.some(t => t.teacherId === user.id &&
      (!ctx.directoryGrade || d.classes.find(c => c.id === t.sectionId)?.gradeId === ctx.directoryGrade) &&
      (!ctx.directorySubject || t.subjectId === ctx.directorySubject));
    if (!studentsPage) return true;
    const ids = user.role === 'parent' ? user.children || [] : [user.id];
    return d.enrollments.some(en => ids.includes(en.studentId) && en.status === 'confirmed' &&
      (!ctx.directoryGrade || en.gradeId === ctx.directoryGrade) &&
      (!ctx.directorySubject || d.subjectEnrollments.some(se => se.enrollmentId === en.id && se.subjectId === ctx.directorySubject)));
  }
  const people = d.users.filter(u => matchesTeachingFilters(u) &&
    (!studentsPage || ['student', 'parent'].includes(u.role)) &&
    (!role || u.role === role) &&
    (!ctx.accountStatus || (u.active ? 'active' : 'inactive') === ctx.accountStatus) &&
    `${u.name} ${u.username} ${u.id} ${u.learnerReference || ''}`.toLowerCase().includes(q)
  ).sort((a,b) => a.name.localeCompare(b.name) * (ctx.directoryOrder === 'desc' ? -1 : 1));

  const page = Math.min(ctx.page || 0, Math.max(0, Math.ceil(people.length / 10) - 1));
  const addLabel = studentsPage ? (role === 'parent' ? 'Add Parent' : 'Add Student') : teachersPage ? 'Add Teacher' : 'Add Account';
  return heading(
    studentsPage ? 'Students & Parents' : teachersPage ? 'Teachers' : 'School Accounts',
    studentsPage
      ? 'Keep every learner connected to their class and family.'
      : 'Manage access for your school community.',
    button(addLabel, 'user-new', studentsPage || teachersPage ? role : '', 'btn primary')
  ) + `
    <section class="panel">
      <div class="directory-toolbar">
        <label class="search-field">
          ${icon('search')}
          <input
            id="directory-search"
            placeholder="Search name or username"
            aria-label="Search accounts"
            value="${e(ctx.directorySearch || '')}"
          >
        </label>

        ${(studentsPage || teachersPage) ? select('Grade Level','directoryGrade',[['','All grades'],...(d.gradeLevels || []).map(g => [g.id,g.name])],ctx.directoryGrade,'data-action="directory-grade"') + select('Subject','directorySubject',[['','All subjects'],...(d.gradeSubjects || []).map(s => [s.id,s.name + ' · ' + (d.gradeLevels.find(g => g.id === s.gradeId)?.name || '') + ' · ' + (d.schoolYears.find(y => y.id === s.yearId)?.name || '')])],ctx.directorySubject,'data-action="directory-subject"') : ''}
        ${select('Name order','directoryOrder',[['asc','A to Z'],['desc','Z to A']],ctx.directoryOrder,'data-action="directory-order"')}
        ${select('Account Status', 'accountStatus', [['', 'All statuses'], ['active', 'Active'], ['inactive', 'Inactive']], ctx.accountStatus, 'data-action="account-status"')}
        ${studentsPage ? '<nav class="qa-tabs" aria-label="Account type">' + ['student', 'parent'].map(r =>
          button(r === 'student' ? 'Students' : 'Parents', 'family-tab', r, role === r ? 'btn primary' : 'btn')).join('') + '</nav>' : teachersPage ? '' : select(
          'Role',
          'directoryRole',
          [
            ['', 'All roles'],
            ...(
              studentsPage
                ? ['student', 'parent']
                : ['student', 'parent', 'teacher', 'admin']
            ).map(r => [
              r,
              r[0].toUpperCase() + r.slice(1)
            ])
          ],
          role,
          'data-action="directory-role"'
        )}
      </div>

      ${table(
        ['Person', 'Role', 'Class / linked children', 'Account Status', ...(studentsPage && role === 'student' ? ['Enrollment Status'] : []), 'Actions'],
        people.slice(page * 10, page * 10 + 10).map(u => [
          `
            <div class="person-cell">
              <span class="avatar small">
                ${e(u.name.charAt(0))}
              </span>
              <span>
                <b>${e(u.name)}</b>
                <small>@${e(u.username)}</small>
              </span>
            </div>
          `,
          e(u.role),
          e(
            u.role === 'parent'
              ? (u.children || []).map(id =>
                  d.users.find(v => v.id === id)?.name || 'Unknown'
                ).join(', ') || 'No child linked'
              : d.classes.find(c => c.id === u.classId)?.name ||
                u.subject ||
                '—'
          ),
          `
            <span class="badge ${u.active ? 'success' : ''}">
              ${u.active ? 'Active' : 'Inactive'}
            </span>
          `,
          ...(studentsPage && role === 'student' ? [e((d.enrollments || []).find(en => en.studentId === u.id && en.yearId === d.schoolYears?.find(y => y.active)?.id && en.status !== 'withdrawn')?.status || 'No current enrollment')] : []),
          button('View & edit', 'user-edit', u.id, 'btn small')
        ])
      )}

      <p class="result-count">${people.length} accounts</p>${pagination(page, people.length, 10)}
    </section>
  `;
}

export function moderation(ctx) {
  const d = ctx.data;

  return heading(
    'A safe space to connect.',
    'Review teacher-led conversations and manage message visibility.'
  ) + panel(
    'Communication moderation',
    'Hidden messages remain available for administrator review.',
    table(
      ['From', 'To', 'Message', 'Status', ''],
      d.messages.map(m => [
        e(d.users.find(u => u.id === m.from)?.name),
        e(d.users.find(u => u.id === m.to)?.name),
        e(m.body),
        e(m.status),
        button(
          m.status === 'visible' ? 'Hide' : 'Restore',
          'moderate',
          m.id,
          'btn small'
        )
      ])
    )
  );
}

export function reports(ctx) {
  const d = ctx.data;

  const reportTypes = [
    [
      'students',
      'Student directory',
      'Student accounts and class placements',
      'users'
    ],
    [
      'grades',
      'Grading report',
      'Submitted work, scores, and teacher feedback',
      'grades'
    ]
  ];

  return heading(
    'Turn records into a clearer picture.',
    'Export school records or print the current report.'
  ) + `
    <div class="report-grid">
      ${reportTypes.map(([id, title, desc, ic]) => `
        <section class="panel report-card">
          <span class="soft-icon">${icon(ic)}</span>
          <h3>${title}</h3>
          <p>${desc}</p>
          ${button(
            icon('download') + ' Export CSV',
            'export-csv',
            id,
            'btn'
          )}
        </section>
      `).join('')}
    </div>

    ${panel(
      'School summary',
      'Current records available to your account',
      table(
        ['Record', 'Total'],
        [
          [
            'Active students',
            d.users.filter(
              u => u.role === 'student' && u.active
            ).length
          ],
          ['Classes', d.classes.length],
          ['Assignments', d.assignments.length],
          ['Submissions', d.submissions.length],
          [
            'Graded submissions',
            d.submissions.filter(s => s.score != null).length
          ]
        ]
      ),
      button('Print report', 'print-report', '', 'btn')
    )}
  `;
}

export function settings(ctx) {
  return heading(
    'Keep your school records close.',
    'Export a dated copy of your school data.'
  ) + `
    <div class="settings-grid">
      ${panel(
        'Data backup',
        'For school administrators',
        `
                  <p class="settings-copy">
            Attendance records are excluded from administrator downloads.
            Download school records and referenced private
                   attachments. This archive includes password hashes
                   and confidential school data. It is not encrypted.
                   Keep it in protected storage. Browser exports are
                   limited to 50 MB.
          </p>

          ${button(
            icon('download') + ' Download backup',
            'backup-export',
            '',
            'btn primary'
          )}

             <p class="muted note">
            Verify the downloaded archive before relying on it.
            It does not include database schema definitions, sessions,
            server settings, or unreferenced storage files.
            Restoration must be tested separately; downloading this
            archive does not replace any records.
          </p>
        `
      )}

      ${panel(
        'Connection',
        'Current operating mode',
        `
          <dl class="settings-details">
            <dt>Data source</dt>
            <dd>
              School Node server
            </dd>

            <dt>Access</dt>
            <dd>
              Server-enforced roles
            </dd>

            <dt>Portal</dt>
            <dd>Administrator</dd>
          </dl>

          <p class="muted note">
            School data is persisted on your server.
          </p>
        `
      )}
    </div>
  `;
}

export function reportRows(d, type) {
  if (type === 'students') {
    return [
      ['Name', 'Username', 'Class', 'Status'],
      ...d.users
        .filter(u => u.role === 'student')
        .map(u => [
          u.name,
          u.username,
          d.classes.find(c => c.id === u.classId)?.name || '',
          u.active ? 'Active' : 'Inactive'
        ])
    ];
  }

  if (type === 'attendance') {
    if (d.user.role !== 'teacher') return [];
    return [
      ['Student', 'Class', 'Date', 'Subject', 'Period', 'Teacher', 'Status'],
      ...d.attendance.map(a => [
        d.users.find(u => u.id === a.studentId)?.name || '',
        d.classes.find(c => c.id === a.classId)?.name || '',
        a.date,
        d.gradeSubjects.find(s => s.id === a.subjectId)?.name || '',
        formatScheduleTime(a.periodTime) || 'Historical daily record',
        d.users.find(u => u.id === a.teacherId)?.name || '',
        a.status
      ])
    ];
  }

  return [
    ['Student', 'Assignment', 'Subject', 'Score', 'Maximum', 'Feedback'],
    ...d.submissions.map(s => {
      const a = d.assignments.find(
        a => a.id === s.assignmentId
      );

      return [
        d.users.find(u => u.id === s.studentId)?.name || '',
        a?.title || '',
        a?.subject || '',
        s.score ?? '',
        a?.maxScore ?? '',
        s.feedback || ''
      ];
    })
  ];
}

export const csv = rows =>
  '\uFEFF' +
  rows.map(row =>
    row.map(v =>
      '"' +
      String(v ?? '')
        .replace(/^[\s]*[=+@\-]/, "'" + '$&')
        .replaceAll('"', '""') +
      '"'
    ).join(',')
  ).join('\r\n');