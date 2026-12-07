import { notifications, readKeys } from '../shared/notifications.js';
import { enrollmentBanner } from '../views/school.js';
import { icon } from './icons.js';
import { assets } from '../assets.js';

// HTML-escape dynamic values before interpolating into template strings
export const e = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[c]));

export const img = (frame, key, cls = '', alt = '') =>
  `<img src="${assets[frame]?.[key] || assets['15:220'][key] || ''}" class="${cls}" alt="${e(alt)}">`;

export const button = (label, action, id = '', cls = 'btn') =>
  `<button type="button" class="${cls}" data-action="${action}" data-id="${e(id)}">${label}</button>`;

export const empty = (s = 'No records yet.') => `<div class="empty">${e(s)}</div>`;

// Append midday time to date-only strings (`YYYY-MM-DD`) so timezone offsets don't shift the calendar day
export const fmt = (v) =>
  v
    ? new Date(v.length === 10 ? v + 'T12:00:00' : v).toLocaleDateString('en-PH', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      })
    : '—';

export const today = () => new Date().toLocaleDateString('en-CA');

export const percent = (n) => (n == null ? '—' : `${Math.round(n * 10) / 10}%`);

export const field = (label, name, value = '', type = 'text', extra = '') =>
  `<label class="field">${e(label)}<input type="${type}" name="${name}" value="${e(value)}" ${extra}></label>`;

export const area = (label, name, value = '', extra = '') =>
  `<label class="field">${e(label)}<textarea name="${name}" rows="4" ${extra}>${e(value)}</textarea></label>`;

export const select = (label, name, items, value = '', extra = '') =>
  `<label class="field">${e(label)}<select name="${name}" ${extra}>${items
    .map(([id, itemLabel]) => `<option value="${e(id)}" ${String(id) === String(value) ? 'selected' : ''}>${e(itemLabel)}</option>`)
    .join('')}</select></label>`;

export const table = (heads, rows) =>
  `<div class="table-scroll"><table><thead><tr>${heads
    .map((h) => `<th scope="col">${h || 'Actions'}</th>`)
    .join('')}</tr></thead><tbody>${
    rows.length
      ? rows.map((row) => `<tr>${row.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')
      : `<tr><td colspan="${heads.length}">${empty()}</td></tr>`
  }</tbody></table></div>`;

export const pagination = (page, total, size = 7) =>
  `<div class="pagination"><button type="button" class="btn small" data-action="page" data-id="${page - 1}" ${
    page <= 0 ? 'disabled' : ''
  }>Previous</button><span>${page + 1} / ${Math.max(
    1,
    Math.ceil(total / size)
  )}</span><button type="button" class="btn small" data-action="page" data-id="${page + 1}" ${
    page >= Math.ceil(total / size) - 1 ? 'disabled' : ''
  }>Next</button></div>`;

export const status = (a, s) =>
  s
    ? s.score != null
      ? 'Graded'
      : new Date(s.submittedAt) > new Date(a.due)
      ? 'Late Submission'
      : 'Submitted'
    : new Date() > new Date(a.due)
    ? 'Overdue'
    : 'Pending';

export const badge = (s) =>
  `<span class="badge ${
    ['Graded', 'Submitted', 'Active', 'Completed', 'present'].includes(s)
      ? 'success'
      : ['Overdue', 'Inactive', 'Late Submission', 'absent'].includes(s)
      ? 'danger'
      : s === 'Pending' ? 'qa-pending' : 'qa-info'
  }">${e(s)}</span>`;

export const downloadButton = (file, kind, id) =>
  file ? button('Download ' + e(file.name), 'download', `${kind}:${id}`, 'text-link') : '';

export const subjects = ['MAPEH', 'English', 'Mathematics', 'Science', 'Araling Panlipunan', 'Filipino'];

export const titles = {
  dashboard: 'Dashboard',
  subjects: 'Subjects',
  assignments: 'Assignments',
  modules: 'Modules',
  grades: 'Grades',
  classes: 'Classes',
  messages: 'Messages',
  teachers: 'Teachers',
  calendar: 'Calendar',
  announcements: 'Announcements',
  users: 'Accounts',
  audit: 'Activity Log',
  profile: 'Profile',
};

const adminOverview = ['dashboard', 'Overview', 'dashboard'];
const adminGroups = [
  { title: 'Academic Management', symbol: 'studentCap', entries: [
    ['setup', 'Academic Setup', 'classes'],
    ['enrollment', 'Enrollment', 'users'],
    ['classes', 'Classes & Scheduling', 'classes'],
  ] },
  { title: 'Learning Management', symbol: 'modules', entries: [
    ['curriculum', 'Curriculum Library', 'modules'],
    ['releases', 'Class Releases', 'assignments'],
  ] },
  { title: 'User Management', symbol: 'users', entries: [
    ['students', 'Students & Parents', 'users'],
    ['teachers', 'Teachers', 'teachers'],
    ['users', 'All Accounts', 'users'],
  ] },
  { title: 'Communication', symbol: 'messages', entries: [
    ['announcements', 'Announcements', 'announcements'],
    ['calendar', 'Calendar', 'calendar'],
    ['messages', 'Messages', 'messages'],
    ['moderation', 'Moderation', 'check'],
  ] },
  { title: 'Administration', symbol: 'settings', entries: [
    ['reports', 'Reports', 'reports'],
    ['audit', 'Activity Log', 'audit'],
    ['settings', 'Backup & Settings', 'settings'],
  ] },
];

export const menus = {
  student: [
    ['dashboard', 'My Day', 'dashboard'],
    ['subjects', 'My Subjects', 'modules'],
    ['modules', 'Learning Library', 'modules'],
    ['assignments', 'Assignments', 'assignments'],
    ['grades', 'My Progress', 'grades'],
    ['calendar', 'Calendar', 'calendar'],
    ['announcements', 'School Updates', 'announcements'],
    ['messages', 'Messages', 'messages'],
  ],
  teacher: [
    ['dashboard', 'Overview', 'dashboard'],
    ['releases', 'Activity Releases', 'assignments'],
    ['classes', 'My Classes', 'classes'],
    ['modules', 'Learning Materials', 'modules'],
    ['assignments', 'Assignments', 'assignments'],
    ['grades', 'Gradebook', 'grades'],
    ['calendar', 'Calendar', 'calendar'],
    ['announcements', 'School Updates', 'announcements'],
    ['messages', 'Messages', 'messages'],
  ],
  parent: [
    ['dashboard', 'My Child', 'dashboard'],
    ['grades', 'Progress & Feedback', 'grades'],
    ['calendar', 'Calendar', 'calendar'],
    ['announcements', 'School Updates', 'announcements'],
    ['messages', 'Messages', 'messages'],
  ],
  admin: [adminOverview, ...adminGroups.flatMap(group => group.entries)],
};

Object.assign(titles, {
  dashboard: 'Overview',
  students: 'Students & Parents',
  settings: 'Backup & Settings',
  reports: 'Reports',
  moderation: 'Moderation',
  grades: 'Progress & grades',
  modules: 'Learning Library',
  users: 'All Accounts',
});

// Renders the authenticated app shell (sidebar navigation, topbar, main outlet, and footer)
export function shell(ctx, content) {
  const d = ctx.data;
  const r = d.user.role;
  const seen = readKeys(d.user.id);
  const unread = notifications(d).filter(item => !seen.has(item.key)).length;
  const label = menus[r].find((m) => m[0] === ctx.route)?.[1] || titles[ctx.route];

  function navLink([route, title, symbol]) {
    const active = ctx.route === route;
    return `<a title="${e(title)}" aria-label="${e(title)}" class="nav-item ${active ? 'active' : ''}" href="#${route}" ${active ? 'aria-current="page"' : ''}>${icon(symbol)}<span>${e(title)}</span></a>`;
  }

  return `
    <button class="nav-scrim" data-action="menu" aria-label="Close navigation"></button>
    <aside id="sidebar" class="sidebar">
      <a class="brand" href="#dashboard" aria-label="Casa De Soleil home">
        ${img('2:3', 'imgLogoSmall', '', 'School crest')}
        <span><b>Casa De Soleil</b><small>CHILD DEVELOPMENT CENTER</small></span>
      </a>
      <div class="portal-label">${r.toUpperCase()} WORKSPACE</div>
      <nav aria-label="Main navigation">
        ${r === 'admin' ? navLink(adminOverview) + adminGroups.map(group => `
          <section class="admin-nav-group" aria-label="${e(group.title)}">
            <h2>${icon(group.symbol)}${e(group.title)}</h2>
            ${group.entries.map(navLink).join('')}
          </section>`).join('') : menus[r].map(navLink).join('')}

      </nav>
      <div class="sidebar-bottom">
        ${button(icon('help') + '<span>Help &amp; Support</span>', 'help', '', 'help')}
        <div class="sidebar-person">
          <span class="avatar">${e(d.user.name.charAt(0))}</span>
          <span><b>${e(d.user.name)}</b><small>${r.charAt(0).toUpperCase() + r.slice(1)}</small></span>
          <button type="button" data-action="logout" class="icon-btn" aria-label="Sign out">${icon('logout')}</button>
        </div>
      </div>
    </aside>
    <div class="workspace">
      <header class="topbar">
        <button class="mobile-menu" data-action="menu" aria-label="Toggle navigation">☰</button>
        <button class="qa-sidebar-toggle" data-action="sidebar-width" title="Toggle sidebar width" aria-label="Toggle sidebar width" aria-pressed="${typeof document !== 'undefined' && document.body.classList.contains('qa-compact')}">☰</button>
        <div class="breadcrumb"><span>Your workspace</span><h1>${label}</h1></div>
        <div class="header-actions">
          <span class="header-date">${new Date().toLocaleDateString('en-PH', {
            weekday: 'short',
            month: 'short',
            day: 'numeric',
          })}</span>
          <button type="button" class="top-icon qa-notice" data-action="notifications" title="Notifications" aria-label="Notifications, ${unread} unread">${icon('bell')}${unread ? '<sup>'+unread+'</sup>' : ''}</button>
          <button data-action="profile-menu" class="profile-button" aria-label="Open profile menu">
            <span class="avatar">${e(d.user.name.charAt(0))}</span>
          </button>
        </div>
        <div id="profile-menu" class="profile-menu hidden">
          <a href="#profile">My profile</a>
          <a href="#calendar">Calendar</a>
          ${button('Sign out', 'logout', '', '')}
        </div>
      </header>
      <main id="main" class="main" tabindex="-1">${enrollmentBanner(d)}${content}</main>
      <footer class="workspace-footer">
        <span>Casa De Soleil · Growing bright futures</span>
        <span>${ctx.api.mode === 'demo' ? 'Sample data · browser demo' : 'Connected to school server'}</span>
      </footer>
    </div>
  `;
}

// Renders either the compact dashboard calendar widget or the full-page monthly calendar grid
export function calendar(ctx, large = false) {
  const m = ctx.month;
  const year = m.getFullYear();
  const month = m.getMonth();
  const start = new Date(year, month, 1).getDay();
  const count = new Date(year, month + 1, 0).getDate();
  const d = ctx.data;
  const marks = [...d.events.map((ev) => ev.date), ...d.assignments.map((a) => a.due.slice(0, 10))];

  const days = Array.from({ length: count }, (_, i) => {
    const date = `${year}-${String(month + 1).padStart(2, '0')}-${String(i + 1).padStart(2, '0')}`;
    const eventTags = large
      ? d.events
          .filter((ev) => ev.date === date)
          .map((ev) => `<small>${e(ev.title)}</small>`)
          .join('')
      : '';

    return `<button data-action="day" data-id="${date}" class="calendar-day ${date === today() ? 'today' : ''} ${
      marks.includes(date) ? 'has-event' : ''
    }" aria-label="${fmt(date)}">${i + 1}${eventTags}</button>`;
  }).join('');

  return `
    <section class="calendar ${large ? 'large-calendar' : 'card'}">
      <div class="calendar-heading">
        <button type="button" class="icon-btn" data-action="month" data-id="-1" aria-label="Previous month">${img(
          '15:220',
          'imgIconArrowLeft'
        )}</button>
        <button data-action="calendar">${m.toLocaleDateString('en', { month: 'long', year: 'numeric' })}</button>
        <button type="button" class="icon-btn" data-action="month" data-id="1" aria-label="Next month">${img(
          '15:220',
          'imgIconArrowRight'
        )}</button>
      </div>
      <div class="calendar-grid">
        ${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((n) => `<span class="day-name">${n}</span>`).join('')}
        ${'<span></span>'.repeat(start)}
        ${days}
      </div>
    </section>
  `;
}