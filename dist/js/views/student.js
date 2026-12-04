// dist/js/views/student.js

import {
  e,
  button,
  select,
  table,
  empty
} from '../components/ui.js';

import {
  ACTIVITY_TABS,
  buildStudentActivityRows,
  filterStudentActivityRows,
  countStudentActivities
} from '../shared/student-workflow.js';

const EMPTY_MESSAGES = {
  todo: 'You have no activities to complete for these filters.',
  submitted: 'No submitted activities match these filters.',
  graded: 'No graded activities match these filters.',
  closed: 'No closed activities match these filters.'
};

function formatDateTime(value) {
  if (!value) return 'Not specified';

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return 'Not specified';
  }

  return date.toLocaleString('en-PH', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit'
  });
}

function activityType(assignment) {
  if (assignment.kind === 'quiz') {
    return 'Online quiz';
  }

  if (assignment.category === 'performance') {
    return 'Performance task';
  }

  return 'Written activity';
}

function statusBadge(state) {
  const tone =
    state.tab === 'graded'
      ? 'success'
      : state.tab === 'closed'
        ? 'danger'
        : '';

  return `
    <span class="badge ${tone}">
      ${e(state.label)}
    </span>

    ${state.badges.map(label => `
      <span class="badge danger">
        ${e(label)}
      </span>
    `).join('')}
  `;
}

function activityAction(row) {
  const { assignment, state } = row;

  let label = 'Open activity';

  if (state.tab === 'graded') {
    label = 'View feedback';
  } else if (state.tab === 'submitted') {
    label = 'View submission';
  } else if (state.tab === 'closed') {
    label = 'View details';
  } else if (assignment.kind === 'quiz') {
    label = 'View quiz';
  }

  return button(
    label,
    'student-activity-open',
    assignment.id,
    'btn small'
  );
}

function activityRow(row) {
  const { assignment, submission, state } = row;

  const score = state.isGraded
    ? `${submission.score} / ${assignment.maxScore}`
    : '—';

  return [
    `
      <b>${e(assignment.title)}</b>
      <small class="block">
        ${e(activityType(assignment))}
      </small>
    `,
    e(assignment.subject),
    `Quarter ${e(assignment.quarter)}`,
    e(formatDateTime(assignment.due)),
    statusBadge(state),
    e(score),
    activityAction(row)
  ];
}

function activityTabs(selectedTab, counts) {
  return `
    <div class="toolbar" role="group" aria-label="Activity status">
      ${ACTIVITY_TABS.map(tab => `
        <button
          type="button"
          class="btn ${selectedTab === tab.id ? 'primary' : ''}"
          data-action="student-activity-tab"
          data-id="${tab.id}"
          aria-pressed="${selectedTab === tab.id}"
        >
          ${e(tab.label)} (${counts[tab.id]})
        </button>
      `).join('')}
    </div>
  `;
}

function filters(ctx, subjects, subject, quarter) {
  return `
    <div class="toolbar">
      ${select(
        'Subject',
        'studentSubject',
        [
          ['', 'All subjects'],
          ...subjects.map(name => [name, name])
        ],
        subject,
        'data-action="student-subject-filter"'
      )}

      ${select(
        'Quarter',
        'studentQuarter',
        [
          ['', 'All quarters'],
          ...[1, 2, 3, 4].map(number => [
            number,
            `Quarter ${number}`
          ])
        ],
        quarter,
        'data-action="student-quarter-filter"'
      )}
    </div>
  `;
}

/**
 * Student assignment page.
 *
 * Receives the same ctx object used by the existing application.
 * Data must already be filtered by the server's enrollment rules.
 */
export function studentAssignments(ctx) {
  const d = ctx.data;

  if (d?.user?.role !== 'student') {
    return empty('This page is available to students only.');
  }

  const rows = buildStudentActivityRows(d);

  const subjects = [
    ...new Set(
      (d.gradeSubjects || [])
        .map(subject => subject.name)
        .filter(Boolean)
    )
  ].sort((a, b) => a.localeCompare(b));

  const subject = subjects.includes(ctx.studentSubject)
    ? ctx.studentSubject
    : '';

  const quarter = ['1', '2', '3', '4'].includes(
    String(ctx.studentQuarter)
  )
    ? String(ctx.studentQuarter)
    : '';

  const selectedTab = ACTIVITY_TABS.some(
    tab => tab.id === ctx.studentActivityTab
  )
    ? ctx.studentActivityTab
    : 'todo';

  // Counts reflect the selected subject and quarter.
  // Apply the selected tab only after calculating those counts.
  const filteredRows = filterStudentActivityRows(rows, {
    subject,
    quarter
  });

  const counts = countStudentActivities(filteredRows);

  const visibleRows = filterStudentActivityRows(filteredRows, {
    tab: selectedTab
  });

  const pageSize = 8;
  const pageCount = Math.max(
    1,
    Math.ceil(visibleRows.length / pageSize)
  );

  const requestedPage = Number(ctx.studentActivityPage);

  const page = Number.isInteger(requestedPage)
    ? Math.min(Math.max(0, requestedPage), pageCount - 1)
    : 0;

  const pageRows = visibleRows.slice(
    page * pageSize,
    page * pageSize + pageSize
  );

  const selectedLabel = ACTIVITY_TABS.find(
    tab => tab.id === selectedTab
  ).label;

  return `
    <div class="page-intro">
      <div>
        <p class="eyebrow">ONE STEP AT A TIME</p>
        <h2>Your activities</h2>
        <p>
          Find your next task, check submitted work,
          and read your teacher’s feedback.
        </p>
      </div>

      <a class="btn" href="#modules">
        Open learning library
      </a>
    </div>

    <section class="panel">
      ${filters(ctx, subjects, subject, quarter)}

      ${activityTabs(selectedTab, counts)}

      <div aria-live="polite" aria-atomic="true">
        <p class="muted note">
          ${visibleRows.length}
          ${visibleRows.length === 1 ? 'activity' : 'activities'}
          · ${e(selectedLabel)}
        </p>
      </div>

      ${
        visibleRows.length
          ? table(
              [
                'Activity',
                'Subject',
                'Quarter',
                'Deadline',
                'Status',
                'Score',
                ''
              ],
              pageRows.map(activityRow)
            )
          : empty(EMPTY_MESSAGES[selectedTab])
      }

      ${
        visibleRows.length
          ? `
            <div class="pagination">
              <button
                type="button"
                class="btn small"
                data-action="student-activity-page"
                data-id="${page - 1}"
                ${page === 0 ? 'disabled' : ''}
              >
                Previous
              </button>

              <span>${page + 1} / ${pageCount}</span>

              <button
                type="button"
                class="btn small"
                data-action="student-activity-page"
                data-id="${page + 1}"
                ${page >= pageCount - 1 ? 'disabled' : ''}
              >
                Next
              </button>
            </div>
          `
          : ''
      }

      <p class="muted note">
        Deadlines are shown in your local time.
        Submitted work stays under Submitted or Graded
        after its deadline.
      </p>
    </section>
  `;
}