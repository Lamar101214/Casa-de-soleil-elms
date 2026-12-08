import { e, button, field, area, select, table, empty, fmt, badge, downloadButton } from '../components/ui.js';

import {
  getStudentActivityState as quarterActivityState
} from '../shared/student-workflow.js';

import { downloadAttachment } from '../components/file-download.js';

import { formatScheduleTime, timeRange } from '../shared/timetable.js';

const get = (d, collection, id) => d[collection].find((x) => x.id === id);

const title = (heading, caption, actions = '') => `
  <div class="page-intro">
    <div>

      <h2>${e(heading)}</h2>
      <p>${e(caption)}</p>
    </div>
    <div class="school-actions">${actions}</div>
  </div>
`;

const panel = (heading, body) => `
  <section class="panel school-panel">
    <h3>${e(heading)}</h3>
    ${body}
  </section>
`;

const opts = (items, key = 'name') => items.map((x) => [x.id, x[key]]);
const yearName = (d, id) => get(d, 'schoolYears', id)?.name || '—';
const gradeName = (d, id) => get(d, 'gradeLevels', id)?.name || '—';

const sectionName = (d, id) => {
  const c = get(d, 'classes', id);
  return c ? `${gradeName(d, c.gradeId)} · ${c.name} · ${yearName(d, c.yearId)}` : '—';
};

const offeringName = (d, id) => {
  const s = get(d, 'gradeSubjects', id);
  return s ? `${s.name} · ${gradeName(d, s.gradeId)} · ${yearName(d, s.yearId)}` : '—';
};

const qOptions = [1, 2, 3, 4].map((q) => [q, 'Quarter ' + q]);

const filtered = (ctx, items) =>
  items.filter(
    (m) =>
      (!ctx.schoolYear || m.yearId === ctx.schoolYear) &&
      (!ctx.schoolGrade || m.gradeId === ctx.schoolGrade) &&
      (!ctx.schoolQuarter || m.quarter === Number(ctx.schoolQuarter)) &&
      (!ctx.schoolSubject || m.subjectId === ctx.schoolSubject)
  );

function filters(ctx, quarter = true) {
  const d = ctx.data;
  const subjectOptions = d.gradeSubjects
    .filter((s) => (!ctx.schoolYear || s.yearId === ctx.schoolYear) && (!ctx.schoolGrade || s.gradeId === ctx.schoolGrade))
    .map((s) => [s.id, offeringName(d, s.id)]);

  return `
    <div class="school-filters">
      ${select('School year', 'schoolYear', [['', 'All years'], ...opts(d.schoolYears)], ctx.schoolYear, 'data-school-filter')}
      ${select('Grade level', 'schoolGrade', [['', 'All grades'], ...opts(d.gradeLevels)], ctx.schoolGrade, 'data-school-filter')}
      ${select('Subject', 'schoolSubject', [['', 'All subjects'], ...subjectOptions], ctx.schoolSubject, 'data-school-filter')}
      ${quarter ? select('Quarter', 'schoolQuarter', [['', 'All quarters'], ...qOptions], ctx.schoolQuarter, 'data-school-filter') : ''}
    </div>
  `;
}

export function academicSetup(ctx) {
  const d = ctx.data;

  const yearRows = d.schoolYears.map((y) => [
    e(y.name),
    'Quarter ' + y.currentQuarter,
    badge(y.active ? 'Active' : 'Inactive'),
    button('Edit', 'school-year', y.id, 'btn small'),
  ]);

  const gradeRows = d.gradeLevels.map((g) => [e(g.name), button('Rename', 'school-grade', g.id, 'btn small')]);

  const subjectRows = filtered(ctx, d.gradeSubjects).map((s) => [
    e(yearName(d, s.yearId)),
    e(gradeName(d, s.gradeId)),
    e(s.name),
    button('Edit', 'school-subject', s.id, 'btn small'),
  ]);

  const gradeNumbers = new Map(d.gradeLevels.map(grade => [
    grade.id, grade.gradeNumber ?? Number(/^g(\d+)$/.exec(grade.id)?.[1])
  ]));
  const sortedSections = filtered(ctx, d.classes).sort((a, b) =>
    (gradeNumbers.get(a.gradeId) || Infinity) - (gradeNumbers.get(b.gradeId) || Infinity) ||
    yearName(d, a.yearId).localeCompare(yearName(d, b.yearId), 'en', { numeric: true }) ||
    a.name.localeCompare(b.name, 'en', { numeric: true })
  );
  const sectionRows = sortedSections.map((c) => [
    e(sectionName(d, c.id)),
    e(get(d, 'users', c.adviserId)?.name),
    e(c.room),
    button('Edit', 'school-section', c.id, 'btn small'),
  ]);

  const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const teachingRows = d.teachingAssignments
    .filter((t) => filtered(ctx, d.classes).some((c) => c.id === t.sectionId))
    .map((t) => [
      e(sectionName(d, t.sectionId)),
      e(get(d, 'gradeSubjects', t.subjectId)?.name),
      e(get(d, 'users', t.teacherId)?.name),
      e(t.days.map(n => dayNames[n]).join(', ')), e(formatScheduleTime(t.time)), e(t.room),
      button('Edit', 'school-teaching', t.id, 'btn small'),
    ]);

  const sections = {
    years: ['School Years', () => button('Add School Year', 'school-year') + table(['School Year', 'Quarter', 'Status', 'Actions'], yearRows)],
    grades: ['Grade Levels', () => table(['Grade Level', 'Actions'], gradeRows)],
    subjects: ['Subject Offerings', () => button('Add Subject Offering', 'school-subject') + filters(ctx, false) + table(['School Year', 'Grade Level', 'Subject', 'Actions'], subjectRows)],
    rooms: ['Rooms', () => button('Add Room','school-room') + table(['Room Name', 'Actions'], (d.rooms || []).map(name => [e(name), button('Edit', 'school-room', name, 'btn small')]))],
    sections: ['Sections', () => button('Add Section', 'school-section') + filters(ctx, false) + table(['Section', 'Adviser', 'Room', 'Actions'], sectionRows)],
    teaching: ['Teaching Assignments', () => button('Assign Teacher', 'school-teaching') + '<div class="board-editor-host"></div>' + filters(ctx, false) + table(['Section', 'Subject', 'Teacher', 'Teaching Days', 'Time', 'Room', 'Actions'], teachingRows)],
    weights: ['Grading Weights', () => panel('Quarterly Grades', `<p>Written ${d.gradeWeights.written}% · Exam ${d.gradeWeights.exam}% · Performance ${d.gradeWeights.performance}%</p>` + button('Edit Weights', 'school-weights'))]
  };
  const key = Object.hasOwn(sections, ctx.setupTab) ? ctx.setupTab : 'years';
  return '<h2>Academic Setup</h2><nav class="qa-tabs" aria-label="Academic setup sections">' +
    Object.entries(sections).map(([id, [label]]) => button(label, 'setup-tab', id, id === key ? 'btn primary' : 'btn')).join('') +
    '</nav>' + panel(sections[key][0], sections[key][1]());

}

export function enrollmentPage(ctx) {
  const d = ctx.data;

  const rows = d.enrollments
    .filter((en) => filtered(ctx, d.classes).some((c) => c.id === en.sectionId))
    .map((en) => {
      const subjectNames = d.subjectEnrollments
        .filter((se) => se.enrollmentId === en.id)
        .map((se) => e(get(d, 'gradeSubjects', se.subjectId)?.name))
        .join(', ');

      return [
        e(get(d, 'users', en.studentId)?.name),
        e(sectionName(d, en.sectionId)),
        subjectNames,
        badge(en.status),
        button('Edit', 'school-enrollment', en.id, 'btn small'),
      ];
    });

  return (
    title(
      'A place for every learner.',
      'Confirm enrollment to grant access. Draft and withdrawn enrollments grant no learning access.',
      button('Enroll student', 'school-enrollment', '', 'btn primary')
    ) +
    filters(ctx, false) +
    panel('Enrollment records', table(['Student', 'Section / school year', 'Subjects', 'Status', ''], rows)) +
    `<p class="muted note">For promotion, create the next school year's section and a new enrollment. Keep the old enrollment for historical records.</p>`
  );
}

export function curriculumPage(ctx) {
  const d = ctx.data;

  if (d.user.role !== 'admin') {
    return empty('The curriculum library is available to administrators.');
  }

  const typeNames = {
    lesson: 'Lesson',
    activity: 'Activity / performance task',
    quiz: 'Online quiz'
  };

  const statusNames = {
    draft: 'Draft',
    published: 'Published',
    archived: 'Archived'
  };

  // Existing grade, subject, school-year and quarter filters.
  const scoped = filtered(ctx, d.curriculum);

  const counts = {
    total: scoped.length,
    draft: scoped.filter(item => item.status === 'draft').length,
    published: scoped.filter(item => item.status === 'published').length,
    archived: scoped.filter(item => item.status === 'archived').length
  };

  const list = scoped
    .filter(item =>
      (!ctx.materialType || item.kind === ctx.materialType) &&
      (!ctx.materialStatus || item.status === ctx.materialStatus)
    )
    .sort((left, right) =>
      String(left.subject || '').localeCompare(
        String(right.subject || '')
      ) ||
      Number(left.quarter) - Number(right.quarter) ||
      String(left.title).localeCompare(String(right.title)) ||
      Number(right.version || 1) - Number(left.version || 1)
    );

  const allMaterials = new Map(
    d.curriculum.map(item => [item.id, item])
  );

  function rootVersion(material) {
    let current = material;
    const visited = new Set();

    while (
      current.revisionOf &&
      allMaterials.has(current.revisionOf) &&
      !visited.has(current.id)
    ) {
      visited.add(current.id);
      current = allMaterials.get(current.revisionOf);
    }

    return current.id;
  }

  const families = new Map();

  for (const material of d.curriculum) {
    const root = rootVersion(material);

    if (!families.has(root)) {
      families.set(root, []);
    }

    families.get(root).push(material);
  }

  function versionHistory(material) {
    const versions = [...(families.get(rootVersion(material)) || [])]
      .sort((a, b) =>
        Number(b.version || 1) - Number(a.version || 1)
      );

    if (versions.length < 2) {
      return '<small class="block muted">First version</small>';
    }

    return `
      <details>
        <summary>${versions.length} versions</summary>
        ${versions.map(version => `
          <div class="event-detail">
            <strong>Version ${e(version.version || 1)}</strong>
            <span class="block">
              ${e(statusNames[version.status] || version.status)}
            </span>
            ${button(
              'Preview version',
              'school-preview',
              version.id,
              'text-link'
            )}
          </div>
        `).join('')}
      </details>
    `;
  }

  function releaseSummary(material) {
    if (material.kind === 'lesson') {
      return `
        <span>${material.status === 'published'
          ? 'Available to enrolled families and assigned teachers'
          : 'Not currently published'}</span>
        <small class="block muted">
          Lessons do not need a teacher release.
        </small>
      `;
    }

    const releases = d.releases.filter(
      release => release.materialId === material.id
    );

    const activeReleases = releases.filter(
      release => release.status === 'published'
    );

    const eligibleSections = d.classes.filter(section =>
      section.yearId === material.yearId &&
      section.gradeId === material.gradeId &&
      d.teachingAssignments.some(assignment =>
        assignment.sectionId === section.id &&
        assignment.subjectId === material.subjectId &&
        d.users.some(user =>
          user.id === assignment.teacherId &&
          user.role === 'teacher' &&
          user.active
        )
      )
    );

    const releasedSectionIds = new Set(
      activeReleases.map(release => release.sectionId)
    );

    const unreleased = eligibleSections.filter(
      section => !releasedSectionIds.has(section.id)
    );

    const scheduled = activeReleases.filter(
      release => Date.parse(release.opensAt) > Date.now()
    ).length;

    return `
      <strong>${releasedSectionIds.size} sections with active releases</strong>
      <small class="block muted">
        ${scheduled} scheduled releases
        · ${unreleased.length} assigned sections without an active release
      </small>

      ${releases.length || unreleased.length ? `
        <details>
          <summary>View section coverage</summary>

          ${releases.map(release => {
            const state = release.status === 'withdrawn'
              ? 'Withdrawn'
              : Date.parse(release.opensAt) > Date.now()
                ? 'Scheduled'
                : 'Released';

            return `
              <div class="event-detail">
                <strong>${e(sectionName(d, release.sectionId))}</strong>
                <span class="block">${e(state)}</span>
                <small class="block">
                  Opens: ${e(
                    new Date(release.opensAt).toLocaleString('en-PH')
                  )}
                </small>
                <small class="block">
                  Due: ${e(
                    new Date(release.due).toLocaleString('en-PH')
                  )}
                </small>
              </div>
            `;
          }).join('')}

          ${unreleased.map(section => `
            <div class="event-detail">
              <strong>${e(section.name)}</strong>
              <span class="block">No active release for this version</span>
            </div>
          `).join('')}
        </details>
      ` : ''}

      <small class="block muted">
        Coverage is for this material version only.
        Teacher release timing remains independent.
      </small>
    `;
  }

  const rows = list.map(material => {
    const draft = material.status === 'draft';

    return [
      `
        <input
          type="checkbox"
          aria-label="Select ${e(material.title)}"
          data-material-select
          value="${e(material.id)}"
          ${draft ? '' : 'disabled'}
        >
      `,

      `
        <strong>${e(material.title)}</strong>
        <small class="block">
          ${e(typeNames[material.kind] || material.kind)}
          · Version ${e(material.version || 1)}
        </small>
        <small class="block muted">
          ${material.file
            ? `Attachment: ${e(material.file.name)}`
            : 'No attachment'}
        </small>
        ${material.kind === 'quiz'
          ? `<small class="block">
              ${(material.questions || []).length} questions
            </small>`
          : ''}
      `,

      e(offeringName(d, material.subjectId)),

      `Quarter ${e(material.quarter)}`,

      `
     ${badge(statusNames[material.status] || material.status)}

     ${material.status === 'published' ? `
    <small class="block muted" style="margin-top: 6px;">
      ${material.kind === 'lesson'
        ? 'Available to assigned teachers and enrolled students'
        : 'Available to assigned teachers; student access requires teacher release'}
       </small>
   ` : ''}
  `,

      releaseSummary(material),

      versionHistory(material),

      `
        <div class="row-actions">
          ${button(
            'Preview',
            'school-preview',
            material.id,
            'btn small'
          )}

          ${draft
            ? button(
                'Edit draft',
                'school-material',
                material.id,
                'btn small'
              ) +
             button(
         material.kind === 'lesson'
        ? 'Publish to teachers & students'
        : 'Publish to teachers',
        'school-publish',
        material.id,
       'btn primary small'
      )
            : button(
                'Create revision',
                'school-revise',
                material.id,
                'btn small'
              )}

          ${draft ? '' : button('Reuse in another school year', 'school-reuse', material.id, 'btn small')}

          ${material.status !== 'archived'
            ? button(
                'Archive',
                'school-archive',
                material.id,
                'text-link'
              )
            : ''}
        </div>
      `
    ];
  });

  return (
    title(
      'Manage your learning materials.',
      'Organize lessons, activities and quizzes by grade, subject and quarter.',
      button('Add material', 'school-material', '', 'btn primary')
    ) +

    filters(ctx) +

    panel(
      'Library overview',
      table(
        ['Total materials', 'Drafts', 'Published', 'Archived'],
        [[
          counts.total,
          counts.draft,
          counts.published,
          counts.archived
        ]]
      ) +
      `<p class="muted note">
        Counts follow the school-year, grade, subject and quarter filters.
        Each saved version counts as a separate material.
      </p>`
    ) +

    `
      <div class="school-filters">
        ${select(
          'Material type',
          'materialType',
          [
            ['', 'All types'],
            ['lesson', 'Lessons'],
            ['activity', 'Activities / performance tasks'],
            ['quiz', 'Online quizzes']
          ],
          ctx.materialType || '',
          'data-school-filter'
        )}

        ${select(
          'Publication status',
          'materialStatus',
          [
            ['', 'All statuses'],
            ['draft', 'Draft'],
            ['published', 'Published'],
            ['archived', 'Archived']
          ],
          ctx.materialStatus || '',
          'data-school-filter'
        )}
      </div>
    ` +

    panel(
      'Curriculum library',
      `
        <div class="toolbar">
          ${list.some(item => item.status === 'draft')
            ? button(
                'Publish selected drafts',
                'school-publish-selected',
                '',
                'btn primary'
              )
            : ''}

          <span class="muted">${list.length} materials shown</span>
        </div>

        <p class="muted note">
          Published lessons become available to enrolled families.
          Published activities and quizzes become available to teachers,
          who choose when to release them to their classes.
        </p>

        ${list.length
          ? table(
              [
                'Select',
                'Material',
                'Subject / grade / year',
                'Quarter',
                'Status',
                'Audience / releases',
                'Versions',
                'Actions'
              ],
              rows
            )
          : empty('No materials match the selected filters.')}

        <p class="muted note">
          Published materials are locked. Create a revision to change
          their content. Existing class releases keep their saved version.
        </p>
      `
    )
  );
}

export function releasePage(ctx) {
  const d = ctx.data;
  const teacher = d.user.role === 'teacher';
  const admin = d.user.role === 'admin';

  if (!teacher && !admin) {
    return empty('This page is available to teachers and administrators only.');
  }

  const assignedTo = (sectionId, subjectId) =>
    teacher &&
    (d.teachingAssignments || []).some(t =>
      t.teacherId === d.user.id &&
      t.sectionId === sectionId &&
      t.subjectId === subjectId
    );

  const canReleaseMaterial = m =>
    teacher &&
    (d.classes || []).some(c =>
      c.gradeId === m.gradeId &&
      c.yearId === m.yearId &&
      (d.schoolYears || []).some(y =>
        y.id === c.yearId && y.active
      ) &&
      assignedTo(c.id, m.subjectId)
    );

  const materials = filtered(ctx, d.curriculum).filter(m =>
    m.kind !== 'lesson' &&
    m.status === 'published'
  );

  const materialRows = materials.map(m => [
    button(e(m.title), 'school-preview', m.id, 'text-link'),
    e(offeringName(d, m.subjectId)),
    'Q' + e(m.quarter),
    e(
      m.kind === 'quiz'
        ? 'Quiz'
        : m.category === 'performance'
          ? 'Performance task'
          : 'Written activity'
    ),
    admin
      ? '<span class="muted">Published for assigned teachers</span>'
      : canReleaseMaterial(m)
        ? button(
            'Release to class',
            'school-release',
            m.id,
            'btn primary small'
          )
        : '<span class="muted">No eligible assigned section</span>'
  ]);

  const releaseRows = d.releases
    .filter(r => filtered(ctx, [r.snapshot]).length)
    .map(r => {
      const releaseStatus =
        r.status === 'withdrawn'
          ? 'Withdrawn'
          : new Date(r.opensAt) > new Date()
            ? 'Scheduled'
            : 'Released';

      const canManage = assignedTo(r.sectionId, r.subjectId);

      return [
        e(r.snapshot.title),
        e(sectionName(d, r.sectionId)),
        fmt(r.opensAt),
        fmt(r.due),
        badge(releaseStatus),
        canManage
          ? `
            <div class="row-actions">
              ${button(
                'Schedule',
                'school-release-edit',
                r.id,
                'btn small'
              )}

              ${r.status !== 'withdrawn'
                ? button(
                    'Withdraw',
                    'school-withdraw',
                    r.id,
                    'text-link'
                  )
                : ''}
            </div>
          `
          : '<span class="muted">View only</span>'
      ];
    });

  return (
    title(
      admin
        ? 'Monitor class releases.'
        : 'Teach at your class’s pace.',

      admin
        ? 'Publish activities in the Curriculum library. Assigned teachers control their release to students.'
        : 'Choose an admin-published activity, then set its opening time, deadline and submission rules for your section.'
    ) +

    filters(ctx) +

    panel(
      admin
        ? 'Published activities available to teachers'
        : 'Available from the curriculum library',

      materialRows.length
        ? table(
            ['Activity', 'Subject / grade', 'Quarter', 'Type', ''],
            materialRows
          )
        : empty('No published activities match these filters.')
    ) +

    panel(
      admin ? 'Class release monitoring' : 'Class releases',

      releaseRows.length
        ? table(
            ['Activity', 'Section', 'Opens', 'Due', 'Status', ''],
            releaseRows
          )
        : empty('No class releases match these filters.')
    )
  );
}
export function learningPage(ctx) {
  const d = ctx.data;
  const teacher = d.user.role === 'teacher';
  const student = d.user.role === 'student';

  // Preserve access boundaries: this view consumes projected data only.
  if (!teacher && !student) {
    return title(
      'Learning materials',
      'Published lessons available to your account.'
    ) + (d.modules || []).map(m => `
      <div class="lesson-row">
        <div>
          <b>${e(m.title)}</b>
          <small>Quarter ${e(m.quarter)}</small>
        </div>
        ${button('Open lesson', 'lesson', m.id, 'btn small')}
      </div>
    `).join('');
  }

  const subjects = [...(d.gradeSubjects || [])].sort((a, b) =>
    a.name.localeCompare(b.name)
  );

  if (!subjects.length) {
    return title('Learning materials', 'Your subject workspace.') +
      empty(
        teacher
          ? 'No subjects have been assigned to you yet.'
          : 'Your subjects will appear after your enrollment is confirmed.'
      );
  }

  const subject =
    subjects.find(s => s.id === ctx.learningSubject) || subjects[0];

  const teaching = (d.teachingAssignments || []).filter(t =>
    t.teacherId === d.user.id && t.subjectId === subject.id
  );

  const enrollmentIds = new Set(
    (d.subjectEnrollments || [])
      .filter(s => s.subjectId === subject.id)
      .map(s => s.enrollmentId)
  );

  const sectionIds = new Set(
    teacher
      ? teaching.map(t => t.sectionId)
      : (d.enrollments || [])
          .filter(en =>
            en.studentId === d.user.id &&
            en.status === 'confirmed' &&
            enrollmentIds.has(en.id)
          )
          .map(en => en.sectionId)
  );

  const sections = (d.classes || []).filter(c => sectionIds.has(c.id));

  const section = teacher
    ? sections.find(c => c.id === ctx.learningSection) || sections[0]
    : sections[0];

  const lessons = (d.modules || []).filter(m =>
    m.subjectId === subject.id &&
    m.status === 'published'
  );

  const releases = (d.assignments || []).filter(a =>
    a.subjectId === subject.id &&
    a.releaseStatus === 'published' &&
    (teacher
      ? a.classId === section?.id
      : sectionIds.has(a.classId))
  );

  const masters = teacher
    ? (d.curriculum || []).filter(m =>
        m.subjectId === subject.id &&
        m.status === 'published' &&
        m.kind !== 'lesson'
      )
    : [];

  const materialType = m => {
    if (m.kind === 'lesson') return 'Lesson';
    if (m.kind === 'quiz') return 'Quiz';
    return 'Activity';
  };

  const ownSubmission = a =>
    (d.submissions || []).find(s =>
      s.assignmentId === a.id &&
      s.studentId === d.user.id
    );

  const lessonDone = m =>
    (d.progress || []).some(p =>
      p.moduleId === m.id && p.studentId === d.user.id
    );

  const pill = text => `
    <span class="qw-status">${e(text)}</span>
  `;

  const date = value => value ? e(fmt(value)) : '—';

  const announcements = [...(d.announcements || [])]
    .filter(a => !a.classId || (
      teacher
        ? a.classId === section?.id
        : sectionIds.has(a.classId)
    ))
    .sort((a, b) =>
      (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0)
    )
    .slice(0, 3);

  function lessonRow(m) {
    return `
      <tr>
        <td>
          <strong>${e(m.title)}</strong>
          <small>Lesson · Version ${e(m.version || 1)}</small>
        </td>
        <td>${student && lessonDone(m) ? 'Completed' : '—'}</td>
        <td>—</td>
        <td>—</td>
        <td>${pill(student && lessonDone(m) ? 'Completed' : 'Available')}</td>
        <td>${button('Open lesson', 'lesson', m.id, 'btn small')}</td>
      </tr>
    `;
  }

  function studentRow(a) {
    const submission = ownSubmission(a);
    const state = quarterActivityState(a, submission);

    // Use the existing workflow to determine student visibility.
    if (!state.visible) return '';

    let status = 'To do';

    if (state.needsRevision) {
      status = state.canSubmitWritten
        ? 'Needs revision'
        : 'Revision overdue';
    } else if (submission?.score != null) {
      status = 'Graded';
    } else if (submission) {
      status = 'Submitted';
    } else if (state.tab === 'closed') {
      status = 'Closed';
    }

    const score = submission?.score != null &&
      !state.needsRevision
        ? `${e(submission.score)} / ${e(a.maxScore)}`
        : '—';

    return `
      <tr>
        <td>
          <strong>${e(a.title)}</strong>
          <small>${e(materialType(a))}</small>
        </td>
        <td>${date(submission?.submittedAt)}</td>
        <td>${score}</td>
        <td>${date(state.revisionDueAt || a.due)}</td>
        <td>${pill(status)}</td>
        <td>
          ${button(
            submission ? 'View work' : 'Open activity',
            'assignment',
            a.id,
            'btn small'
          )}
        </td>
      </tr>
    `;
  }

  function teacherRow(a) {
    const submissions = (d.submissions || []).filter(s =>
      s.assignmentId === a.id
    );

    const awaiting = submissions.filter(s =>
      s.score == null &&
      s.revisionRequest?.status !== 'requested'
    );

    const status = Date.parse(a.opensAt) > Date.now()
      ? 'Scheduled'
      : 'Released';

    const reviews = submissions.length ? `
      <details class="qw-reviews">
        <summary>Review submissions (${submissions.length})</summary>
        <div>
          ${submissions.map(s => {
            const user = (d.users || []).find(u => u.id === s.studentId);
            const label = s.revisionRequest?.status === 'requested'
              ? 'Revision requested'
              : s.score != null ? 'Graded' : 'Awaiting review';

            return `
              <div class="qw-review">
                <span>
                  <strong>${e(user?.name || 'Student')}</strong>
                  <small>${e(label)}</small>
                </span>
                ${button('Review', 'submission', s.id, 'btn small')}
              </div>
            `;
          }).join('')}
        </div>
      </details>
    ` : '';

    return `
      <tr>
        <td>
          <strong>${e(a.title)}</strong>
          <small>${e(materialType(a))} · Released version ${e(a.version || 1)}</small>
          ${reviews}
        </td>
        <td>${submissions.length} submitted</td>
        <td>${awaiting.length} awaiting review</td>
        <td>${date(a.due)}</td>
        <td>${pill(status)}</td>
        <td>
          <div class="qw-actions">
            ${button('Open', 'assignment', a.id, 'btn small')}
            ${button('Schedule', 'school-release-edit', a.id, 'btn small')}
          </div>
        </td>
      </tr>
    `;
  }

  function unreleasedRow(m) {
    return `
      <tr>
        <td>
          <strong>${e(m.title)}</strong>
          <small>${e(materialType(m))} · Version ${e(m.version || 1)}</small>
        </td>
        <td>—</td>
        <td>—</td>
        <td>Not scheduled</td>
        <td>${pill('Awaiting release')}</td>
        <td>
          <div class="qw-actions">
            ${button('Preview', 'school-preview', m.id, 'btn small')}
            ${section
              ? button('Release activity', 'school-release', m.id, 'btn small primary')
              : ''}
          </div>
        </td>
      </tr>
    `;
  }

  const quarterCards = [1, 2, 3, 4].map(q => {
    const quarterLessons = lessons.filter(m => Number(m.quarter) === q);

    const quarterReleases = releases.filter(a =>
      Number(a.quarter) === q &&
      (teacher || quarterActivityState(a, ownSubmission(a)).visible)
    );

    const releasedMaterialIds = new Set(releases.map(a => a.materialId));

    const awaitingRelease = masters.filter(m =>
      Number(m.quarter) === q && !releasedMaterialIds.has(m.id)
    );

    const total = quarterLessons.length +
      quarterReleases.length + awaitingRelease.length;

    const completed = student
      ? quarterLessons.filter(lessonDone).length +
        quarterReleases.filter(a => {
          const s = ownSubmission(a);
          return s && s.revisionRequest?.status !== 'requested';
        }).length
      : 0;

    const pendingReviews = teacher
      ? (d.submissions || []).filter(s =>
          quarterReleases.some(a => a.id === s.assignmentId) &&
          s.score == null &&
          s.revisionRequest?.status !== 'requested'
        ).length
      : 0;

    const summary = teacher
      ? `${quarterReleases.length} released · ${pendingReviews} awaiting review`
      : `${completed} of ${total} completed or submitted`;

    const rows = [
      ...quarterLessons.map(lessonRow),
      ...quarterReleases.map(teacher ? teacherRow : studentRow),
      ...awaitingRelease.map(unreleasedRow)
    ].join('');

    return `
      <details class="qw-quarter" ${q === 1 ? 'open' : ''}>
        <summary class="qw-quarter-heading">
          <span class="qw-quarter-number">Q${q}</span>
          <span class="qw-quarter-title">
            <strong>Quarter ${q}</strong>
            <small>${e(summary)}</small>
          </span>
          <span class="qw-item-count">${total} items</span>
          <span class="qw-chevron" aria-hidden="true">⌄</span>
        </summary>

        <div class="qw-quarter-content">
          ${total ? `
            <div class="qw-table-scroll">
              <table class="qw-table">
                <thead>
                  <tr>
                    <th>Learning material</th>
                    <th>${teacher ? 'Submissions' : 'Submitted'}</th>
                    <th>${teacher ? 'Review queue' : 'Score'}</th>
                    <th>Due</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>${rows}</tbody>
              </table>
            </div>
          ` : `
            <p class="qw-empty">
              ${teacher
                ? 'No published materials for this quarter yet.'
                : 'No lessons or available activities for this quarter yet.'}
            </p>
          `}
        </div>
      </details>
    `;
  }).join('');

  return `
    <style>
      .quarter-workspace {
        --qw-border: #e7e2d9;
        --qw-muted: #777168;
        --qw-accent: #795b40;
        color: #34302b;
        width: 100%;
        min-width: 0;
      }

      .quarter-workspace .qw-header {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 20px;
        margin-bottom: 24px;
      }

      .quarter-workspace .qw-eyebrow {
        font-size: 11px;
        font-weight: 700;
        letter-spacing: .12em;
        color: var(--qw-accent);
        margin: 0 0 8px;
      }

      .quarter-workspace h2 {
        font-size: clamp(24px, 3vw, 34px);
        line-height: 1.2;
        margin: 0 0 8px;
      }

      .quarter-workspace .qw-caption {
        color: var(--qw-muted);
        margin: 0;
      }

      .quarter-workspace .qw-selectors {
        display: flex;
        flex-wrap: wrap;
        gap: 12px;
        max-width: 100%;
      }

      .quarter-workspace .qw-selectors > * {
        min-width: 180px;
        flex: 1;
      }

      .quarter-workspace .qw-announcements {
        background: #fffaf0;
        border: 1px solid #eee1bd;
        border-radius: 16px;
        padding: 20px;
        margin-bottom: 24px;
      }

      .quarter-workspace .qw-announcements h3 {
        font-size: 16px;
        margin: 0 0 12px;
      }

      .quarter-workspace .qw-announcement-list {
        display: flex;
        flex-wrap: wrap;
        gap: 10px;
      }

      .quarter-workspace .qw-quarter {
        background: #fff;
        border: 1px solid var(--qw-border);
        border-radius: 18px;
        margin-bottom: 18px;
        overflow: hidden;
      }

      .quarter-workspace .qw-quarter-heading {
        display: flex;
        align-items: center;
        gap: 18px;
        padding: 26px;
        cursor: pointer;
        list-style: none;
        background: #faf8f3;
      }

      .quarter-workspace summary::-webkit-details-marker {
        display: none;
      }

      .quarter-workspace summary:focus-visible {
        outline: 3px solid #a88551;
        outline-offset: -4px;
      }

      .quarter-workspace .qw-quarter-number {
        display: grid;
        place-items: center;
        width: 68px;
        height: 68px;
        flex-shrink: 0;
        border-radius: 16px;
        background: #efe5cf;
        color: var(--qw-accent);
        font-size: 25px;
        font-weight: 700;
      }

      .quarter-workspace .qw-quarter-title {
        display: grid;
        gap: 7px;
        flex: 1;
      }

      .quarter-workspace .qw-quarter-title strong {
        font-size: 21px;
      }

      .quarter-workspace small,
      .quarter-workspace .qw-item-count {
        color: var(--qw-muted);
        font-size: 12px;
      }

      .quarter-workspace .qw-chevron {
        font-size: 25px;
        transition: transform .15s;
      }

      .quarter-workspace .qw-quarter[open] > summary .qw-chevron {
        transform: rotate(180deg);
      }

      .quarter-workspace .qw-table-scroll {
        overflow-x: auto;
      }

      .quarter-workspace .qw-table {
        width: 100%;
        min-width: 850px;
        border-collapse: collapse;
        text-align: left;
      }

      .quarter-workspace .qw-table th {
        background: #f6f3ed;
        padding: 13px 18px;
        font-size: 11px;
        text-transform: uppercase;
        letter-spacing: .04em;
        color: var(--qw-muted);
      }

      .quarter-workspace .qw-table td {
        padding: 20px 18px;
        border-top: 1px solid var(--qw-border);
        vertical-align: top;
        font-size: 13px;
      }

      .quarter-workspace .qw-table td:first-child {
        width: 34%;
        min-width: 240px;
      }

      .quarter-workspace .qw-table td > strong,
      .quarter-workspace .qw-table td > small {
        display: block;
      }

      .quarter-workspace .qw-table small {
        margin-top: 6px;
      }

      .quarter-workspace .qw-status {
        display: inline-block;
        background: #f4eddd;
        color: #715b37;
        border-radius: 20px;
        padding: 6px 10px;
        font-size: 12px;
        white-space: nowrap;
      }

      .quarter-workspace .qw-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
      }

      .quarter-workspace .qw-reviews {
        margin-top: 14px;
      }

      .quarter-workspace .qw-reviews > summary {
        color: var(--qw-accent);
        font-weight: 600;
        cursor: pointer;
        padding: 5px 0;
      }

      .quarter-workspace .qw-review {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 12px;
        padding: 12px 0;
        border-bottom: 1px solid var(--qw-border);
      }

      .quarter-workspace .qw-review small {
        display: block;
      }

      .quarter-workspace .qw-empty {
        padding: 26px;
        margin: 0;
        color: var(--qw-muted);
      }

      @media (max-width: 640px) {
        .quarter-workspace .qw-selectors {
          width: 100%;
        }

        .quarter-workspace .qw-quarter-heading {
          gap: 12px;
          padding: 18px;
          flex-wrap: wrap;
        }

        .quarter-workspace .qw-quarter-number {
          width: 48px;
          height: 48px;
          font-size: 19px;
        }

        .quarter-workspace .qw-quarter-title strong {
          font-size: 18px;
        }

        .quarter-workspace .qw-item-count {
          display: none;
        }
      }
    </style>

    <section class="quarter-workspace">
      <header class="qw-header">
        <div>
          <p class="qw-eyebrow">CASA DE SOLEIL · LEARNING MATERIALS</p>
          <h2>${e(subject.name)}</h2>
          <p class="qw-caption">
            ${e(section ? sectionName(d, section.id) : 'Your subject workspace')}
          </p>
        </div>

        <div class="qw-selectors">
          ${select(
            'Subject',
            'learningSubject',
            subjects.map(s => [
              s.id,
              `${s.name} · ${gradeName(d, s.gradeId)} · ${yearName(d, s.yearId)}`
            ]),
            subject.id,
            'data-school-filter'
          )}

          ${teacher && sections.length ? select(
            'Section',
            'learningSection',
            sections.map(c => [c.id, sectionName(d, c.id)]),
            section?.id || '',
            'data-school-filter'
          ) : ''}
        </div>
      </header>

      <section class="qw-announcements" aria-label="Announcements">
        <h3>Announcements</h3>
        <div class="qw-announcement-list">
          ${announcements.length
            ? announcements.map(a =>
                button(e(a.title), 'announcement', a.id, 'btn small')
              ).join('')
            : '<span class="qw-caption">No announcements yet.</span>'}
        </div>
      </section>

      ${quarterCards}
    </section>
  `;
}

export function subjectsPage(ctx) {
  const d = ctx.data;

  const rows = d.subjectEnrollments.flatMap((se) => {
    const en = get(d, 'enrollments', se.enrollmentId);
    if (en?.status !== 'confirmed') return [];

    const t = d.teachingAssignments.find((t) => t.sectionId === en.sectionId && t.subjectId === se.subjectId);
    return [
      [
        e(sectionName(d, en.sectionId)),
        e(get(d, 'gradeSubjects', se.subjectId)?.name),
        e(get(d, 'users', t?.teacherId)?.name || 'Not assigned'),
        e(formatScheduleTime(t?.time) || 'Not scheduled'),
        e(t?.room || '—'),
      ],
    ];
  });

  return (
    title('Your subjects.', 'Subjects and teachers come from your confirmed enrollment.') +
    panel('Enrolled subjects', table(['Grade / section', 'Subject', 'Teacher', 'Schedule', 'Room'], rows))
  );
}

export function enrollmentBanner(d) {
  if (!['student', 'parent'].includes(d.user.role)) return '';

  const ens = d.enrollments.filter(
    (en) => en.status === 'confirmed' && d.schoolYears.some((y) => y.active && y.id === en.yearId)
  );
  const currentQuarter = d.schoolYears.find((y) => y.active)?.currentQuarter;

  return `
    <div class="enrollment-banner">
      ${
        ens.length
          ? ens
              .map(
                (en) =>
                  `<span><b>${e(get(d, 'users', en.studentId)?.name)}</b> · ${e(
                    sectionName(d, en.sectionId)
                  )} · Current quarter ${currentQuarter}</span>`
              )
              .join('')
          : '<span>Your account is ready. Learning content will appear after the school confirms your enrollment.</span>'
      }
    </div>
  `;
}

// Wires up modal forms, dynamic field selectors, and submissions for all `school.*` workflows
export function schoolController({ ctx, open, close, form, apply, render, readFile }) {
  const h = (name, value) => `<input type="hidden" name="${name}" value="${e(value || '')}">`;
  const f = (modalTitle, action, body) => form(modalTitle, 'school-form', h('schoolAction', action) + body);
  const names = (collection) => opts(ctx.data[collection]);
  const sections = () => ctx.data.classes.map((c) => [c.id, sectionName(ctx.data, c.id)]);
  const offerings = () => ctx.data.gradeSubjects.map((s) => [s.id, offeringName(ctx.data, s.id)]);
  const teachers = () => opts(ctx.data.users.filter((u) => u.role === 'teacher' && u.active));

  const yearGrade = (v) => `
    <div class="form-grid">
      ${select('School year', 'yearId', names('schoolYears'), v.yearId || ctx.data.schoolYears.find((y) => y.active)?.id)}
      ${select('Grade level', 'gradeId', names('gradeLevels'), v.gradeId)}
    </div>
  `;

  const attachment = () =>
    '<label class="field">Attachment (up to 2 MB; lessons use PDF)<input name="attachment" type="file" accept=".pdf,.png,.jpg,.jpeg,.txt"></label>';

  // Formats a timestamp into a `YYYY-MM-DDTHH:mm` string in the browser's local timezone for `datetime-local` inputs
  const local = (v) =>
    v ? new Date(new Date(v).getTime() - new Date(v).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '';

  function question(q = {}) {
    return `
      <fieldset class="quiz-question">
        <legend>Question</legend>
        ${select('Type', 'questionType', [['mcq', 'Multiple choice'], ['boolean', 'True / False']], q.type, 'data-question-type')}
        ${area('Question', 'questionPrompt', q.prompt, 'required maxlength="2000"')}
        ${area('Options (one per line; True / False uses fixed options)', 'questionOptions', (q.options || ['', '']).join('\n'))}
        ${field('Correct option number (first option = 1)', 'questionAnswer', (q.answer ?? 0) + 1, 'number', 'required min="1" max="6"')}
        ${button('Remove question', 'school-question-remove', '', 'text-link')}
      </fieldset>
    `;
  }

  function enrollmentSubjects() {
    const d = ctx.data;
    const root = document.querySelector('#school-form');
    const c = get(d, 'classes', root.elements.sectionId.value);
    const en = get(d, 'enrollments', root.elements.id.value);

    const checkboxes = d.gradeSubjects
      .filter((s) => s.gradeId === c?.gradeId && s.yearId === c?.yearId)
      .map((s) => {
        const checked = !en || d.subjectEnrollments.some((se) => se.enrollmentId === en.id && se.subjectId === s.id);
        return `<label class="task"><input type="checkbox" name="subjectIds" value="${s.id}" ${checked ? 'checked' : ''}>${e(s.name)}</label>`;
      })
      .join('');

    root.querySelector('#enrollment-subjects').innerHTML =
      checkboxes || empty('Create subject offerings for this section first.');
  }

  function teachingSubjects(selected) {
    const root = document.querySelector('#school-form');
    const c = get(ctx.data, 'classes', root.elements.sectionId.value);
    const subjectItems = ctx.data.gradeSubjects
      .filter((s) => s.yearId === c?.yearId && s.gradeId === c?.gradeId)
      .map((s) => [s.id, s.name]);

    root.querySelector('#teaching-subject').innerHTML = select('Subject', 'subjectId', subjectItems, selected);
  }

  function releaseForm(mid, r = {}) {
  const d = ctx.data;

  const m = r.id
    ? r.snapshot
    : get(d, 'curriculum', mid);

  if (!m) {
    throw Error(
      'This material is no longer available for new releases.'
    );
  }

    const options = d.classes
      .filter(
        (c) =>
          c.gradeId === m.gradeId &&
          c.yearId === m.yearId &&
          (d.user.role === 'admin' ||
            d.teachingAssignments.some((t) => t.sectionId === c.id && t.subjectId === m.subjectId && t.teacherId === d.user.id))
      )
      .map((c) => [c.id, sectionName(d, c.id)]);

    const quizSettings =
      m.kind === 'quiz'
        ? `<div class="form-grid">
            ${field('Maximum attempts', 'attemptLimit', r.attemptLimit || 1, 'number', 'required min="1" max="5"')}
            ${field('Time limit per attempt (minutes)', 'timeLimit', r.timeLimit || 30, 'number', 'required min="1" max="180"')}
          </div>`
        : '';

    f(
      'Release: ' + m.title,
      'school.release.save',
      h('id', r.id) +
        h('materialId', mid) +
        select('Section', 'sectionId', options, r.sectionId) +
        (r.id ? '<p class="muted">The section cannot change after a release is created.</p>' : '') +
        field('Opens (your local time)', 'opensAt', local(r.opensAt || new Date()), 'datetime-local', 'required') +
        field('Due (your local time)', 'due', local(r.due), 'datetime-local', 'required') +
        field('Closes (optional, your local time)', 'closesAt', local(r.closesAt), 'datetime-local') +
        `<label class="task"><input type="checkbox" name="allowLate" ${r.allowLate ? 'checked' : ''}> Allow late submissions until closing time</label>` +
        quizSettings +
        '<p class="muted note">Each class receives a frozen copy of this version. Changes are blocked once a student starts or submits.</p>'
    );
  }

async function click(action, value, el) {
  const d = ctx.data;
  if (!action.startsWith('school-')) return false;

  const teacherReleaseActions = [
    'school-release',
    'school-release-edit',
    'school-withdraw'
  ];

  if (
    teacherReleaseActions.includes(action) &&
    d.user.role !== 'teacher'
  ) {
    open(
      'Teacher-controlled releases',
      `
        <p>
          Admin publishes activities through the Curriculum library.
          Assigned teachers release those activities to their students.
        </p>
        <div class="form-actions">
          ${button('Close', 'close', '', 'btn primary')}
        </div>
      `
    );

    return true;
  }

    switch (action) {
      case 'school-room':
        f(value ? 'Edit Room' : 'Add Room', 'school.room.save',
          h('originalName', value) + field('Room Name', 'name', value || '', 'text', 'required maxlength="200"'));
        break;
      case 'school-year': {
        const v = get(d, 'schoolYears', value) || {};
        f(
          'School year',
          'school.year.save',
          h('id', v.id) +
            field('Year name', 'name', v.name, 'text', 'required') +
            select('Current quarter', 'currentQuarter', qOptions, v.currentQuarter || 1) +
            `<label class="task"><input type="checkbox" name="active" ${v.active ? 'checked' : ''}> Active school year</label>`
        );
        break;
      }

      case 'school-grade': {
        const v = get(d, 'gradeLevels', value) || {};
        f('Grade level', 'school.grade.save', h('id', v.id) + field('Grade name', 'name', v.name, 'text', 'required'));
        break;
      }

      case 'school-subject': {
        const offering = get(d, 'gradeSubjects', value);
        const context = offering
          ? h('id', offering.id) + h('yearId', offering.yearId) + h('gradeId', offering.gradeId) +
            `<p>${e(yearName(d, offering.yearId))} · ${e(gradeName(d, offering.gradeId))}</p>`
          : yearGrade({});
        f(offering ? 'Edit subject offering' : 'Add subject offering', 'school.subject.save',
          context + field('Subject name', 'name', offering?.name || '', 'text', 'required maxlength="200"'));
        break;
      }

      case 'school-section': {
        const v = get(d, 'classes', value) || {};
        f(
          'Section',
          'school.section.save',
          h('id', v.id) +
            yearGrade(v) +
            field('Section name', 'name', v.name, 'text', 'required') +
            select('Adviser', 'adviserId', teachers(), v.adviserId) +
            select('Room', 'room', [...new Set([v.room,...(d.rooms || [])].filter(Boolean))].map(name => [name,name]), v.room, 'required')
        );
        break;
      }

      case 'school-teaching': {
        const v = get(d, 'teachingAssignments', value) || {};
        const dayCheckboxes = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
          .map(
            (day, n) =>
              `<label><input type="checkbox" name="days" value="${n}" ${(v.days || [1, 2, 3, 4, 5]).includes(n) ? 'checked' : ''}> ${day}</label>`
          )
          .join('');

        const host = document.querySelector('.board-editor-host');
        if (!host) break;
        const sectionOptions = ctx.route === 'classes' ? sections().filter(([id]) =>
          d.classes.find(c => c.id === id)?.yearId === (ctx.boardYear || d.schoolYears.find(y => y.active)?.id || d.schoolYears[0]?.id)) : sections();
        const fields =
          h('id', v.id || '') + select('Section', 'sectionId', sectionOptions, v.sectionId || ctx.boardSection, 'data-teaching-section') +
            '<div id="teaching-subject"></div>' +
            select('Teacher', 'teacherId', teachers(), v.teacherId || ctx.boardTeacher) +
            (v.time && !timeRange(v.time) ? '<p>Previous schedule: ' + e(v.time) + '</p>' : '') + field('Start Time','starts',timeRange(v.time)?.[0] || '', 'time','required') + field('End Time','ends',timeRange(v.time)?.[1] || '', 'time','required') +
            select('Room', 'room', [...new Set([v.room,...(d.rooms || [])].filter(Boolean))].map(name => [name,name]), v.room || ctx.boardRoom, 'required') +
            `<fieldset><legend>Teaching days</legend><div class="school-days">${dayCheckboxes}</div></fieldset>`;
        host.innerHTML = '<form id="school-form" class="board-editor"><h3>' + (v.id ? 'Edit Teaching Assignment' : 'Assign Teacher') + '</h3>' +
          h('schoolAction','school.teaching.save') + '<div class="board-fields">' + fields + '</div><p class="form-error" role="alert"></p><footer>' +
          button('Cancel','board-cancel') + '<button class="btn primary" type="submit">Save Assignment</button></footer></form>';
        host.querySelector('select').focus();
        teachingSubjects(v.subjectId);
        break;
      }

      case 'school-enrollment': {
        const v = get(d, 'enrollments', value) || {};
        const studentOpts = opts(d.users.filter((u) => u.role === 'student' && u.active));

        f(
          'Student enrollment',
          'school.enrollment.save',
          h('id', v.id) +
            select('Student', 'studentId', studentOpts, v.studentId) +
            select('Section', 'sectionId', sections(), v.sectionId, 'data-enrollment-section') +
            select('Status', 'status', [['draft', 'Draft'], ['confirmed', 'Confirmed'], ['withdrawn', 'Withdrawn']], v.status) +
            '<fieldset><legend>Enrolled subjects</legend><div id="enrollment-subjects"></div></fieldset>'
        );
        enrollmentSubjects();
        break;
      }

      case 'school-weights': {
        const weightInputs = ['written', 'exam', 'performance']
          .map((k) => field(k + ' (%)', k, d.gradeWeights[k], 'number', 'required min="0" max="100"'))
          .join('');

        f(
          'Grading weights',
          'school.weights.save',
          weightInputs + '<p>Must total 100%. Changes apply to calculated reports; recorded scores stay unchanged.</p>'
        );
        break;
      }

      case 'school-reuse': {
        const source = get(d, 'curriculum', value);
        const targets = d.gradeSubjects.filter(s => s.yearId !== source.yearId);
        if (!targets.length) {
          open('Reuse material', '<p>Add a subject offering for the destination school year in Academic Setup first.</p>');
          break;
        }
        f('Reuse in another school year', 'school.material.reuse', h('id', source.id) +
          `<p>Create an independent draft of <strong>${e(source.title)}</strong>.</p>` +
          select('Destination subject, grade and school year', 'subjectId',
            [['', 'Select an offering'], ...targets.map(s => [s.id, offeringName(d, s.id)])], '', 'required') +
          select('Destination quarter', 'quarter', qOptions, source.quarter));
        break;
      }
      case 'school-material': {
        const m = get(d, 'curriculum', value) || {};
        f(
          'Learning material',
          'school.material.save',
          h('id', m.id) +
            select('Subject offering', 'subjectId', offerings(), m.subjectId) +
            `<div class="form-grid">
              ${select('Quarter', 'quarter', qOptions, m.quarter || 1)}
              ${select(
                'Material type',
                'kind',
                [['lesson', 'Lesson'], ['activity', 'Activity / performance task'], ['quiz', 'Online quiz']],
                m.kind,
                'data-material-kind'
              )}
            </div>` +
            field('Title', 'title', m.title, 'text', 'required maxlength="200"') +
            `<div data-kind="lesson">${area('Lesson text', 'body', m.body)}</div>` +
            `<div data-kind="activity quiz">
              ${area('Instructions', 'instructions', m.instructions)}
              ${select('Grading category', 'category', [['written', 'Written work'], ['performance', 'Performance task'], ['exam', 'Exam / quiz']], m.category)}
              ${field('Maximum score', 'maxScore', m.maxScore || 100, 'number', 'min="1" max="1000"')}
              ${area('Student-visible rubric / criteria', 'rubric', m.rubric)}
            </div>` +
            attachment() +
            (m.file ? `<p>Current attachment: ${e(m.file.name)}. Leave upload empty to retain it.</p>` : '') +
            `<div data-kind="quiz">
              <h3>Quiz questions</h3>
              <div id="quiz-questions">${(m.questions || []).map(question).join('')}</div>
              ${button('Add question', 'school-question-add')}
            </div>`
        );
        kindFields();
        break;
      }

      case 'school-question-add':
        document.querySelector('#quiz-questions').insertAdjacentHTML('beforeend', question());
        break;

      case 'school-question-remove':
        el.closest('.quiz-question').remove();
        break;

      case 'school-preview': {
        const m = get(d, 'curriculum', value);
        const questionsPreview =
          m.questions
            ?.map(
              (q, i) => `
              <section class="quiz-question">
                <b>${i + 1}. ${e(q.prompt)}</b>
                <ol>${q.options.map((o, n) => `<li>${e(o)}${q.answer === n ? ' ✓ Correct' : ''}</li>`).join('')}</ol>
              </section>`
            )
            .join('') || '';

        const audienceNote =
          m.kind === 'lesson'
            ? 'Published lessons are visible to enrolled students and assigned teachers.'
            : 'Students see this activity only after a class release opens. Correct answers are never included in student responses.';

        open(
          m.title,
          `<p class="muted">${e(offeringName(d, m.subjectId))} · Quarter ${m.quarter} · ${e(m.status)} · v${m.version}</p>
          <p class="prewrap lesson-body">${e(m.body || m.instructions)}</p>
          ${m.rubric ? `<h3>Rubric</h3><p class="prewrap">${e(m.rubric)}</p>` : ''}
          ${m.file ? button('Download ' + e(m.file.name), 'school-file', m.id) : ''}
          ${questionsPreview}
          <p class="muted note">${audienceNote}</p>`
        );
        break;
      }

           case 'school-file': {
        const material = get(d, 'curriculum', value);

        try {
          await downloadAttachment(material?.file);
        } catch (error) {
          open(
            'Download unavailable',
            `<p>${e(error.message)}</p>
             ${button('Close', 'close', '', 'btn primary')}`
          );
        }

        break;
      }

     case 'school-publish':
case 'school-publish-selected': {
  if (d.user.role !== 'admin') {
    open(
      'Administrator access required',
      `
        <p>Only administrators can publish curriculum materials.</p>
        ${button('Close', 'close', '', 'btn primary')}
      `
    );
    break;
  }

  const ids = action === 'school-publish'
    ? [value]
    : [
        ...document.querySelectorAll(
          '[data-material-select]:checked'
        )
      ].map(input => input.value);

  const uniqueIds = [...new Set(ids)];

  if (!uniqueIds.length) {
    open(
      'Select materials',
      `
        <p>Select at least one draft before publishing.</p>
        ${button('Close', 'close', '', 'btn primary')}
      `
    );
    break;
  }

  const selected = uniqueIds.map(id =>
    d.curriculum.find(material => material.id === id)
  );

  if (selected.some(material =>
    !material || material.status !== 'draft'
  )) {
    open(
      'Drafts required',
      `
        <p>
          Only existing drafts can be published.
          Refresh the library and check your selection.
        </p>
        ${button('Close', 'close', '', 'btn primary')}
      `
    );
    break;
  }

  const lessons = selected.filter(material =>
    material.kind === 'lesson'
  );

  const activities = selected.filter(material =>
    material.kind !== 'lesson'
  );

  const lines = [
    `Publish ${selected.length} material${selected.length === 1 ? '' : 's'}?`,
    '',
    ...selected.map(material => `• ${material.title}`),
    '',
    ...(lessons.length ? [
      `${lessons.length} lesson/handout(s): available immediately to assigned teachers and enrolled students.`
    ] : []),
    ...(activities.length ? [
      `${activities.length} activity/quiz material(s): available to assigned teachers first.`,
      'Teachers must release these activities to their sections before students can access them.'
    ] : []),
    '',
    'Access follows each material’s school year, grade and subject.',
    'Publishing a revision archives its previous master version. Existing class releases remain unchanged.'
  ];

  if (!window.confirm(lines.join('\n'))) {
    break;
  }

  const message = lessons.length && activities.length
    ? 'Lessons published to teachers and students. Activities published to teachers for class release.'
    : lessons.length
      ? 'Lessons published to assigned teachers and enrolled students.'
      : 'Activities published to assigned teachers. Teacher release is required for student access.';

  await apply(
    'school.material.publish',
    { ids: uniqueIds },
    message
  );

  break;

      }

      case 'school-revise':
        await apply('school.material.revise', { id: value }, 'A new draft revision is ready to edit.');
        break;

      case 'school-archive':
        f(
          'Archive material',
          'school.material.archive',
          h('id', value) +
            '<p>This hides the master material from the library. Existing class releases, submissions and grades remain available.</p>'
        );
        break;

      case 'school-release':
        releaseForm(value);
        break;

      case 'school-release-edit': {
        const r = get(d, 'releases', value);
        releaseForm(r.materialId, r);
        break;
      }

      case 'school-withdraw':
        f(
          'Withdraw release',
          'school.release.withdraw',
          h('id', value) +
            '<p>Students will no longer see this activity. Releases that have been started or submitted cannot be withdrawn.</p>'
        );
        break;

      case 'school-quiz': {
        await apply('school.quiz.start', { releaseId: value }, 'Quiz attempt started.');
        const a = ctx.data.assignments.find((a) => a.id === value);
                const attempt = ctx.data.quizAttempts
          .filter(item =>
            item.releaseId === value &&
            !item.finishedAt
          )
          .sort(
            (left, right) =>
              right.attemptNumber - left.attemptNumber
          )[0];
        if (!attempt) throw Error('No active attempt.');

        const questionFields = a.questions
          .map(
            (q, i) => `
            <fieldset class="quiz-question">
              <legend>${i + 1}. ${e(q.prompt)}</legend>
              ${q.options
                .map((o, n) => `<label class="task"><input type="radio" name="answer-${i}" value="${n}" required> ${e(o)}</label>`)
                .join('')}
            </fieldset>`
          )
          .join('');

        f(
          a.title,
          'school.quiz.submit',
          h('releaseId', value) +
            h('attemptId', attempt.id) +
            `<p class="quiz-deadline">Submit by ${e(
              new Date(attempt.expiresAt).toLocaleString()
            )}. Time continues if you close this dialog. Unsubmitted answers are not saved.</p>` +
            questionFields
        );
        break;
      }
    }

    return true;
  }

  // Toggle visibility and disabled state of material-kind-specific field groups so hidden fields don't block HTML5 validation
  function kindFields() {
    const root = document.querySelector('#school-form');
    const kind = root.elements.kind?.value;
    if (!kind) return;

    root.querySelectorAll('[data-kind]').forEach((el) => {
      el.hidden = !el.dataset.kind.split(' ').includes(kind);
      el.querySelectorAll('input,select,textarea').forEach((input) => (input.disabled = el.hidden));
    });
  }

  function change(el) {
    if (el.hasAttribute('data-school-filter')) {
      ctx[el.name] = el.value;
      if (['schoolYear', 'schoolGrade'].includes(el.name)) ctx.schoolSubject = '';
      render();
      return true;
    }
    if (el.hasAttribute('data-enrollment-section')) enrollmentSubjects();
    if (el.hasAttribute('data-teaching-section')) teachingSubjects();
    if (el.hasAttribute('data-material-kind')) kindFields();
  }

  async function submit(formEl, fd) {
    const action = fd.get('schoolAction');
    if (!action) return false;

    const p = Object.fromEntries(fd);
    p.active = fd.has('active');
    p.allowLate = fd.has('allowLate');
    p.subjectIds = fd.getAll('subjectIds');
    p.days = fd.getAll('days');

    if (action === 'school.teaching.save') {
      p.time = p.starts + '–' + p.ends;
      if (!timeRange(p.time)) throw new Error('End Time must be later than Start Time.');
      const existing = ctx.data.teachingAssignments.find(row => row.id === p.id);
      if (existing && existing.teacherId !== p.teacherId) {
        const name = ctx.data.users.find(user => user.id === existing.teacherId)?.name || 'the current teacher';
        if (!window.confirm('Replace ' + name + ' for this section and subject?')) return true;
        p.replaceTeacherId = existing.teacherId;
      }
    }
    if (p.attachment?.size) p.file = await readFile(p.attachment);
    delete p.attachment;

    if (action === 'school.material.save' && p.kind === 'quiz') {
      p.questions = [...formEl.querySelectorAll('.quiz-question')].map((el) => ({
        type: el.querySelector('[name=questionType]').value,
        prompt: el.querySelector('[name=questionPrompt]').value,
        options: el
          .querySelector('[name=questionOptions]')
          .value.split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
        answer: Number(el.querySelector('[name=questionAnswer]').value) - 1,
      }));
    }

        if (action === 'school.quiz.submit') {
      const assignment = ctx.data.assignments.find(
        item => item.id === p.releaseId
      );

      if (!assignment) {
        throw new Error(
          'This quiz is unavailable. Refresh and reopen it.'
        );
      }

      p.answers = assignment.questions.map((question, index) => {
        const selected = fd.get('answer-' + index);

        if (selected === null || selected === '') {
          throw new Error('Answer every question.');
        }

        const answer = Number(selected);

        if (
          !Number.isInteger(answer) ||
          answer < 0 ||
          answer >= question.options.length
        ) {
          throw new Error('Select a valid answer for every question.');
        }

        return answer;
      });
    }

    for (const key of ['opensAt', 'due', 'closesAt']) {
      if (p[key]) p[key] = new Date(p[key]).toISOString();
    }

   await apply(
  action,
  p,
  action === 'school.quiz.submit'
    ? 'Quiz submitted and scored.'
    : action === 'school.release.save'
      ? 'Class release saved.'
      : 'School records saved.'
);

if (action === 'school.material.reuse') {
  const target = get(ctx.data, 'gradeSubjects', p.subjectId);
  Object.assign(ctx, { schoolYear: target.yearId, schoolGrade: target.gradeId,
    schoolSubject: target.id, schoolQuarter: p.quarter, materialStatus: 'draft' });
  render();
}

if (action === 'school.release.save') {
  const release = ctx.data.releases.find(item =>
    p.id
      ? item.id === p.id
      : item.materialId === p.materialId &&
        item.sectionId === p.sectionId
  );

  if (!release) {
    throw new Error(
      'The save returned, but the release was not found in your account data. ' +
      'Refresh and check Class releases before trying again.'
    );
  }

  // Clear filters so the saved release is not hidden.
  Object.assign(ctx, {
    schoolYear: '',
    schoolGrade: '',
    schoolSubject: '',
    schoolQuarter: ''
  });

  render();

  const scheduled = Date.parse(release.opensAt) > Date.now();

  open('Class release saved', `
    <h3>${e(release.snapshot.title)}</h3>

    <dl class="settings-details">
      <dt>Section</dt>
      <dd>${e(sectionName(ctx.data, release.sectionId))}</dd>

      <dt>Status</dt>
      <dd>${scheduled ? 'Scheduled' : 'Released'}</dd>

      <dt>Opens</dt>
      <dd>${e(new Date(release.opensAt).toLocaleString('en-PH'))}</dd>

      <dt>Deadline</dt>
      <dd>${e(new Date(release.due).toLocaleString('en-PH'))}</dd>

      <dt>Release ID</dt>
      <dd>${e(release.id)}</dd>
    </dl>

    <p class="muted note">
      ${scheduled
        ? 'Enrolled students will see this activity when its opening time arrives.'
        : 'This release is available to students enrolled in this section and subject.'}
    </p>

    <p class="muted note">
      The “Release to class” button remains available for releasing
      this material to another section. Existing releases appear
      in the Class releases table.
    </p>

    <div class="form-actions">
      ${button('Close', 'close', '', 'btn primary')}
    </div>
  `);

  return true;
}

close();
return true;

  }

  return { click, change, submit };
}