import { formatScheduleTime } from './shared/timetable.js';
import { notifications, readKeys } from './shared/notifications.js';
import { icon } from './components/icons.js';
    import {
    academicSetup,
    enrollmentPage,
    curriculumPage,
    releasePage,
    learningPage,
    subjectsPage,
    schoolController
    } from './views/school.js';


    import {
    overview,
    directory,
    moderation,
    reports,
    settings,
    reportRows,
    csv
    } from './views/overview.js';

    import { studentAssignments } from './views/student.js';
    import { Api } from './api.js';
    import { DEMO_PASSWORD } from './shared/seed.js';
    import { gradeSummary, canRemoveWithHistory } from './shared/domain.js';

    import {
    ACTIVITY_TABS,
    getStudentActivityState,
    findStudentDraft,
    getStudentSubmissionHistory
    } from './shared/student-workflow.js';

    import {
    e,
    img,
    button,
    field,
    area,
    select,
    table,
    fmt,
    empty,
    menus,
    shell,
    downloadButton,
    percent,
    today
    } from './components/ui.js';

    import { home } from './views/home.js';
    import { assignments, grades, classes } from './views/academic.js';

    import {
    messages,
    announcements,
    calendarView,
    audit,
    profile
    } from './views/community.js';

    import { downloadAttachment } from './components/file-download.js';

    const api = new Api();
    const root = document.querySelector('#app');
    const modal = document.querySelector('#modal');

    const ctx = {
    api,
    data: null,
    route: '',
    month: new Date(),
    page: 0,
    filter: '',
    child: '',
    contact: '',
    search: '',
    classId: '',
    attendanceDate: '',
    studentSubject: '',
    studentQuarter: '',
    studentActivityTab: 'todo',
    studentActivityPage: 0
    };

    const views = {
    setup: academicSetup,
    enrollment: enrollmentPage,
    curriculum: curriculumPage,
    releases: releasePage,
    dashboard: overview,
    students: directory,
    moderation,
    reports,
    settings,
    modules: learningPage,
    assignments: context =>
        context.data.user.role === 'student'
        ? studentAssignments(context)
        : assignments(context),
    subjects: subjectsPage,
    grades,
    classes,
    messages,
    announcements,
    calendar: calendarView,
    teachers: directory,
    users: directory,
    audit,
    profile
    };

    const allowed = {
    student: [
        'grades', 'dashboard', 'subjects', 'assignments', 'modules',
        'messages', 'announcements', 'calendar', 'profile'
    ],
    teacher: [
        'releases', 'dashboard', 'grades', 'classes', 'messages',
        'modules', 'assignments', 'announcements', 'calendar', 'profile'
    ],
    parent: [
        'dashboard', 'messages', 'grades',
        'announcements', 'calendar', 'profile'
    ],
    admin: [
        'setup', 'enrollment', 'curriculum', 'releases', 'dashboard',
        'students', 'moderation', 'reports', 'settings', 'messages',
        'teachers', 'users', 'classes', 'grades', 'assignments',
        'modules', 'announcements', 'calendar', 'audit', 'profile'
    ]
    };

    let previousFocus;
    let toastTimer;
    let loginRole = 'student';
    let refreshInProgress = false;

    const school = schoolController({
    ctx,
    open,
    close,
    form,
    apply,
    render,
    readFile,
    toast
    });

    function toast(message) {
    const element = document.querySelector('#toast');
    if (!element) return;

    element.textContent = message;
    element.classList.add('visible');
    clearTimeout(toastTimer);

    toastTimer = setTimeout(() => {
        element.classList.remove('visible');
    }, 4500);
    }

    function resetStudentFilters() {
    Object.assign(ctx, {
        studentSubject: '',
        studentQuarter: '',
        studentActivityTab: 'todo',
        studentActivityPage: 0
    });
    }

    function resetPageFilters() {
    Object.assign(ctx, {
        page: 0,
        filter: '',
        classId: '',
        directoryGrade: '', directorySubject: '', directoryOrder: 'asc',
        accountStatus: '',
        familyTab: 'student',
        directorySearch: '',
        directoryRole: '',
        schoolYear: '',
        schoolGrade: '',
        schoolSubject: '',
        schoolQuarter: '',
        gradeYear: '',
        gradeQuarter: '',
        activityQuarter: '',
        activitySection: ''

    });

    ctx.teacherWorkStatus = '';

    resetStudentFilters();
    }

    function resetSessionView() {
    resetPageFilters();

    Object.assign(ctx, {
        child: '',
        contact: '',
        search: '',
        attendanceDate: '',
        selectedDate: '',
        month: new Date()
    });

    document.body.classList.remove('nav-open');
    }

    function render() {
    if (!ctx.data) {
        root.innerHTML = home();
        return;
    }

    const role = ctx.data.user.role;
    const defaultRoute = menus[role][0][0];
    let route = location.hash.slice(1) || defaultRoute;

    if (!allowed[role].includes(route)) {
        route = defaultRoute;
        history.replaceState(null, '', `#${route}`);
        toast('That page is not available for your role.');
    }

    ctx.route = route;
    root.innerHTML = shell(ctx, views[route](ctx));

    const thread = document.querySelector('#conversation-body');
    if (thread) thread.scrollTop = thread.scrollHeight;
    }

    function navigate(route) {
    if (location.hash === `#${route}`) {
        render();
    } else {
        location.hash = route;
    }
    }

    function attendanceForm() {
    return document.querySelector('#attendance-form');
    }

    function attendanceHasChanges() {
    return attendanceForm()?.dataset.dirty === 'true';
    }

    function attendanceSaving() {
    return attendanceForm()?.dataset.submitting === 'true';
    }

    function allowAttendanceLeave() {
    if (attendanceSaving()) {
        toast('Please wait for attendance to finish saving.');
        return false;
    }

    if (!attendanceHasChanges()) return true;

    if (!window.confirm('Discard unsaved attendance changes?')) {
        return false;
    }

    attendanceForm().dataset.dirty = 'false';
    return true;
    }

    window.addEventListener('hashchange', () => {
    if (document.querySelector('.student-activity-workspace form[data-submitting="true"]') || !allowAttendanceLeave() || !allowDiscard(document.querySelector('.board-editor')) || !allowDiscard(document.querySelector('#main #submission-form'))) {
        history.replaceState(null, '', `#${ctx.route || 'classes'}`);
        return;
    }

    resetPageFilters();
    document.body.classList.remove('nav-open');
    render();
    window.scrollTo(0, 0);
    });

    function allowDiscard(form) {
      return !form?.dataset.unsaved || window.confirm('Leave without saving your changes?');
    }

    function modalBusy() {
    return !!document.querySelector('#modal [data-submitting="true"], .student-activity-workspace form[data-submitting="true"]');
    }

    function open(title, content, className = '') {
    if (!modal.open) previousFocus = document.activeElement;

    modal.className = className;
    modal.innerHTML = `
        <header class="modal-heading">
        <h2 id="modal-title">${e(title)}</h2>
        <button type="button" class="close"
            data-action="close" aria-label="Close dialog">×</button>
        </header>
        <div class="modal-content">${content}</div>
    `;

    if (!modal.open) modal.showModal();
    }

    function close() {
    modal.close();
    if (previousFocus?.isConnected) previousFocus.focus?.();
    }

    modal.addEventListener('cancel', event => {
    if (modalBusy() || !allowDiscard(modal.querySelector('form'))) event.preventDefault();
    });

    modal.addEventListener('click', event => {
    if (event.target !== modal || modalBusy()) return;

    const rect = modal.getBoundingClientRect();

    if (
        event.clientX < rect.left ||
        event.clientX > rect.right ||
        event.clientY < rect.top ||
        event.clientY > rect.bottom
    ) {
        if (allowDiscard(modal.querySelector('form'))) close();
    }
    });

    function form(title, id, body, extra = '', saveLabel = 'Save') {
    open(title, `
        <form id="${e(id)}">
        ${body}
        <p class="form-error" role="alert"></p>
        <div class="form-actions">
            ${extra}
            ${button('Cancel', 'close')}
            <button type="submit" class="btn primary">
            ${e(saveLabel)}
            </button>
        </div>
        </form>
    `);
    }

    const hidden = (name, value) =>
    `<input type="hidden" name="${e(name)}" value="${e(value ?? '')}">`;

    const classOptions = (includeGlobal = false) => [
    ...(includeGlobal && ctx.data.user.role === 'admin'
        ? [['', 'School-wide']]
        : []),
    ...ctx.data.classes.map(item => [item.id, item.name])
    ];

    const fileField = () => `
    <label class="field">
        Attach file (optional, maximum 2 MB)
        <input type="file" name="attachment" accept=".pdf,.png,.jpg,.jpeg,.txt">
    </label>
    `;

    function localDateTime(value) {
    if (!value) return 'Not set';

    const date = new Date(value);

    return Number.isNaN(date.getTime())
        ? 'Invalid date'
        : date.toLocaleString('en-PH');
    }

    function loginChoice() {
        if (!modal.open) previousFocus = document.activeElement;

        const portals = [
            ['student', 'Student Login', 'Access lessons, activities, and grades.', 'studentCap'],
            ['teacher', 'Teacher Login', 'Manage classes and learning materials.', 'teachers'],
            ['parent', 'Parent Login', 'Monitor your child’s academic progress.', 'users']
        ];

        modal.className = 'role-dialog';
        modal.innerHTML = `
            <h2 id="modal-title">Select Your Role</h2>
            <button type="button" class="close" data-action="close" aria-label="Close">×</button>
            <p class="portal-intro">Choose your role to access the learning portal.</p>
            <div class="portal-options">
                ${portals.map(([role, title, description, symbol]) => `
                    <button type="button" class="portal-card" data-action="login-role" data-id="${role}">
                        <span class="portal-symbol">${icon(symbol)}</span>
                        <span><strong>${title}</strong><small>${description}</small></span>
                        <span aria-hidden="true" class="portal-arrow">›</span>
                    </button>
                `).join('')}
            </div>
            <button type="button" class="portal-admin" data-action="login-role" data-id="admin">
                ${icon('portalShield')} Administrator Login
            </button>
        `;

        if (!modal.open) modal.showModal();
    }

    function login(role) {
    loginRole = role;

    open(`${role} log in`, `
        <form id="login-form">
        ${api.mode === 'demo' ? `
            <div class="demo-credentials">
            Browser demo · sample accounts only<br>
            Username: <code>${e(role)}</code><br>
            Password: <code>${e(DEMO_PASSWORD)}</code>
            ${button('Fill demo credentials', 'fill-login', '', 'text-link block')}
            ${role === 'student'
                ? button('Try Grade 5 student', 'fill-grade5', '', 'text-link block')
                : ''}
            </div>
        ` : ''}
        ${field(
            'User', 'username', '', 'text',
            'required autocomplete="username" maxlength="60"'
        )}
        ${field(
            'Password', 'password', '', 'password',
            'required autocomplete="current-password"'
        )}
        <p class="form-error" role="alert"></p>
        <button class="submit-login" type="submit">LOG IN</button>
        ${button('Choose another portal', 'login-choice', '', 'login-back')}
        </form>
    `, 'login-dialog');

    modal.querySelector('.modal-heading').insertAdjacentHTML(
        'afterbegin',
        img('15:112', 'imgLogoSmall')
    );
    }

    async function apply(action, payload, message = 'Saved successfully.') {
    let next;

    switch (action) {
        case 'submission.save':
        next = await api.submitAssignment(payload);
        break;

        case 'student.draft.save':
        next = await api.saveAssignmentDraft(payload);
        break;

        case 'student.draft.delete':
        next = await api.deleteAssignmentDraft(payload);
        break;

        case 'school.quiz.start':
        next = await api.startQuiz(payload.releaseId);
        break;

        case 'school.quiz.submit':
        next = await api.submitQuiz(payload);
        break;

        default:
        next = await api.action(action, payload);
        break;
    }

    ctx.data = next;
    if (!action.startsWith('student.draft.')) render();

    if (message) toast(message);
    }

    function assignmentInfo(assignment) {
    return `
        <p class="muted">
        ${e(assignment.subject)} · Quarter ${e(assignment.quarter)}
        · ${e(assignment.maxScore)} points
        </p>
        <p class="muted">
        Due: ${e(localDateTime(assignment.due))}
        ${assignment.closesAt
            ? `<br>Closes: ${e(localDateTime(assignment.closesAt))}`
            : ''}
        </p>
        <p class="lesson-body prewrap">${e(assignment.instructions || '')}</p>
        ${assignment.rubric ? `
        <h3>Rubric</h3>
        <p class="prewrap">${e(assignment.rubric)}</p>
        ` : ''}
        ${downloadButton(assignment.file, 'assignment', assignment.id)}
    `;
    }

    function submissionHistoryMarkup(assignmentId, studentId) {
    const history = getStudentSubmissionHistory(
        ctx.data.submissionHistory || [],
        assignmentId,
        studentId
    );

    if (!history.length) {
        return `
        <p class="muted note">
            No saved submission versions yet. Existing work is added
            to history when it is next replaced.
        </p>
        `;
    }

    return `
        <details class="event-detail">
        <summary>Submission history (${history.length})</summary>
        ${history.map(version => `
            <section class="event-detail">
            <h4>Version ${e(version.version)}</h4>
            <p class="muted">
                Submitted: ${e(localDateTime(version.submittedAt))}
            </p>
            <p class="lesson-body prewrap">${e(version.text || '')}</p>
            ${version.file
                ? button(
                    `Download ${e(version.file.name)}`,
                    'history-download',
                    version.id,
                    'btn small'
                )
                : '<p class="muted">No attachment.</p>'}
            </section>
        `).join('')}
        </details>
    `;
    }

    function submissionReceipt(assignmentId) {
    const data = ctx.data;
    const submission = data.submissions.find(item =>
        item.assignmentId === assignmentId &&
        item.studentId === data.user.id
    );
    const assignment = data.assignments.find(item => item.id === assignmentId);

    if (!submission) {
        toast('Refresh your assignments to verify the submission.');
        return;
    }

    open('Submission received', `
        <p><strong>${e(assignment?.title || 'Assignment')}</strong></p>
        <dl class="settings-details">
        <dt>Receipt ID</dt><dd>${e(submission.id)}</dd>
        <dt>Version</dt><dd>${e(submission.version ?? 1)}</dd>
        <dt>Submitted</dt>
        <dd>${e(localDateTime(submission.submittedAt))}</dd>
        <dt>Status</dt>
        <dd>${submission.score == null ? 'Awaiting teacher review' : 'Graded'}</dd>
        <dt>Attachment</dt>
        <dd>${e(submission.file?.name || 'No attachment')}</dd>
        </dl>
        <p class="muted note">
        ${api.mode === 'server'
            ? 'Your work has been saved on the school server.'
            : 'This receipt is for sample work saved in this browser only.'}
        </p>
        ${downloadButton(submission.file, 'submission', submission.id)}
        ${submissionHistoryMarkup(assignmentId, data.user.id)}
        <div class="form-actions">
        ${button('Close', 'close', '', 'btn primary')}
        </div>
    `);
    }

    function savedWorkMarkup(submission) {
    if (!submission) {
        return '<p class="muted">No submission recorded.</p>';
    }

    return `
        <h3>Your submitted work</h3>
        <p class="muted">
        Submitted: ${e(localDateTime(submission.submittedAt))}
        </p>
        <p class="lesson-body prewrap">${e(submission.text || '')}</p>
        ${downloadButton(submission.file, 'submission', submission.id)}
    `;
    }

    function studentAssignmentDialog(assignment, submission) {
  const state = getStudentActivityState(assignment, submission);

  if (!state.visible) {
    toast('This activity is not currently available.');
    return;
  }

  const isQuiz = assignment.kind === 'quiz';
  const needsRevision =
    submission?.revisionRequest?.status === 'requested';

  const graded = submission?.score != null && !needsRevision;

  const canWrite =
    !isQuiz &&
    !graded &&
    state.canSubmitWritten;

  const draft = findStudentDraft(
    ctx.data.assignmentDrafts || [],
    assignment.id,
    ctx.data.user.id
  );

  const history = submissionHistoryMarkup(
    assignment.id,
    ctx.data.user.id
  );

  const attempts = (ctx.data.quizAttempts || []).filter(item =>
    item.releaseId === assignment.id &&
    item.studentId === ctx.data.user.id
  );

  const activeAttempt = attempts.find(item =>
    !item.finishedAt &&
    new Date(item.expiresAt).getTime() > Date.now()
  );

  const canStartQuiz = isQuiz && state.quizWindowOpen && (
    Boolean(activeAttempt) ||
    attempts.length < Number(assignment.attemptLimit || 1)
  );

  const showDate = value =>
    value ? e(localDateTime(value)) : 'Not specified';

  const detail = (label, value) => `
    <div class="sa-detail">
      <dt>${e(label)}</dt>
      <dd>${value}</dd>
    </div>
  `;

  const status = needsRevision
    ? 'Revision requested'
    : graded
      ? 'Graded'
      : submission
        ? 'Submitted'
        : 'Not submitted';

  let submissionContent;

  if (isQuiz) {
    submissionContent = `
      <h3>Your quiz attempts</h3>

      <p class="muted">
        ${attempts.length} / ${e(assignment.attemptLimit || 1)}
        attempts used
        · ${e(assignment.timeLimit)} minutes per attempt
      </p>

      ${activeAttempt ? `
        <p class="sa-notice">
          Your active attempt expires
          ${showDate(activeAttempt.expiresAt)}.
        </p>
      ` : ''}

      ${attempts.length ? `
        <div class="sa-attempts">
          ${attempts.map((attempt, index) => `
            <div class="sa-attempt">
              <strong>Attempt ${index + 1}</strong>
              <span>
                ${attempt.finishedAt
                  ? `Completed ${showDate(attempt.finishedAt)}`
                  : new Date(attempt.expiresAt).getTime() > Date.now()
                    ? 'In progress'
                    : 'Time expired'}
              </span>
            </div>
          `).join('')}
        </div>
      ` : '<p class="muted">You have not started this quiz.</p>'}

      ${canStartQuiz
        ? button(
            activeAttempt ? 'Resume quiz' : 'Start quiz',
            'school-quiz',
            assignment.id,
            'btn primary'
          )
        : '<p class="sa-notice">No quiz attempt is available now.</p>'}
    `;
  } else if (canWrite) {
    submissionContent = `
      <h3>${submission ? 'Update your answer' : 'Prepare your answer'}</h3>

      ${submission ? `
        <p class="sa-notice">
          Last submitted: ${showDate(submission.submittedAt)}.
          Saving a draft does not replace your submitted work.
        </p>
      ` : ''}

      ${assignment.allowLate ? `
        <p class="muted">
          Late submissions are allowed until the activity closes.
        </p>
      ` : ''}

      <form id="submission-form">
        ${hidden('assignmentId', assignment.id)}
        ${hidden('draftRevision', draft?.revision ?? 0)}
        ${hidden('submissionVersion', submission?.version ?? 0)}

        ${area(
          'Your answer',
          'text',
          draft ? draft.text : submission?.text || '',
          'maxlength="10000"'
        )}

        <p
          id="draft-status"
          class="muted note"
          role="status"
          aria-live="polite"
        >
          ${draft
            ? `Draft restored. Saved ${showDate(draft.updatedAt)}.`
            : 'No saved draft. Save your answer to continue later.'}
        </p>

        <p class="muted note">
          Drafts save answer text only. Attachments are uploaded when
          you submit. Your teacher cannot see your draft.
        </p>

        ${fileField()}

        ${submission?.file ? `
          <p class="muted note">
            Leave the attachment empty to keep your previously
            submitted file.
          </p>
          ${downloadButton(
            submission.file,
            'submission',
            submission.id
          )}
        ` : ''}

        <p class="form-error" role="alert"></p>

        <div class="form-actions sa-form-actions">
          ${button('Save Draft', 'student-draft-save')}
          ${button(
            'Discard Draft',
            'student-draft-delete',
            '',
            'text-link'
          )}

          <button type="submit" class="btn primary">
            ${needsRevision
              ? 'Submit revision'
              : submission
                ? 'Replace submission'
                : 'Submit assignment'}
          </button>
        </div>
      </form>

      ${submission ? `
        <details class="sa-previous">
          <summary>View your currently submitted work</summary>
          ${savedWorkMarkup(submission)}
        </details>
      ` : ''}

      ${history}
    `;
  } else {
    submissionContent = `
      <h3>Your submission</h3>

      <p class="sa-notice">
        ${graded
          ? 'Your teacher has graded this work.'
          : 'Submissions are closed. Contact your teacher if you need help.'}
      </p>

      ${savedWorkMarkup(submission)}
      ${history}
    `;
  }

  const detailPage = document.querySelector('#main');
  detailPage.innerHTML = `
    <article class="student-activity-workspace">
      <button class="btn" type="button" data-action="work-back">← Back</button>
      <h2 tabindex="-1">${e(assignment.title)}</h2>
      <style>
        .student-activity-workspace .modal-heading {
          position: sticky;
          top: 0;
          z-index: 2;
          background: #fff;
          border-bottom: 1px solid #e7e1d7;
          padding: 22px clamp(18px, 4vw, 60px);
        }

        .student-activity-workspace .modal-heading h2 {
          font-size: clamp(20px, 2.5vw, 28px);
        }

        .student-activity-workspace .modal-content {
          width: 100%;
          max-width: 1500px;
          box-sizing: border-box;
          margin: 0 auto;
          padding: 28px clamp(18px, 4vw, 60px) 50px;
        }

        .student-activity-workspace .sa-context {
          color: #777168;
          margin: 0 0 20px;
        }

        .student-activity-workspace .sa-tabs {
          display: inline-flex;
          flex-wrap: wrap;
          gap: 5px;
          padding: 5px;
          border-radius: 30px;
          background: #eae5db;
          margin-bottom: 25px;
        }

        .student-activity-workspace .sa-tab {
          border: 0;
          border-radius: 25px;
          padding: 12px 24px;
          background: transparent;
          color: #625b50;
          font: inherit;
          font-weight: 700;
          cursor: pointer;
        }

        .student-activity-workspace .sa-tab[aria-selected="true"] {
          background: #795c41;
          color: #fff;
        }

        .student-activity-workspace .sa-tab:focus-visible {
          outline: 3px solid #b29458;
          outline-offset: 3px;
        }

        .student-activity-workspace .sa-layout {
          display: grid;
          grid-template-columns: minmax(0, 1fr) 320px;
          align-items: start;
          gap: 24px;
        }

        .student-activity-workspace .sa-card {
          min-width: 0;
          background: #fff;
          border: 1px solid #e7e1d7;
          border-radius: 18px;
          padding: 26px;
        }

        .student-activity-workspace .sa-card h3 {
          margin: 0 0 20px;
          font-size: 21px;
        }

        .student-activity-workspace .sa-sidebar {
          display: grid;
          gap: 20px;
        }

        .student-activity-workspace .sa-instructions {
          white-space: pre-wrap;
          overflow-wrap: anywhere;
          line-height: 1.8;
          margin-bottom: 24px;
        }

        .student-activity-workspace .sa-details {
          margin: 0;
        }

        .student-activity-workspace .sa-detail {
          padding: 13px 0;
          border-bottom: 1px solid #eee9e0;
        }

        .student-activity-workspace .sa-detail:last-child {
          border-bottom: 0;
        }

        .student-activity-workspace .sa-detail dt {
          color: #777168;
          font-size: 12px;
          margin-bottom: 5px;
        }

        .student-activity-workspace .sa-detail dd {
          margin: 0;
          font-size: 14px;
          overflow-wrap: anywhere;
        }

        .student-activity-workspace .sa-score {
          font-size: 38px;
          font-weight: 700;
          color: #795c41;
          margin: 12px 0;
        }

        .student-activity-workspace .sa-score small {
          font-size: 17px;
          font-weight: 400;
          color: #777168;
        }

        .student-activity-workspace .sa-notice {
          background: #faf3e2;
          border-left: 3px solid #bea16a;
          padding: 14px 16px;
          border-radius: 8px;
          line-height: 1.6;
          margin: 0 0 20px;
        }

        .student-activity-workspace textarea {
          min-height: 230px;
          resize: vertical;
        }

        .student-activity-workspace .sa-form-actions {
          display: flex;
          flex-wrap: wrap;
          gap: 12px;
          margin-top: 22px;
        }

        .student-activity-workspace .sa-previous {
          margin: 25px 0;
          border-top: 1px solid #e7e1d7;
          padding-top: 20px;
        }

        .student-activity-workspace .sa-previous summary {
          cursor: pointer;
          font-weight: 600;
          margin-bottom: 15px;
        }

        .student-activity-workspace .sa-attempt {
          display: flex;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 12px;
          padding: 15px 0;
          border-bottom: 1px solid #e7e1d7;
        }

        .student-activity-workspace .sa-attempts {
          margin-bottom: 24px;
        }

        .student-activity-workspace [hidden] {
          display: none !important;
        }

        @media (max-width: 900px) {
          .student-activity-workspace .sa-layout {
            grid-template-columns: 1fr;
          }
        }

        @media (max-width: 560px) {
          .student-activity-workspace .sa-card {
            padding: 20px;
          }

          .student-activity-workspace .sa-tab {
            padding: 11px 18px;
          }
        }
      </style>

      <p class="sa-context">
        ${e(assignment.subject || 'Learning activity')}
        · Quarter ${e(assignment.quarter)}
      </p>

      <div class="sa-tabs" role="tablist" aria-label="Activity sections">
        <button
          type="button"
          id="sa-instructions-tab"
          class="sa-tab"
          role="tab"
          aria-selected="true"
          aria-controls="sa-instructions-panel"
          tabindex="0"
          data-student-tab="instructions"
        >
          Instructions
        </button>

        <button
          type="button"
          id="sa-submissions-tab"
          class="sa-tab"
          role="tab"
          aria-selected="false"
          aria-controls="sa-submissions-panel"
          tabindex="-1"
          data-student-tab="submissions"
        >
          Submissions
        </button>
      </div>

      <div class="sa-layout">
        <div>
          <section
            id="sa-instructions-panel"
            class="sa-card"
            role="tabpanel"
            aria-labelledby="sa-instructions-tab"
            tabindex="0"
          >
            <h3>Instructions</h3>

            <div class="sa-instructions">${e(
              assignment.instructions || 'No instructions provided.'
            )}</div>

            ${assignment.rubric ? `
              <h3>Rubric</h3>
              <div class="sa-instructions">${e(assignment.rubric)}</div>
            ` : ''}

            ${downloadButton(
              assignment.file,
              'assignment',
              assignment.id
            )}

            ${revisionNotice(submission)}

            <div class="form-actions">
              <button
                type="button"
                class="btn primary"
                data-prepare-answer
              >
                ${isQuiz
                  ? 'View quiz attempts'
                  : canWrite
                    ? draft
                      ? 'Continue draft'
                      : submission
                        ? 'Prepare another answer'
                        : 'Prepare answer'
                    : 'View submission'}
              </button>
            </div>
          </section>

          <section
            id="sa-submissions-panel"
            class="sa-card"
            role="tabpanel"
            aria-labelledby="sa-submissions-tab"
            tabindex="0"
            hidden
          >
            ${revisionNotice(submission)}
            ${submissionContent}
          </section>
        </div>

        <aside class="sa-sidebar" aria-label="Activity information">
          <section class="sa-card">
            <h3>${isQuiz ? 'Quiz' : 'Assignment'}</h3>

            <dl class="sa-details">
              ${detail('Type', isQuiz ? 'Quiz' : 'Written answer / file')}
              ${detail('Maximum score', e(assignment.maxScore))}
              ${detail('Opens', showDate(assignment.opensAt))}
              ${detail('Due', showDate(assignment.due))}
              ${detail(
                'Closes',
                assignment.closesAt
                  ? showDate(assignment.closesAt)
                  : 'No additional closing time'
              )}
              ${needsRevision ? detail(
                'Revision deadline',
                showDate(submission.revisionRequest.dueAt)
              ) : ''}
              ${detail('Status', e(status))}
            </dl>
          </section>

          <section class="sa-card">
            <h3>Score</h3>

            ${graded ? `
              <div class="sa-score">
                ${e(submission.score)}
                <small>/ ${e(assignment.maxScore)}</small>
              </div>
              <p class="muted">Published by your teacher</p>
            ` : `
              <p class="muted">
                ${needsRevision
                  ? 'Your revised work must be reviewed before a new score is published.'
                  : submission
                    ? 'Awaiting your teacher’s review.'
                    : 'Your score will appear after grading.'}
              </p>
            `}
          </section>

          ${graded && submission.feedback ? `
            <section class="sa-card">
              <h3>Teacher feedback</h3>
              <div class="sa-instructions">${e(submission.feedback)}</div>
            </section>
          ` : ''}
        </aside>
      </div>
    </article>`;
  detailPage.querySelector('h2').focus();

  // Switch panels without rebuilding the form.
  // Typed answers and selected attachments remain in the DOM.
  const tabs = [...detailPage.querySelectorAll('[data-student-tab]')];

  function selectTab(name, focusTab = false) {
    tabs.forEach(tab => {
      const selected = tab.dataset.studentTab === name;

      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;

      const panel = detailPage.querySelector(
        `#${tab.getAttribute('aria-controls')}`
      );

      panel.hidden = !selected;

      if (selected && focusTab) tab.focus();
    });
  }

  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => {
      selectTab(tab.dataset.studentTab);
    });

    tab.addEventListener('keydown', event => {
      let nextIndex;

      if (event.key === 'ArrowRight') {
        nextIndex = (index + 1) % tabs.length;
      } else if (event.key === 'ArrowLeft') {
        nextIndex = (index - 1 + tabs.length) % tabs.length;
      } else if (event.key === 'Home') {
        nextIndex = 0;
      } else if (event.key === 'End') {
        nextIndex = tabs.length - 1;
      } else {
        return;
      }

      event.preventDefault();
      selectTab(tabs[nextIndex].dataset.studentTab, true);
    });
  });

  detailPage.querySelector('[data-prepare-answer]')
    .addEventListener('click', () => {
      selectTab('submissions');

      const target =
        detailPage.querySelector('#submission-form textarea') ||
        detailPage.querySelector('#sa-submissions-panel');

      target.focus();
    });

  const discardButton = detailPage.querySelector(
    '[data-action="student-draft-delete"]'
  );

  if (discardButton) discardButton.disabled = !draft;
}
    function assignmentDialog(id) {
    const assignment = ctx.data.assignments.find(item => item.id === id);
    if (!assignment) return;

    const submission = ctx.data.submissions.find(item =>
        item.assignmentId === id &&
        item.studentId === ctx.data.user.id
    );

    if (ctx.data.user.role === 'student') {
        studentAssignmentDialog(assignment, submission);
        return;
    }

    const info = assignmentInfo(assignment);

    if (ctx.data.user.role === 'parent') {
        open(assignment.title, info + ctx.data.submissions
        .filter(item => item.assignmentId === id)
        .map(item => `
            <section class="event-detail">
            <b>${e(ctx.data.users.find(
                user => user.id === item.studentId
            )?.name || 'Student')}</b>
            <p>${item.score == null
                ? 'Awaiting grade'
                : `${e(item.score)} / ${e(assignment.maxScore)}`}</p>
            <p class="prewrap">${e(item.feedback || '')}</p>
            ${submissionHistoryMarkup(id, item.studentId)}
            </section>
        `).join(''));
        return;
    }

    open(
        assignment.title,
        info +
        `<div class="toolbar">
        ${button('Edit release', 'assignment-edit', id)}
        ${button('Withdraw release', 'school-withdraw', id, 'text-link')}
        </div>` +
        table(
        ['Student', 'Score', ''],
        ctx.data.submissions
            .filter(item => item.assignmentId === id)
            .map(item => [
            e(ctx.data.users.find(
                user => user.id === item.studentId
            )?.name || 'Student'),
            item.score == null
                ? 'Not graded'
                : `${e(item.score)}/${e(assignment.maxScore)}`,
            button('Review', 'submission', item.id, 'btn small')
            ])
        )
    );
    }

    function setFormBusy(formElement, busy) {
    formElement.dataset.submitting = String(busy);

    for (const control of formElement.querySelectorAll(
        'button, input, textarea, select'
    )) {
        if (busy) {
        control.dataset.preBusyDisabled = String(control.disabled);
        control.disabled = true;
        } else if ('preBusyDisabled' in control.dataset) {
        control.disabled = control.dataset.preBusyDisabled === 'true';
        delete control.dataset.preBusyDisabled;
        }
    }
    }

    async function draftAction(discard = false) {
    const formElement = document.querySelector('#submission-form');
    if (!formElement || formElement.dataset.submitting === 'true') return;

    const assignmentId = formElement.elements.assignmentId.value;
    const revision = Number(formElement.elements.draftRevision.value);
    const answer = formElement.elements.text.value;

    if (discard && !window.confirm(
        'Discard this saved draft and the current answer edits? ' +
        'Your previously submitted work will remain unchanged.'
    )) {
        return;
    }

    const error = formElement.querySelector('.form-error');
    error.textContent = '';
    setFormBusy(formElement, true);

    let succeeded = false;
    let savedDraft;

    try {
        await apply(
        discard ? 'student.draft.delete' : 'student.draft.save',
        discard
            ? { assignmentId, revision }
            : { assignmentId, text: answer, revision },
        discard ? 'Draft discarded.' : 'Draft saved.'
        );

        savedDraft = findStudentDraft(
        ctx.data.assignmentDrafts || [],
        assignmentId,
        ctx.data.user.id
        );

        formElement.elements.draftRevision.value =
        String(savedDraft?.revision ?? 0);

        if (discard) {
        const submission = ctx.data.submissions.find(item =>
            item.assignmentId === assignmentId &&
            item.studentId === ctx.data.user.id
        );

        formElement.elements.text.value = submission?.text || '';
        formElement.elements.attachment.value = '';
        }

        formElement.querySelector('#draft-status').textContent = savedDraft
        ? `Draft saved ${localDateTime(savedDraft.updatedAt)}.`
        : 'Draft discarded. Previously submitted work is unchanged.';

        if (!formElement.elements.attachment?.files?.length) delete formElement.dataset.unsaved;
        succeeded = true;
    } catch (err) {
        error.textContent = err.status === 409
        ? `${err.message} Copy your current answer before refreshing.`
        : err.message;
    } finally {
        if (formElement.isConnected) {
        setFormBusy(formElement, false);

        if (succeeded) {
            formElement.querySelector(
            '[data-action="student-draft-delete"]'
            ).disabled = !savedDraft;
        }
        }
    }
    }

    function lesson(id) {
    const item = ctx.data.modules.find(record => record.id === id);
    if (!item) return;

    const completed = ctx.data.progress.some(record =>
        record.moduleId === id &&
        record.studentId === ctx.data.user.id
    );

    open(item.title, `
        <p class="muted">${e(item.subject)}</p>
        <div class="lesson-body prewrap">${e(item.body || '')}</div>
        ${item.url ? `
        <a class="btn" href="${e(item.url)}" target="_blank"
            rel="noopener noreferrer">Open learning resource ↗</a>
        ` : ''}
        ${downloadButton(item.file, 'module', item.id)}
        ${ctx.data.user.role === 'student' ? `
        <div class="form-actions">
            ${button(
            completed ? 'Mark as incomplete' : 'Mark as completed',
            'lesson-complete',
            id,
            'btn primary'
            )}
        </div>
        ` : ''}
    `);
    }

    function returnRevisionDialog(id) {
    const submission = ctx.data.submissions.find(
        item => item.id === id
    );

    if (!submission) return;

    const assignment = ctx.data.assignments.find(
        item => item.id === submission.assignmentId
    );

    if (!assignment || assignment.kind === 'quiz') {
        toast('Only written activities can be returned for revision.');
        return;
    }

    if (submission.revisionRequest?.status === 'requested') {
        toast('This submission is already awaiting revision.');
        return;
    }

    form(
        `Return for revision: ${assignment.title}`,
        'revision-form',

        hidden('id', submission.id) +
        hidden('submittedAt', submission.submittedAt) +

        `<p class="muted note">
        This gives this student an individual resubmission deadline.
        Any published grade will be removed from the current grade
        calculation until the revised work is graded.
        The previous assessment is retained in the revision record.
        </p>` +

        area(
        'Revision instructions',
        'instructions',
        '',
        'required maxlength="4000"'
        ) +

        field(
        'Revision deadline (your local time)',
        'dueAt',
        '',
        'datetime-local',
        'required'
        ),

        '',
        'Return to student'
    );
    }

    function revisionNotice(submission) {
    const request = submission?.revisionRequest;

    if (!request || request.status !== 'requested') {
        return '';
    }

    return `
        <section class="event-detail">
        <h3>Revision requested</h3>
        <p class="lesson-body prewrap">${e(request.instructions)}</p>
        <p>
            <strong>Revision deadline:</strong>
            ${e(localDateTime(request.dueAt))}
        </p>
        </section>
    `;
    }

    function submission(id) {
    const item = ctx.data.submissions.find(record => record.id === id);
    if (!item) return;

    const assignment = ctx.data.assignments.find(
        record => record.id === item.assignmentId
    );

    if (!assignment) return;

    const content = `
        <p class="muted">
        ${e(ctx.data.users.find(
            user => user.id === item.studentId
        )?.name || 'Student')}
        · ${e(localDateTime(item.submittedAt))}
        </p>

        <p class="lesson-body prewrap">${e(item.text || '')}</p>

        ${downloadButton(item.file, 'submission', id)}

        ${submissionHistoryMarkup(
        item.assignmentId,
        item.studentId
        )}
    `;

    if (!['teacher', 'admin'].includes(ctx.data.user.role)) {
        open(assignment.title, `
        ${content}
        <h3>${item.score == null
            ? 'Not yet graded'
            : `Score: ${e(item.score)} / ${e(assignment.maxScore)}`}</h3>
        <p class="lesson-body prewrap">${e(item.feedback || '')}</p>
        `);

        return;
    }

    const draft = (ctx.data.gradeDrafts || []).find(record =>
        record.submissionId === id &&
        record.graderId === ctx.data.user.id
    );

    const score = draft ? draft.score : item.score;
    const feedback = draft ? draft.feedback : item.feedback || '';

    form(
        `Review: ${assignment.title}`,
        'grade-form',

        hidden('id', id) +
        hidden('submissionVersion', item.version ?? 1) +
        hidden('gradedAt', item.gradedAt || '') +
        hidden('gradeDraftRevision', draft?.revision ?? 0) +

        `<div class="grading-layout">
        <section class="student-work">
            <h3>Submitted work</h3>
            ${content}
        </section>

        <section class="grading-controls">
            <h3>Your feedback</h3>

            <p class="muted note">
            ${item.score == null
                ? 'No grade has been published yet.'
                : `Published score: ${e(item.score)} / ${e(assignment.maxScore)}.`}
            </p>

            ${field(
            `Score (out of ${assignment.maxScore})`,
            'score',
            score ?? '',
            'number',
            `required min="0" max="${assignment.maxScore}" step="0.1"`
            )}

            ${area(
            'Feedback',
            'feedback',
            feedback,
            'maxlength="4000"'
            )}

            <p
            id="grade-draft-status"
            class="muted note"
            role="status"
            aria-live="polite"
            >${draft
            ? `Private draft restored. Saved ${e(localDateTime(draft.updatedAt))}.`
            : 'Save a private draft or publish the grade when ready.'}
            </p>

            <p class="muted note">
            Draft grades are visible only to you.
            Students and parents see the published grade.
            </p>
        </section>
        </div>`,

        button('Save Draft Grade', 'grade-draft-save') +
    (
    assignment.kind !== 'quiz' &&
    item.revisionRequest?.status !== 'requested'
        ? button(
            'Return for Revision',
            'submission-return',
            item.id,
            'btn'
        )
        : ''
    ),

        'Publish grade & feedback'
    );

    modal.classList.add('grading-dialog');
    }

    async function saveGradeDraftForm() {
    const formElement = modal.querySelector('#grade-form');

    if (!formElement || formElement.dataset.submitting === 'true') {
        return;
    }

    const error = formElement.querySelector('.form-error');
    error.textContent = '';

    const scoreInput = formElement.elements.score;
    const feedbackInput = formElement.elements.feedback;

    // A draft may have feedback without a score.
    if (
        (scoreInput.value !== '' && !scoreInput.checkValidity()) ||
        !feedbackInput.checkValidity()
    ) {
        formElement.reportValidity();
        return;
    }

        const payload = {
      id: formElement.elements.id.value,
      submissionVersion: Number(
        formElement.elements.submissionVersion.value
      ),
      gradedAt: formElement.elements.gradedAt.value,
      score: scoreInput.value,
      feedback: feedbackInput.value,
      revision: Number(
        formElement.elements.gradeDraftRevision.value
      )
    };

    setFormBusy(formElement, true);

    try {
        await apply(
        'submission.grade.draft',
        payload,
        'Private draft grade saved.'
        );

        const draft = (ctx.data.gradeDrafts || []).find(item =>
        item.submissionId === payload.id &&
        item.graderId === ctx.data.user.id
        );

        if (!draft) {
        throw new Error(
            'The saved draft was not returned. Reopen the review to verify it.'
        );
        }

        delete formElement.dataset.unsaved;
        formElement.elements.gradeDraftRevision.value =
        String(draft.revision);

        formElement.querySelector('#grade-draft-status').textContent =
        `Private draft saved ${localDateTime(draft.updatedAt)}.`;
    } catch (err) {
        error.textContent = err.message;
    } finally {
        if (formElement.isConnected) {
        setFormBusy(formElement, false);
        }
    }
    }

    function eventForm() {
    form(
        'Schedule an event',
        'event-form',
        field('Event title', 'title', '', 'text', 'required') +
        `<div class="form-grid">
        ${select('Audience', 'classId', classOptions(true))}
        ${field('Date', 'date', ctx.selectedDate || '', 'date', 'required')}
        ${field('Time (Philippine time)', 'time', '09:00', 'time', 'required')}
        </div>` +
        area('Details', 'description', '', 'maxlength="4000"')
    );
    }

    function day(id) {
    ctx.selectedDate = id;
    const data = ctx.data;
    const events = data.events.filter(item => item.date === id);
    const due = data.assignments.filter(item => item.due?.slice(0, 10) === id);
    const weekday = new Date(`${id}T12:00`).getDay();

    const scheduled = data.teachingAssignments
        .filter(item => item.days.includes(weekday))
        .map(item => ({
        ...item,
        name: [
            data.classes.find(record => record.id === item.sectionId)?.name,
            data.gradeSubjects.find(record => record.id === item.subjectId)?.name
        ].filter(Boolean).join(' · ')
        }));

    open(
        fmt(id),
        events.map(item => `
        <div class="event-detail">
            <h3>${e(item.title)}</h3>
            <p>${e(item.time)} · ${e(item.description || '')}</p>
            ${data.user.role === 'admin' || item.creatorId === data.user.id
            ? button('Remove event', 'event-delete', item.id, 'text-link')
            : ''}
        </div>
        `).join('') +
        due.map(item => `
        <div class="event-detail">
            <b>Assignment due</b>
            <p>${e(item.title)} · ${e(localDateTime(item.due))}</p>
            ${button('View assignment', 'assignment', item.id, 'text-link')}
        </div>
        `).join('') +
        scheduled.map(item => `
        <div class="event-detail">
            <b>${e(item.name)}</b>
            <p>${e(formatScheduleTime(item.time))} · Room ${e(item.room || '')}</p>
        </div>
        `).join('') +
        (!events.length && !due.length && !scheduled.length
        ? empty('Nothing scheduled for this date.')
        : '') +
        (['teacher', 'admin'].includes(data.user.role)
        ? `<div class="form-actions">
            ${button('+ Add event', 'event-new', '', 'btn primary')}
            </div>`
        : '')
    );
    }

    function roleFields(user) {
  if (user.role === 'teacher') {
    return `
      <p class="muted note">
        Create the teacher account first. Assign its subjects and
        sections through Academic setup.
      </p>
    `;
  }

  if (user.role === 'student') {
    return `
      ${field('LRN or Official Student ID', 'learnerReference', user.learnerReference || '', 'text', 'maxlength="40" pattern="[A-Za-z0-9\\-]+"')}
      ${field('Birth Date', 'birthDate', user.birthDate || '', 'date', 'max="' + today() + '"')}
      ${field('Gender', 'gender', user.gender || '', 'text', 'maxlength="60"')}
      <p class="muted note">
        Create the account, then open Enrollment to select its school
        year, section and subjects. Class access starts after confirmation.
      </p>
    `;
  }

  if (user.role === 'parent') {
    return `
      <fieldset>
        <legend class="font-bold mb-2">Linked children</legend>
        <label class="field">Find a student<input id="child-link-search" type="search" placeholder="Name or username"></label>

        ${ctx.data.users
          .filter(item => item.role === 'student')
          .map(student => `
            <label class="task">
              <input
                type="checkbox"
                name="children"
                value="${e(student.id)}"
                ${user.children?.includes(student.id) ? 'checked' : ''}
              >
              ${e(student.name)} (@${e(student.username)}) ${e(student.learnerReference || '')}
            </label>
          `)
          .join('') || empty('Create a student account first.')}
      </fieldset>
    `;
  }

  return '';
}       
    

    function temporaryOptions(role, id) {
      if (!['student','parent'].includes(role)) return '';
      return `<label class="task"><input type="checkbox" name="temporary" ${id ? '' : 'checked'}>Require a password change when this new password is first used</label>
        ${button('Generate Temporary Password','generate-password','','btn small')}
        <output class="temporary-preview" aria-live="polite"></output>`;
    }
    function showAccountLinks(account, links) {
        const locations = {
            parent_students:['Parent–student links','students','Students & Parents'],
            enrollments:['Enrollments','enrollment','Enrollment'],
            sections:['Section assignments','setup','Academic Setup'],
            classes:['Class assignments','classes','Classes & Scheduling'],
            teaching_assignments:['Teaching assignments','classes','Classes & Scheduling'],
            class_releases:['Class releases','releases','Class Releases'],
            curriculum_materials:['Curriculum materials','curriculum','Curriculum Library'],
            attendance:['Daily attendance','classes','Classes & Scheduling'],
            period_attendance:['Period attendance','classes','Classes & Scheduling'],
            audit_logs:['Audit history','audit','Activity Log'],
            messages:['Messages','moderation','Moderation'],
            announcements:['Announcements','announcements','Announcements'],
            calendar_events:['Calendar events','calendar','Calendar'],
            submissions:['Student submissions','reports','Reports'],
            grade_drafts:['Grade drafts'], quiz_attempts:['Quiz attempts'],
            assignment_drafts:['Assignment drafts'], lesson_progress:['Lesson progress'],
            submission_revision_requests:['Revision requests'], tasks:['Personal tasks']
        };
        const groups = links.map(item => {
            const key = item.kind.replace(/[A-Z]/g, ch => '_'+ch.toLowerCase());
            const [label,route,page] = Object.hasOwn(locations,key) ? locations[key] : [item.kind.replaceAll('_',' ')];
            const examples = (item.examples || []).map(v => '<li>'+e(v)+'</li>').join('');
            const parents = (item.parents || []).map(p => button('Edit '+e(p.name)+' (@'+e(p.username)+')','user-edit',p.id,'btn small')).join(' ');
            return `<section class="event-detail"><h3>${e(label)} (${e(item.count)})</h3>
              ${examples ? '<ul>'+examples+'</ul>' : ''}
              ${parents ? '<p>Open the parent account, clear the intended child under Linked children, and save.</p>'+parents : ''}
              ${route ? button('Open '+e(page),'account-link-page',route,'text-link') : '<p>Retained account history.</p>'}</section>`;
        }).join('');
        open('Records linked to '+account.username, '<p>'+e(account.name)+' · '+(account.active?'Active':'Inactive')+
          '</p><p>Review these links before deleting this account. Deactivation keeps these records. Keep the account inactive when school history must be retained.</p>'+
          groups + button('Check again','user-delete',account.id,'btn primary'));
    }

    function userForm(id, role) {
    const user = ctx.data.users.find(item => item.id === id) || {
        role: role || 'teacher',
        active: true
    };

        form(
            user.id ? 'Edit account' : 'Create account',
            'user-form',
            hidden('id', user.id) +
            field('Full name', 'name', user.name || '', 'text', 'required') +
            field(
            'Username', 'username', user.username || '', 'text',
            'required pattern="[a-zA-Z0-9._-]+" maxlength="60"'
            ) +
            select(
            'Role',
            'role',
            ['teacher', 'student', 'parent', 'admin'].map(value => [
                value, value[0].toUpperCase() + value.slice(1)
            ]),
            user.role,
            user.id || role ? 'disabled' : 'data-action="user-role-change"'
            ) +
            (user.id || role ? hidden('role', user.role) : '') +
            `<div id="role-fields">${roleFields(user)}</div>` +
            field(
            user.id ? 'New password (leave blank to keep)' : 'Password',
            'password', '', 'password',
            `${user.id ? '' : 'required'} minlength="12" autocomplete="new-password"`
            ) +
            `<label class="task">
            <input name="active" type="checkbox" ${user.active ? 'checked' : ''}>
            Account active
            </label><div id="temporary-options">${temporaryOptions(user.role,user.id)}</div>`,
            user.id && user.id !== ctx.data.user.id ? button('Delete Account', 'user-delete', user.id, 'btn') : ''
        );

    modal.classList.add('account-drawer');
    }

    function saveDownload(content, name, type) {
    const url = URL.createObjectURL(new Blob([content], { type }));
    const anchor = document.createElement('a');

    anchor.href = url;
    anchor.download = name;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();

    setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

function downloadFile(file) {
  if (!file) return;

  downloadAttachment(file).catch(error => {
    open(
      'Download unavailable',
      `<p>${e(error.message)}</p>
       ${button('Close', 'close', '', 'btn primary')}`
    );
  });
}

function download(value) {
  const separator = value.indexOf(':');
  if (separator < 0) return;

  const kind = value.slice(0, separator);
  const id = value.slice(separator + 1);

  const collection = {
    module: 'modules',
    assignment: 'assignments',
    submission: 'submissions'
  }[kind];

  if (!collection) return;

  const item = (ctx.data[collection] || [])
    .find(item => item.id === id);

  downloadFile(item?.file);
}
    function confirmAction(title, action, id) {
    open(title, `
        <p>This will update the school records.</p>
        <div class="form-actions">
        ${button('Cancel', 'close')}
        ${button('Confirm', action, id, 'btn primary')}
        </div>
    `);
    }

    function markAttendanceDirty() {
    const current = attendanceForm();
    if (!current) return;

    current.dataset.dirty = 'true';
    const status = current.querySelector('#attendance-save-status');

    if (status) {
        status.textContent = 'Unsaved changes. Select Save attendance.';
    }
    }

    function fillAttendancePresent(onlyUnrecorded) {
    const current = attendanceForm();
    if (!current || attendanceSaving()) return;

    if (!onlyUnrecorded && !window.confirm(
        'Set every student in this roster to Present? ' +
        'Changes will be saved only when you select Save attendance.'
    )) {
        return;
    }

    let changed = false;

    for (const control of current.querySelectorAll('[data-attendance-status]')) {
        if (onlyUnrecorded && control.value) continue;

        if (control.value !== 'present') {
        control.value = 'present';
        changed = true;
        }
    }

    if (changed) markAttendanceDirty();
    }

    function resetAttendanceChanges() {
    if (!attendanceForm() || !allowAttendanceLeave()) return;
    render();
    }

    async function saveAttendanceForm(formElement) {
    if (formElement.dataset.submitting === 'true') return;

    const error = formElement.querySelector('.form-error');
    error.textContent = '';

    try {
        const records = [];

        for (const marker of formElement.querySelectorAll('[data-attendance-student]')) {
        const studentId = marker.dataset.attendanceStudent;
        const status = formElement.elements.namedItem(
            `attendance-status-${studentId}`
        ).value;
        const remarks = formElement.elements.namedItem(
            `attendance-remarks-${studentId}`
        ).value;
        const revision = Number(marker.dataset.attendanceRevision);

        const existing = ctx.data.attendance.find(item =>
            item.studentId === studentId &&
            item.date === formElement.dataset.attendanceDate && item.assignmentId === formElement.dataset.assignmentId && item.teacherId === ctx.data.user.id && item.periodTime === formElement.dataset.periodTime &&
            (item.sectionId || item.classId) === formElement.dataset.sectionId &&
            (!item.yearId || item.yearId === formElement.dataset.yearId)
        );

        if (!status) {
            if (existing) {
            throw new Error(
                'A saved attendance record cannot be cleared. Select a corrected status instead.'
            );
            }

            if (remarks.trim()) {
            throw new Error(
                'Choose an attendance status for each student with remarks.'
            );
            }

            continue;
        }

        records.push({ studentId, status, remarks, revision });
        }

        if (!records.length) {
        throw new Error('Select attendance for at least one student.');
        }

        const payload = {
        sectionId: formElement.dataset.sectionId,
        assignmentId: formElement.dataset.assignmentId, periodTime: formElement.dataset.periodTime,
        yearId: formElement.dataset.yearId,
        date: formElement.dataset.attendanceDate,
        records
        };

        setFormBusy(formElement, true);

        await apply(
        'attendance.batch.save',
        payload,
        'Attendance saved.'
        );
    } catch (err) {
        if (error.isConnected) {
        error.textContent = err.message;
        } else {
        toast(err.message);
        }
    } finally {
        if (formElement.isConnected) setFormBusy(formElement, false);
    }
    }

    // Capture navigation before other click handlers can replace the roster.
    document.addEventListener('click', event => {
    if (!(event.target instanceof Element)) return;

    const link = event.target.closest('a[href]');
    if (!link || link.classList.contains('skip')) return;

    if (!allowAttendanceLeave()) {
        event.preventDefault();
        event.stopImmediatePropagation();
    }
    }, true);

    document.addEventListener('click', async event => {
    if (!(event.target instanceof Element)) return;

    if (event.target.closest('.skip')) {
        event.preventDefault();
        document.querySelector('#main')?.focus();
        return;
    }

    if (event.target.closest('.sidebar a')) {
        document.body.classList.remove('nav-open');
    }

    const element = event.target.closest('[data-action]');

    if (
        !element ||
        element.disabled ||
        element.tagName === 'SELECT' ||
        element.type === 'checkbox' ||
        element.type === 'date'
    ) {
        return;
    }

    const action = element.dataset.action;
    const id = element.dataset.id;
    const editor = document.querySelector('.board-editor');
    if (editor && !editor.contains(element) && editor.dataset.submitting === 'true') return;
    if (editor && (action === 'board-cancel' || !editor.contains(element)) && !allowDiscard(editor)) return;

    if (modalBusy() || attendanceSaving()) return;

    const keepsAttendance = [
        'attendance-fill-present',
        'attendance-all-present',
        'attendance-reset',
        'menu',
        'profile-menu'
    ].includes(action);

    if (!keepsAttendance && !allowAttendanceLeave()) return;

    try {
        if (await school.click(action, id, element)) return;

            switch (action) {

        case 'grade-draft-save':
            await saveGradeDraftForm();
            break;
        case 'attendance-fill-present':
            fillAttendancePresent(true);
            break;
        case 'attendance-all-present':
            fillAttendancePresent(false);
            break;
        case 'attendance-reset':
            resetAttendanceChanges();
            break;
        case 'work-back':
            if (allowDiscard(document.querySelector('#submission-form'))) render();
            break;
        case 'close':
            if (allowDiscard(modal.querySelector('form'))) close();
            break;
        case 'about-elms':
            document.getElementById('about-elms')?.scrollIntoView({ block: 'center' });
            break;
        case 'notifications': {
            const seen = readKeys(ctx.data.user.id);
            const notices = notifications(ctx.data);
            const rows = notices.map(item => {
                const read = seen.has(item.key);
                return `<button type="button" class="notice-item" data-read="${read}" data-action="read-notice" data-id="${e(item.key)}">
                    <span class="notice-copy"><small>${e(item.label)}</small><strong>${e(item.detail)}</strong></span>
                    <span class="notice-state">${read ? 'Read' : 'Unread'}</span>
                </button>`;
            });
            open('Notifications', rows.length
                ? '<div class="notice-list">' + rows.join('') + '</div>'
                : empty('No notifications yet.'));
            break;
        }
        case 'read-notice': {
            const notices = notifications(ctx.data);
            const item = notices.find(row => row.key === id);
            if (!item) break;
            const seen = readKeys(ctx.data.user.id);
            seen.add(id);
            localStorage.setItem('casa-notices/' + ctx.data.user.id, JSON.stringify(notices.filter(row => seen.has(row.key)).map(row => row.key)));
            close();
            navigate(item.route);
            break;
        }
        case 'generate-password': {
            const form = element.closest('form');
            const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
            const generated = Array.from(crypto.getRandomValues(new Uint8Array(20)), n => alphabet[n % alphabet.length]).join('');
            form.elements.password.value = generated;
            form.elements.temporary.checked = true;
            form.querySelector('.temporary-preview').textContent = generated;
            form.dataset.unsaved = 'true';
            break;
        }
        case 'login-choice':
            loginChoice();
            break;
        case 'login-role':
            login(id);
            break;
        case 'fill-login':
        case 'fill-grade5':
            modal.querySelector('[name=username]').value =
            action === 'fill-grade5' ? 'student5demo' : loginRole;
            modal.querySelector('[name=password]').value = DEMO_PASSWORD;
            break;
        case 'menu':
            document.body.classList.toggle('nav-open');
            break;
        case 'profile-menu':
            document.querySelector('#profile-menu')?.classList.toggle('hidden');
            break;
        case 'logout':
            open('Logout', `
            ${img('136:109', 'imgCheckFill', 'logout-icon')}
            <p class="text-center">Are you sure you want to logout?</p>
            <div class="form-actions">
                ${button('Cancel', 'close')}
                ${button('Confirm', 'logout-confirm', '', 'btn primary')}
            </div>
            `);
            break;
        case 'logout-confirm':
            await api.logout();
            ctx.data = null;
            resetSessionView();
            close();
            history.replaceState(null, '', location.pathname);
            render();
            break;
        case 'faq':
            open('Frequently asked questions', `
            <h3>How do I sign in?</h3>
            <p>Choose your portal and use the account provided by your school.</p>
            <h3>Where do I submit activities?</h3>
            <p>Open Assignments and select an activity. Save Draft keeps
            your answer private. Submit assignment sends it to your teacher.</p>
            <h3>How do parents check progress?</h3>
            <p>Use the Parent portal to check linked children’s grades
            and contact their assigned teacher.</p>
            `);
            break;
        case 'contact':
            open('Contact the school', `
            <p>Please use the contact details provided by Casa De Soleil
            during enrollment.</p>
            <p>For class questions, sign in and open Messages.
            School phone and email details have not been configured.</p>
            `);
            break;
        case 'help':
            open('Portal guide', `
            <p>Use the navigation to open classes, activities and grades.</p>
            <p>Assignments accept answers or PDF, PNG, JPG and TXT files up
            to 2 MB. Ungraded work can be replaced while submissions remain open.</p>
            <p>Save Draft keeps answer text private. Files are saved on submission.</p>
            <p>Assigned teachers record attendance during their own scheduled periods in Classes.
            Select statuses and remarks, then Save attendance.</p>
            <p>Parents see linked children. Messages are limited to assigned
            contacts and can be reviewed by administrators.</p>
            <p>${api.mode === 'demo'
                ? 'This demo stores sample records in this browser. Do not enter real student information.'
                : 'Records are saved by the school server. Contact your administrator for account support.'}</p>
            `);
            break;
               case 'backup-export': {
          element.disabled = true;

          try {
            toast(
              'Preparing the archive and downloading attachments…'
            );

            const backup = await api.backup();

            saveDownload(
              JSON.stringify(backup),
              `casa-school-backup-${today()}.json`,
              'application/json'
            );

            toast(
              'Archive downloaded. Verify the file before relying on it.'
            );
          } finally {
            if (element.isConnected) {
              element.disabled = false;
            }
          }

          break;
        }
        
        case 'export-csv':
            saveDownload(
            csv(reportRows(ctx.data, id)),
            `casa-${id}-${today()}.csv`,
            'text/csv;charset=utf-8'
            );
            break;
        case 'print-report':
            window.print();
            break;
        case 'page':
            ctx.page = Math.max(0, Number(id) || 0);
            render();
            break;
        case 'student-activity-tab':
            if (ACTIVITY_TABS.some(tab => tab.id === id || tab.key === id)) {
            ctx.studentActivityTab = id;
            ctx.studentActivityPage = 0;
            render();
            }
            break;
        case 'student-activity-page':
            ctx.studentActivityPage = Math.max(0, Number(id) || 0);
            render();
            break;
        case 'student-activity-open':
        case 'assignment':
            assignmentDialog(id);
            break;
        case 'student-draft-save':
            await draftAction(false);
            break;
        case 'student-draft-delete':
            await draftAction(true);
            break;
        case 'history-download':
            downloadFile((ctx.data.submissionHistory || []).find(
            item => item.id === id
            )?.file);
            break;
        case 'month':
            ctx.month = new Date(
            ctx.month.getFullYear(),
            ctx.month.getMonth() + Number(id),
            1
            );
            render();
            break;
        case 'calendar':
            navigate('calendar');
            break;
        case 'calendar-today':
            ctx.month = new Date();
            render();
            break;
        case 'day':
            day(id);
            break;
        case 'event-new':
            eventForm();
            break;
        case 'event-delete':
            confirmAction('Remove event?', 'event-remove', id);
            break;
        case 'event-remove':
            await apply('event.delete', { id }, 'Event removed.');
            close();
            break;
        case 'announcement-new':
            form(
            'Post announcement',
            'announcement-form',
            field('Title', 'title', '', 'text', 'required') +
            select('Audience', 'classId', classOptions(true)) +
            area('Announcement', 'body', '', 'required maxlength="4000"')
            );
            break;
        case 'announcement': {
            const item = ctx.data.announcements.find(record => record.id === id);
            if (item) {
            open(item.title, `
                <p class="muted">${fmt(item.createdAt)}</p>
                <p class="lesson-body prewrap">${e(item.body)}</p>
            `);
            }
            break;
        }
        case 'announcement-delete':
            confirmAction('Remove announcement?', 'announcement-remove', id);
            break;
        case 'announcement-remove':
            await apply('announcement.delete', { id }, 'Announcement removed.');
            close();
            break;
               case 'task-new': {
          const taskList = api.mode === 'server'
            ? `
              <section>
                <h3>Your saved tasks</h3>
                ${
                  ctx.data.tasks.length
                    ? ctx.data.tasks.map(task => `
                        <div class="task">
                          <span>
                            ${e(task.title)}
                            ${task.done ? ' · Completed' : ''}
                          </span>
                          ${button(
                            'Remove',
                            'task-delete',
                            task.id,
                            'text-link'
                          )}
                        </div>
                      `).join('')
                    : empty('No personal tasks yet.')
                }
              </section>
            `
            : '';

          form(
            'My tasks',
            'task-form',
            field(
              'New task',
              'title',
              '',
              'text',
              'required maxlength="200"'
            ) + taskList,
            '',
            'Add task'
          );

          break;
        }

        case 'task-delete': {
          const task = ctx.data.tasks.find(
            item => item.id === id
          );

          if (!task) {
            throw new Error(
              'Task not found. Refresh the page.'
            );
          }

          if (
            !window.confirm(
              `Remove "${task.title}" from your personal tasks?`
            )
          ) {
            break;
          }

          await apply(
            'task.delete',
            { id },
            'Task removed.'
          );

          close();
          break;
        }

    break;
        case 'attendance-own':
            if (ctx.data.user.role !== 'teacher') return;
            open('Attendance records', table(
            ['Student', 'Date', 'Class period', 'Status', 'Remarks'],
            ctx.data.attendance.map(item => [
                e(ctx.data.users.find(user => user.id === item.studentId)?.name),
                fmt(item.date),
                e(formatScheduleTime(item.periodTime) || 'Historical daily record'),
                e(item.status),
                e(item.remarks || '—')
            ])
            ));
            break;
        case 'assignment-new':
            navigate('releases');
            break;
        case 'assignment-edit':
            await school.click('school-release-edit', id, element);
            break;
        case 'assignment-delete':
        case 'assignment-remove':
            await school.click('school-withdraw', id, element);
            break;
        case 'module-new':
            navigate(ctx.data.user.role === 'admin' ? 'curriculum' : 'releases');
            break;
        case 'module-edit':
            await school.click('school-material', id, element);
            break;
        case 'module-delete':
        case 'module-remove':
            await school.click('school-archive', id, element);
            break;
        case 'lesson':
            lesson(id);
            break;
        case 'lesson-complete':
            await apply('module.complete', {
            id,
            complete: !ctx.data.progress.some(item =>
                item.moduleId === id &&
                item.studentId === ctx.data.user.id
            )
            }, 'Progress updated.');
            close();
            break;
        case 'submission':
            submission(id);
            break;
        case 'download':
            download(id);
            break;
        case 'class-open':
            ctx.classId = id;
            render();
            break;
        case 'class-back':
            ctx.classId = '';
            render();
            break;
        case 'class-new':
            await school.click('school-section', '', element);
            break;
        case 'class-edit':
            await school.click('school-section', id, element);
            break;
                case 'contact-select': {
          ctx.contact = id;
          render();

          if (api.mode === 'server') {
            const unreadIds = ctx.data.messages
              .filter(message =>
                message.from === id &&
                message.to === ctx.data.user.id &&
                message.status === 'visible' &&
                !message.readAt
              )
              .map(message => message.id);

            for (
              let offset = 0;
              offset < unreadIds.length;
              offset += 200
            ) {
              await apply(
                'message.read',
                {
                  to: id,
                  ids: unreadIds.slice(offset, offset + 200)
                },
                ''
              );
            }
          }

          const conversation = document.querySelector(
            '#conversation-body'
          );

          if (conversation) {
            conversation.scrollTop = conversation.scrollHeight;
          }

          break;
        }
        
    break;
        case 'student-grades': {
            const student = ctx.data.users.find(item => item.id === id);
            if (!student) break;

            const quarter = ctx.gradeQuarter ||
            ctx.data.schoolYears.find(item => item.active)?.currentQuarter || 1;

            open(student.name, table(
            ['Subject', 'Written', 'Exam', 'Performance', 'Overall'],
            [...new Set(ctx.data.gradeSubjects.map(item => item.name))]
                .map(subject => {
                const summary = gradeSummary(ctx.data, id, subject, quarter);
                return [
                    e(subject),
                    percent(summary.written),
                    percent(summary.exam),
                    percent(summary.performance),
                    percent(summary.overall)
                ];
                })
            ));
            break;
        }
        case 'student-new':
            userForm(null, 'student');
            break;
        case 'teacher-new':
            userForm(null, 'teacher');
            break;
        case 'sidebar-width':
            element.setAttribute('aria-pressed',String(document.body.classList.toggle('qa-compact')));
            break;
        case 'board-cancel':
            render();
            break;
        case 'board-mode':
            ctx.boardMode = id;
            render();
            break;
        case 'setup-tab':
            ctx.setupTab = id;
            render();
            break;
        case 'family-tab':
            ctx.familyTab = id;
            ctx.page = 0;
            render();
            break;
        case 'user-new':
            userForm(null, ['student', 'parent', 'teacher'].includes(id) ? id : undefined);
            break;
        case 'account-link-page':
            close();
            navigate(id);
            break;
        case 'user-delete': {
            const account = ctx.data.users.find(row => row.id === id);
            if (!account || !allowDiscard(modal.querySelector('form'))) break;
            open('Checking linked records','<p role="status">Checking account links…</p>');
            const checking = modal.querySelector('[role=status]');
            const links = await api.accountLinks(id).catch(err => {
                if (checking.isConnected && modal.open) checking.textContent = err.message;
                return null;
            });
            if (!checking.isConnected || !modal.open || !links) break;
            if (links.length && !canRemoveWithHistory(ctx.data, account)) {
                showAccountLinks(account, links);
                break;
            }
            form('Permanently Delete Account', 'delete-account-form',
                hidden('id', id) +
                `<p>Delete <strong>${e(account.name)}</strong> (@${e(account.username)})? This permanently removes the account and ends its sessions. Existing school history is preserved.</p>` +
                field('Type ' + account.username + ' to confirm', 'confirmUsername', '', 'text', 'required autocomplete="off"'),
                '', 'Permanently Delete Account');
            break;
        }
        case 'user-edit':
            userForm(id);
            break;
        case 'moderate': {
            const message = ctx.data.messages.find(item => item.id === id);
            if (message) {
           await apply('message.moderate',
  {
          id,
         hidden: message.status === 'visible',
         expectedStatus: message.status
        },
        
        'Moderation updated.'
);
            }
            break;
        }
        }
    } catch (err) {
        toast(err.message);
    }
    });

    document.addEventListener('change', async event => {
    const element = event.target;
    if (!(element instanceof Element)) return;

    if (element.matches('#attendance-form [data-attendance-status]')) {
        markAttendanceDirty();
        return;
    }

    try {
        if (school.change(element)) return;

        switch (element.dataset.action) {
        case 'student-subject-filter':
            ctx.studentSubject = element.value;
            ctx.studentActivityPage = 0;
            render();
            break;
        case 'student-quarter-filter':
            ctx.studentQuarter = element.value;
            ctx.studentActivityPage = 0;
            render();
            break;
        case 'activity-quarter':
            ctx.activityQuarter = element.value;
            ctx.page = 0;
            render();
            break;
        case 'activity-section':
            ctx.activitySection = element.value;
            ctx.page = 0;
            render();
            break;
        case 'grade-year':
            ctx.gradeYear = element.value;
            ctx.page = 0;
            render();
            break;
        case 'grade-quarter':
            ctx.gradeQuarter = element.value;
            render();
            break;
        case 'board-filter':
            if (!allowDiscard(document.querySelector('.board-editor'))) {
              element.value = ctx[element.name] || (element.name === 'boardYear' ? ctx.data.schoolYears.find(y => y.active)?.id : '') || '';
              break;
            }
            ctx[element.name] = element.value;
            if (element.name === 'boardYear') ctx.boardSection = '';
            render();
            break;
        case 'directory-grade':
        case 'directory-subject':
        case 'directory-order':
            ctx[element.name] = element.value;
            ctx.page = 0;
            render();
            break;
        case 'account-status':
            ctx.accountStatus = element.value;
            ctx.page = 0;
            render();
            break;
        case 'directory-role':
            ctx.page = 0;
            ctx.directoryRole = element.value;
            render();
            break;
        case 'subject-filter':
        case 'grade-filter':
            ctx.filter = element.value;
            ctx.page = 0;
            render();
            break;
        case 'child-filter':
            ctx.child = element.value;
            render();
            break;
        case 'teacher-work-status':
            ctx.teacherWorkStatus = element.value;
            ctx.page = 0;
            render();
            break;

        case 'attendance-period':
            if (!allowAttendanceLeave()) { element.value = element.dataset.previous || element.querySelector('option[selected]')?.value || ''; break; }
            ctx.periodKey = element.value;
            render();
            break;
        case 'attendance-date': {
            const current = attendanceForm();

            if (!allowAttendanceLeave()) {
            element.value = current?.dataset.attendanceDate || today();
            break;
            }

            ctx.attendanceDate = element.value || today();
            render();
            break;
        }
        case 'attendance':
            toast('Open Classes and use Save attendance to record attendance.');
            render();
            break;
        case 'task-toggle':
            await apply('task.save', {
            id: element.dataset.id,
            done: element.checked
            }, 'Task updated.');
            break;
        case 'user-role-change':
            document.querySelector('#temporary-options').innerHTML = temporaryOptions(element.value, false);
            document.querySelector('#role-fields').innerHTML =
            roleFields({ role: element.value });
            break;
        }
    } catch (err) {
        toast(err.message);
        if (!attendanceHasChanges()) render();
    }
    });

    document.addEventListener('input', event => {
    const element = event.target;
    if (!(element instanceof Element)) return;

    if (element.id === 'child-link-search') {
      const query = element.value.trim().toLowerCase();
      for (const label of element.closest('fieldset').querySelectorAll('.task')) {
        label.hidden = !label.textContent.toLowerCase().includes(query);
      }
      return;
    }
    if (element.matches('#delete-account-form [name="confirmUsername"]')) {
        element.form.querySelector('.form-error').textContent = '';
    }
    const editor = element.closest('form');
    if (editor && !['attendance-form', 'login-form'].includes(editor.id)) editor.dataset.unsaved = 'true';

    if (element.matches('#attendance-form [data-attendance-remarks]')) {
        markAttendanceDirty();
        return;
    }

    if (element.closest('#submission-form') && element.name === 'text') {
        const status = document.querySelector('#draft-status');
        if (status) {
        status.textContent = 'Unsaved changes. Select Save Draft to keep them.';
        }
    }

    if (
    element.closest('#grade-form') &&
    ['score', 'feedback'].includes(element.name)
    ) {
    const status = modal.querySelector('#grade-draft-status');

    if (status) {
        status.textContent =
        'Unsaved changes. Save Draft Grade or publish when ready.';
    }
    }

    const property = {
        'directory-search': 'directorySearch',
        'contact-search': 'search'
    }[element.id];

    if (!property) return;

    const position = element.selectionStart;
    const id = element.id;

    if (property === 'directorySearch') ctx.page = 0;
    ctx[property] = element.value;
    render();

    const replacement = document.getElementById(id);
    if (replacement) {
        replacement.focus();
        if (position != null) replacement.setSelectionRange(position, position);
    }
    });

    async function readFile(file) {
    if (!file?.size) return undefined;

    if (file.size > 2 * 1024 * 1024) {
        throw new Error('Choose a file under 2 MB.');
    }

    const type = {
        pdf: 'application/pdf',
        png: 'image/png',
        jpg: 'image/jpeg',
        jpeg: 'image/jpeg',
        txt: 'text/plain'
    }[file.name.split('.').pop().toLowerCase()];

    if (!type) throw new Error('Use PDF, PNG, JPG, or TXT.');

    const data = await new Promise((resolve, reject) => {
        const reader = new FileReader();

        reader.onload = () => resolve(String(reader.result).split(',')[1]);
        reader.onerror = () => reject(new Error('File could not be read.'));
        reader.readAsDataURL(file);
    });

    return { name: file.name, type, data };
    }

    const formActions = {
    'submission-form': 'submission.save',
    'grade-form': 'submission.grade',
    'event-form': 'event.save',
    'announcement-form': 'announcement.save',
    'task-form': 'task.save',
    'revision-form': 'submission.return',
    'message-form': 'message.send',
    'delete-account-form': 'user.delete',
    'user-form': 'user.save'
    };

    document.addEventListener('submit', async event => {
    const formElement = event.target;
    if (!(formElement instanceof HTMLFormElement)) return;

    const id = formElement.getAttribute('id');

    if (id === 'attendance-form') {
        event.preventDefault();

        if (formElement.reportValidity()) {
        await saveAttendanceForm(formElement);
        }

        return;
    }

    if (
        id !== 'school-form' &&
        id !== 'login-form' &&
        !formActions[id]
    ) {
        return;
    }

    event.preventDefault();

    if (
        formElement.dataset.submitting === 'true' ||
        !formElement.reportValidity()
    ) {
        return;
    }

    const error = formElement.querySelector('.form-error');
    if (error) error.textContent = '';

    // Read values before disabling controls.
    const formData = new FormData(formElement);
    const payload = Object.fromEntries(formData);
    if (id === 'user-form' && payload.role === 'parent' && !payload.id) {
        const matches = ctx.data.users.filter(user => user.role === 'parent' &&
            user.name.trim().toLowerCase() === String(payload.name || '').trim().toLowerCase());
        if (matches.length && !window.confirm('Parent account already found: ' + matches.map(u => u.username).join(', ') +
            '. Cancel and edit the existing parent to link another child. Continue only if this is a different person.')) return;
    }
    const confirmation = id === 'grade-form' ? 'Publish this score and feedback to the learner and their linked family?' :
        id === 'submission-form' ? 'Submit this version of your work to your teacher?' :
        id === 'user-form' && payload.id && !formData.has('active') ? 'Save this account as inactive?' :
        payload.schoolAction === 'school.quiz.submit' ? 'Finish this attempt and submit your answers?' :
        payload.schoolAction === 'school.weights.save' ? 'Apply these grading weights to school grade calculations?' : '';
    if (confirmation && !window.confirm(confirmation)) return;
    const schoolForm = id === 'school-form';
    const submitButton = formElement.querySelector('[type=submit]');

    if (schoolForm) {
        // The school controller reads some controls directly.
        formElement.dataset.submitting = 'true';
        if (submitButton) submitButton.disabled = true;
    } else {
        setFormBusy(formElement, true);
    }

    try {
        if (schoolForm) {
        await school.submit(formElement, formData);
        return;
        }

        if (id === 'login-form') {
        ctx.data = await api.login(
            payload.username,
            payload.password,
            loginRole, payload.newPassword
        );

        resetSessionView();
        close();

        history.replaceState(
            null, '', `#${menus[ctx.data.user.role][0][0]}`
        );

        render();
        window.scrollTo(0, 0);
        return;
        }

        if (payload.attachment?.size) {
        payload.file = await readFile(payload.attachment);
        }

        delete payload.attachment;

     if (id !== 'submission-form') {
  delete payload.draftRevision;
}

if (
  ![
    'submission-form',
    'grade-form',
    'revision-form'
  ].includes(id)
) {
  delete payload.submissionVersion;
}

        if (id === 'user-form') {
        payload.active = formData.has('active');
        payload.children = formData.getAll('children');
        }

        const message = {
        'message-form': 'Message sent.',
        'submission-form': 'Assignment submitted.',
        'delete-account-form': 'Account permanently deleted.',
        'grade-form': 'Grade and feedback published.'
        }[id] || 'Saved successfully.';

        if (id === 'revision-form') {
        const deadline = new Date(payload.dueAt);

        if (
        !Number.isFinite(deadline.getTime()) ||
        deadline.getTime() <= Date.now()
        ) {
        throw new Error('Choose a revision deadline in the future.');
    }

    payload.dueAt = deadline.toISOString();
    }

        await apply(formActions[id], payload, message);

        if (id === 'submission-form') {
        submissionReceipt(payload.assignmentId);
        } else if (id !== 'message-form') {
        close();
        }
    } catch (err) {
        if (id === 'login-form' && err.status === 428 && !formElement.elements.newPassword) {
          error.insertAdjacentHTML('beforebegin', field('Choose Your Own Password', 'newPassword', '', 'password', 'minlength="12" maxlength="256" autocomplete="new-password" required'));
          formElement.elements.newPassword.focus();
        }
        if (id === 'delete-account-form' && err.accountLinks?.length) {
            const account = ctx.data.users.find(row => row.id === payload.id);
            if (account) { showAccountLinks(account,err.accountLinks); return; }
        }
        if (error?.isConnected) {
        error.textContent = err.message;
        } else {
        toast(err.message);
        }
    } finally {
        if (formElement.isConnected) {
        if (schoolForm) {
            formElement.dataset.submitting = 'false';
            if (submitButton) submitButton.disabled = false;
        } else {
            setFormBusy(formElement, false);
        }
        }
    }
    });

    function editingPage() {
    return (
        Boolean(document.querySelector('.board-editor')) ||
        attendanceHasChanges() ||
        attendanceSaving() || document.querySelector('.student-activity-workspace') ||
        ['INPUT', 'TEXTAREA', 'SELECT'].includes(
        document.activeElement?.tagName
        )
    );
    }

    window.addEventListener('beforeunload', event => {
    if (document.querySelector('form[data-unsaved]') || attendanceHasChanges() || attendanceSaving()) {
        event.preventDefault();
        event.returnValue = '';
    }
    });

    window.addEventListener('storage', async event => {
    if (
        api.mode !== 'demo' ||
        event.key !== 'casa-soleil-demo-v2' ||
        !ctx.data
    ) {
        return;
    }

    const originalState = ctx.data;
    const userId = ctx.data.user.id;

    try {
        const next = await api.state();

        if (
        ctx.data !== originalState ||
        ctx.data?.user.id !== userId
        ) {
        return;
        }

        ctx.data = next;

        // Preserve open editors and their original revisions.
        if (!modal.open && !editingPage()) render();
    } catch (err) {
        if (ctx.data !== originalState) return;

        if (err.status === 401) {
        ctx.data = null;
        resetSessionView();
        close();
        render();
        } else {
        toast(err.message);
        }
    }
    });

    async function refreshServerState() {
    if (
        refreshInProgress ||
        !ctx.data ||
        api.mode !== 'server' ||
        modal.open ||
        editingPage()
    ) {
        return;
    }

    refreshInProgress = true;
    const originalState = ctx.data;
    const userId = ctx.data.user.id;

    try {
        const next = await api.state();

        if (
        ctx.data !== originalState ||
        ctx.data?.user.id !== userId
        ) {
        return;
        }

        if (JSON.stringify(next) !== JSON.stringify(ctx.data)) {
        ctx.data = next;

        if (!modal.open && !editingPage()) render();
        }
    } catch (err) {
        if (ctx.data !== originalState) return;

        if (err.status === 401) {
        ctx.data = null;
        resetSessionView();
        close();
        render();
        toast('Your session has expired. Please sign in again.');
        } else {
        toast('Connection interrupted. Your displayed records may be outdated.');
        }
    } finally {
        refreshInProgress = false;
    }
    }

    ctx.data = await api.init();
    render();

    setInterval(refreshServerState, 15000); 