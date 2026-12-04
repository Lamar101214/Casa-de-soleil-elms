import { e, img, button, calendar, empty, fmt, today } from '../components/ui.js';

export function dashboard(ctx) {
  const d = ctx.data;
  const student = d.user.role === 'student';
  const own = d.submissions.filter((s) => s.studentId === d.user.id);

  const ratio = (a, b) => (b ? Math.round((a / b) * 100) : 0);
  const completion = ratio(own.length, d.assignments.length);
  const progress = ratio(d.progress.length, d.modules.length);
  const attendance = ratio(d.attendance.filter((a) => a.status !== 'absent').length, d.attendance.length);
  const pending = d.assignments.length - own.length;
  const ungraded = d.submissions.filter((s) => s.score == null).length;

  const ring = (n) => `<div class="progress-ring" style="--progress:${n}%"><strong>${n}%</strong></div>`;

  const announcementLinks = d.announcements
    .slice(0, 2)
    .map((a) => button(e(a.title), 'announcement', a.id, 'summary-link'))
    .join('');

  const taskItems = d.tasks
    .map(
      (t) => `
      <label class="task">
        <input type="checkbox" data-action="task-toggle" data-id="${t.id}" ${t.done ? 'checked' : ''}>
        <span class="${t.done ? 'line-through' : ''}">${e(t.title)}</span>
      </label>`
    )
    .join('');

  const aside = `
    <aside class="dashboard-aside">
      ${calendar(ctx)}
      <section class="card summary">
        <h2>${img('15:220', 'imgCheckedCheckbox')}<a href="#${student ? 'assignments' : 'grades'}">${student ? 'To-Do' : 'To-Grade'}</a></h2>
        <p>${student ? `${pending} assignments due` : `${ungraded} assignments to be graded`}</p>
      </section>
      <section class="card summary">
        <h2>${img('15:220', 'imgHorn')}<a href="#announcements">Announcements</a></h2>
        ${announcementLinks || '<p>None</p>'}
      </section>
      ${
        !student
          ? `<section class="card summary">
              <h2>${img('170:132', 'imgStar')}My Tasks ${button('+ Add', 'task-new', '', 'text-link ml-auto')}</h2>
              ${taskItems || empty('No tasks yet.')}
            </section>`
          : ''
      }
    </aside>
  `;

  let body;

  if (student) {
    body = `
      <div class="student-stats">
        <a class="card stat" href="#assignments"><span>Assignments</span>${ring(completion)}</a>
        <button class="card stat" data-action="attendance-own"><span>Attendance</span><strong>${attendance}%</strong></button>
        <a class="card stat" href="#modules"><span>Modules</span>${ring(progress)}</a>
      </div>
      ${img('15:220', 'imgImage6', 'dashboard-illustration', 'Children learning with books, art and science')}
    `;
  } else {
    const students = d.users.filter((u) => u.role === 'student');
    const notSubmittedCount = d.assignments.reduce(
      (n, a) =>
        n +
        students.filter((u) => u.classId === a.classId).length -
        d.submissions.filter((s) => s.assignmentId === a.id).length,
      0
    );

    const stats = [
      ['Students', students.length, 'imgPeople', 'classes'],
      ['Assigned', d.assignments.length, 'imgAudit', 'assignments'],
      ['Submitted', d.submissions.length, 'imgSubmitProgress', 'grades'],
      ['Not Submitted', notSubmittedCount, 'imgNote', 'assignments'],
      ['Graded', d.submissions.filter((s) => s.score != null).length, 'imgCheckedCheckbox1', 'grades'],
      ['Not Graded', ungraded, 'imgMultiplication', 'grades'],
    ];

    const statCards = stats
      .map(
        ([title, n, icon, route]) => `
        <a href="#${route}" class="card overview-stat">
          ${img('170:132', icon)}
          <div><strong>${n}</strong><b>${title}</b></div>
        </a>`
      )
      .join('');

    const presentToday = d.attendance.filter((a) => a.status === 'present' && a.date === today()).length;

    const recentMessages = d.messages
      .filter((m) => m.to === d.user.id && d.users.find((u) => u.id === m.from)?.role === 'parent')
      .slice(-2)
      .map(
        (m) => `
        <a href="#messages" class="message-preview">
          ${img('170:132', 'imgTestAccount')}
          <div><b>${e(d.users.find((u) => u.id === m.from)?.name)}</b><p>${e(m.body)}</p></div>
        </a>`
      )
      .join('');

    const eventItems = d.events
      .map(
        (ev) => `
        <button class="event-preview" data-action="day" data-id="${ev.date}">
          <b>${e(ev.title)}</b><span>${fmt(ev.date)} · ${e(ev.time)}</span>
        </button>`
      )
      .join('');

    body = `
      <section class="card overview">
        <h2>Assignment Overview</h2>
        <div class="overview-grid">${statCards}</div>
      </section>
      <div class="teacher-middle">
        <section class="card attendance-card">
          <h2><a href="#classes">Attendance <span>›</span></a></h2>
          <button data-action="attendance-own" class="big-ring"><strong>${presentToday}</strong><b>Present today</b></button>
          <div class="legend"><span><i></i> Present</span><span><i></i> Absent</span></div>
        </section>
        <section class="card parent-messages">
          <h2><a href="#messages">Parent Messages <span>›</span></a></h2>
          ${recentMessages || empty('No messages yet.')}
        </section>
      </div>
      <section class="card event-summary">
        <h2><a href="#calendar">Events <span>›</span></a></h2>
        ${eventItems || empty('No events scheduled.')}
      </section>
    `;
  }

  return `<div class="dashboard-layout"><div class="dashboard-body">${body}</div>${aside}</div>`;
}