import { formatScheduleTime } from '../shared/timetable.js';
import { e, img, button, empty, table, fmt, calendar } from '../components/ui.js';
import { canMessage } from '../shared/domain.js';

export function messages(ctx) {
  const d = ctx.data;

  const contacts = d.users.filter(user =>
    canMessage(d, d.user, user)
  );

  const selected = contacts.find(
    user => user.id === ctx.contact
  );

  const thread = selected
    ? d.messages
        .filter(message =>
          message.status === 'visible' &&
          (
            (
              message.from === selected.id &&
              message.to === d.user.id
            ) ||
            (
              message.from === d.user.id &&
              message.to === selected.id
            )
          )
        )
        .sort((left, right) =>
          new Date(left.createdAt) - new Date(right.createdAt) ||
          left.id.localeCompare(right.id)
        )
    : [];

  const searchTerm = (ctx.search || '').toLowerCase();

  const filteredContacts = contacts
    .filter(user =>
      user.name.toLowerCase().includes(searchTerm)
    )
    .map(user => {
      const unread = d.messages.filter(message =>
        message.from === user.id &&
        message.to === d.user.id &&
        message.status === 'visible' &&
        !message.readAt
      ).length;

      return `
        <button
          class="contact ${selected?.id === user.id ? 'selected' : ''}"
          data-action="contact-select"
          data-id="${e(user.id)}"
        >
          ${img('201:1507', 'imgProfile1')}
          <span>
            ${e(user.name)}
            <small>
              ${e(user.role)}
              ${unread ? ` · ${unread} unread` : ''}
            </small>
          </span>
        </button>
      `;
    })
    .join('');

  const bubbles = thread.map(message => {
    const outgoing = message.from === d.user.id;

    const timestamp = new Date(
      message.createdAt
    ).toLocaleString('en-PH', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });

    return `
      <div class="bubble-row ${outgoing ? 'outgoing' : ''}">
        ${
          !outgoing
            ? img('201:1507', 'imgProfile1')
            : ''
        }

        <div class="bubble">
          <p class="prewrap">${e(message.body)}</p>
          <time>${e(timestamp)}</time>
          ${
            outgoing
              ? `<small>${message.readAt ? 'Read' : 'Sent'}</small>`
              : ''
          }
        </div>
      </div>
    `;
  }).join('');

  return `
    <section class="messenger">
      <aside class="contacts">
        <label class="contact-search">
          ${img('201:1507', 'imgSearch')}
          <input
            id="contact-search"
            placeholder="Search"
            aria-label="Search contacts"
            value="${e(ctx.search || '')}"
          >
        </label>

        ${filteredContacts || empty('No assigned contacts.')}
      </aside>

      <div class="conversation">
        <header>
          ${
            selected
              ? `${img('201:1507', 'imgProfile1')}
                 <strong>${e(selected.name)}</strong>`
              : 'Select a conversation'
          }
        </header>

        <div class="conversation-body" id="conversation-body">
          ${
            selected
              ? bubbles || empty(
                  'Start a conversation with your assigned contact.'
                )
              : empty(
                  'Teacher-led communication keeps school conversations focused and supervised.'
                )
          }
        </div>

        ${
          selected
            ? `
              <form id="message-form" class="message-compose">
                <input
                  type="hidden"
                  name="to"
                  value="${e(selected.id)}"
                >

                <input
                  type="hidden"
                  name="requestId"
                  value="${crypto.randomUUID()}"
                >

                <input
                  name="body"
                  aria-label="Message"
                  placeholder="Write a message…"
                  required
                  maxlength="4000"
                  autocomplete="off"
                >

                <button type="submit" class="btn primary">
                  Send
                </button>

                <p class="form-error" role="alert"></p>
              </form>
            `
            : ''
        }

        <p class="moderation-note">
          School administrators can review and moderate messages.
        </p>
      </div>
    </section>
  `;
}

export function announcements(ctx) {
  const d = ctx.data;
  const staff = ['teacher', 'admin'].includes(d.user.role);

  const items = d.announcements
    .map(
      (a) => `
      <article class="card announcement">
        <div class="toolbar">
          <h2>${e(a.title)}</h2>
          ${
            staff && (d.user.role === 'admin' || a.authorId === d.user.id)
              ? button('Remove', 'announcement-delete', a.id, 'text-link')
              : ''
          }
        </div>
        <p class="muted">${a.classId ? e(d.classes.find((c) => c.id === a.classId)?.name) : 'School-wide'} · ${fmt(
        a.createdAt
      )}</p>
        <p class="prewrap">${e(a.body)}</p>
      </article>`
    )
    .join('');

  return `
    <div class="toolbar">
      <h2>School & class updates</h2>
      ${staff ? button('+ Announcement', 'announcement-new', '', 'btn primary') : ''}
    </div>
    <div class="announcement-list">${items || empty('No announcements yet.')}</div>
  `;
}

export function calendarView(ctx) {
  const d = ctx.data;

  const dayNames = [
    'Sunday',
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Friday',
    'Saturday'
  ];

  const rows = (d.teachingAssignments || []).map(assignment => {
    const section = d.classes.find(
      item => item.id === assignment.sectionId
    );

    const subject = d.gradeSubjects.find(
      item => item.id === assignment.subjectId
    );

    const teacher = d.users.find(
      item => item.id === assignment.teacherId
    );

    const days = (assignment.days || [])
      .map(day => dayNames[Number(day)])
      .filter(Boolean)
      .join(', ');

    return [
      e(section?.name || 'Section'),
      e(subject?.name || 'Subject'),
      e(teacher?.name || 'Assigned teacher'),
      e(days || 'Not scheduled'),
      e(formatScheduleTime(assignment.time) || 'Not set'),
      e(assignment.room || section?.room || 'Not set')
    ];
  });

  return `
    <div class="toolbar">
      <h2>School calendar</h2>
      ${button('Today', 'calendar-today')}
      ${
        ['teacher', 'admin'].includes(d.user.role)
          ? button(
              '+ Event',
              'event-new',
              '',
              'btn primary'
            )
          : ''
      }
    </div>

    <p class="muted">
      Event dates and times use Philippine time.
    </p>

    <div class="card calendar-panel">
      ${calendar(ctx, true)}
    </div>

    <section class="card section-panel">
      <h2>Regular class schedules</h2>
      ${
        rows.length
          ? table(
              [
                'Section',
                'Subject',
                'Teacher',
                'Days',
                'Time',
                'Room'
              ],
              rows
            )
          : empty('No teaching schedules are configured yet.')
      }
    </section>
  `;
}

export function teachers(ctx) {
  const d = ctx.data;

  const cards = d.users
    .filter((u) => u.role === 'teacher')
    .map((u) => {
      const initials = u.name
        .split(/[, ]+/)
        .map((n) => n[0])
        .slice(0, 2)
        .join('');

      return `
        <button class="teacher-card" data-action="user-edit" data-id="${u.id}">
          <span class="teacher-avatar">${e(initials)}</span>
          <h2>${e(u.name)}</h2>
          <p>${e(u.subject || 'Teacher')}</p>
          <span class="badge ${u.active ? 'success' : ''}">${u.active ? 'Active' : 'Inactive'}</span>
          <div class="teacher-card-footer">
            ${d.classes.filter((c) => c.teacherId === u.id).length} assigned classes <span>View profile</span>
          </div>
        </button>`;
    })
    .join('');

  return `
    <div class="page-intro">
      <div>
        <p class="eyebrow">THE PEOPLE BEHIND THE PROGRESS</p>
        <h2>A team that helps them shine.</h2>
        <p>Your teachers and their learning communities.</p>
      </div>
      ${button('Add teacher', 'teacher-new', '', 'btn primary')}
    </div>
    <section class="teachers-grid">${cards}</section>
  `;
}

export const users = (ctx) => `
  <div class="toolbar">
    <h2>School accounts</h2>
    ${button('+ Account', 'user-new', '', 'btn primary')}
  </div>
  ${table(
    ['Name', 'Username', 'Role', 'Status', ''],
    ctx.data.users.map((u) => [
      e(u.name),
      e(u.username),
      e(u.role),
      u.active ? 'Active' : 'Inactive',
      button('Edit', 'user-edit', u.id, 'btn small'),
    ])
  )}
`;

export const audit = (ctx) =>
  table(
    ['Time', 'Account', 'Action', 'Record'],
    ctx.data.audit.map((a) => [new Date(a.at).toLocaleString('en-PH'), e(a.actor), e(a.action), e(a.target)])
  );

export function profile(ctx) {
  const u = ctx.data.user;
  return `
    <section class="card section-panel profile-panel">
      ${img('15:220', 'imgProfile')}
      <h2>${e(u.name)}</h2>
      <dl>
        <dt>Username</dt>
        <dd>${e(u.username)}</dd>
        <dt>Portal</dt>
        <dd>${e(u.role)}</dd>
        <dt>Account</dt>
        <dd>Active</dd>
      </dl>
      <p class="muted">Contact your school administrator to update your account or reset your password.</p>
      ${button('Log out', 'logout', '', 'btn primary')}
    </section>
  `;
}