// dist/js/shared/student-workflow.js

import {
  migrate,
  schoolProjection,
  checkSubmission,
  teaches
} from './school.js';

// ======================================================
// ACTIVITY DISPLAY RULES
// ======================================================

export const ACTIVITY_TABS = Object.freeze([
  Object.freeze({ id: 'todo', label: 'To do' }),
  Object.freeze({ id: 'submitted', label: 'Submitted' }),
  Object.freeze({ id: 'graded', label: 'Graded' }),
  Object.freeze({ id: 'closed', label: 'Closed' })
]);

const VALID_TABS = new Set(
  ACTIVITY_TABS.map(tab => tab.id)
);

function asArray(value) {
  return Array.isArray(value) ? value : [];
}

function timestamp(value) {
  if (
    value === null ||
    value === undefined ||
    value === ''
  ) {
    return null;
  }

  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }

  if (value instanceof Date) {
    const result = value.getTime();
    return Number.isFinite(result) ? result : null;
  }

  if (typeof value !== 'string') {
    return null;
  }

  const result = Date.parse(value);
  return Number.isFinite(result) ? result : null;
}

function currentTime(now) {
  const result = timestamp(now);

  if (result === null) {
    throw new TypeError('A valid current time is required.');
  }

  return result;
}

function availabilityResult(
  state,
  reason,
  isOverdue = false
) {
  return {
    state,
    canSubmit: state === 'open',
    isOverdue,
    reason
  };
}

export function findStudentSubmission(
  submissions,
  assignmentId,
  studentId
) {
  if (!assignmentId || !studentId) {
    return null;
  }

  return asArray(submissions).find(submission =>
    submission &&
    submission.assignmentId === assignmentId &&
    submission.studentId === studentId
  ) || null;
}

export function getActivityAvailability(
  assignment,
  now = Date.now()
) {
  const time = currentTime(now);

  if (!assignment) {
    return availabilityResult(
      'unavailable',
      'This activity is unavailable.'
    );
  }

  if (
    assignment.releaseStatus &&
    assignment.releaseStatus !== 'published'
  ) {
    return availabilityResult(
      'unavailable',
      'This activity is no longer available.'
    );
  }

  const opensAt = timestamp(assignment.opensAt);
  const dueAt = timestamp(assignment.due);
  const closesAt = timestamp(assignment.closesAt);

  const hasOpening =
    assignment.opensAt !== null &&
    assignment.opensAt !== undefined &&
    assignment.opensAt !== '';

  const hasClosing =
    assignment.closesAt !== null &&
    assignment.closesAt !== undefined &&
    assignment.closesAt !== '';

  const invalidSchedule =
    dueAt === null ||
    (hasOpening && opensAt === null) ||
    (hasClosing && closesAt === null) ||
    (opensAt !== null && opensAt > dueAt) ||
    (closesAt !== null && closesAt < dueAt);

  if (invalidSchedule) {
    return availabilityResult(
      'unavailable',
      'The activity schedule needs to be checked by your teacher.'
    );
  }

  if (opensAt !== null && time < opensAt) {
    return availabilityResult(
      'scheduled',
      'This activity has not opened yet.'
    );
  }

  const isOverdue = time > dueAt;

  if (closesAt !== null && time > closesAt) {
    return availabilityResult(
      'closed',
      'The submission window has closed.',
      isOverdue
    );
  }

  if (isOverdue && assignment.allowLate !== true) {
    return availabilityResult(
      'closed',
      'The deadline has passed. Late submissions are not allowed.',
      true
    );
  }

  return availabilityResult(
    'open',
    isOverdue
      ? 'The deadline has passed, but late submissions are still accepted.'
      : 'This activity is open for submission.',
    isOverdue
  );
}

export function getStudentActivityState(
  assignment,
  submission = null,
  now = Date.now()
) {
  const matchingSubmission =
    assignment?.id &&
    submission?.assignmentId === assignment.id
      ? submission
      : null;

  const baseAvailability = getActivityAvailability(assignment, now);
  const isQuiz = assignment?.kind === 'quiz';

  const revision = !isQuiz
    ? revisionWindow(matchingSubmission, now)
    : null;

  let availability = baseAvailability;

  // A revision cannot restore a withdrawn or otherwise unavailable activity.
  if (
    revision &&
    ['open', 'closed'].includes(baseAvailability.state)
  ) {
    availability = availabilityResult(
      revision.open ? 'open' : 'closed',
      revision.open
        ? 'Your teacher has requested a revised submission.'
        : 'Your revision deadline has passed.',
      !revision.open
    );
  }

  const hasSubmission = Boolean(matchingSubmission);
  const needsRevision = Boolean(revision);

  const isGraded =
    hasSubmission &&
    !needsRevision &&
    matchingSubmission.score != null;

  const submittedAt = timestamp(matchingSubmission?.submittedAt);

  // A completed revision is evaluated against its individual deadline.
  const completedRevision =
    matchingSubmission?.revisionRequest?.status === 'resubmitted'
      ? matchingSubmission.revisionRequest
      : null;

  const dueAt = timestamp(
    completedRevision?.dueAt || assignment?.due
  );

  const isLateSubmission =
    hasSubmission &&
    !needsRevision &&
    submittedAt !== null &&
    dueAt !== null &&
    submittedAt > dueAt;

  const visible = ['open', 'closed'].includes(availability.state);

  let tab = null;

  if (visible) {
    if (needsRevision) {
      tab = availability.canSubmit ? 'todo' : 'closed';
    } else if (isGraded) {
      tab = 'graded';
    } else if (hasSubmission) {
      tab = 'submitted';
    } else {
      tab = availability.canSubmit ? 'todo' : 'closed';
    }
  }

  const label = needsRevision && visible
    ? revision.open
      ? 'Needs revision'
      : 'Revision overdue'
    : ACTIVITY_TABS.find(item => item.id === tab)?.label ||
      (availability.state === 'scheduled'
        ? 'Not open yet'
        : 'Unavailable');

  const badges = [];

  if (needsRevision) badges.push(label);
  if (isLateSubmission) badges.push('Submitted late');

  if (tab === 'todo' && availability.isOverdue) {
    badges.push('Overdue');
  }

  return {
    tab,
    label,
    visible,
    availability: availability.state,
    reason: availability.reason,
    hasSubmission,
    isGraded,
    needsRevision,
    revisionDueAt: revision?.request.dueAt || null,
    revisionInstructions: revision?.request.instructions || '',
    isLateSubmission,
    isOverdue: availability.isOverdue,
    badges,

    canSubmitWritten:
      !isQuiz &&
      availability.canSubmit &&
      !isGraded,

    canReplaceWritten:
      !isQuiz &&
      availability.canSubmit &&
      hasSubmission &&
      !isGraded,

    quizWindowOpen:
      isQuiz &&
      availability.canSubmit
  };
}

export function compareActivityDeadlines(left, right) {
  const leftAssignment = left?.assignment || {};
  const rightAssignment = right?.assignment || {};

  const leftDue = timestamp(leftAssignment.due);
  const rightDue = timestamp(rightAssignment.due);

  if (leftDue !== rightDue) {
    if (leftDue === null) return 1;
    if (rightDue === null) return -1;

    return leftDue - rightDue;
  }

  const titleComparison = String(
    leftAssignment.title || ''
  ).localeCompare(
    String(rightAssignment.title || '')
  );

  if (titleComparison !== 0) {
    return titleComparison;
  }

  return String(leftAssignment.id || '').localeCompare(
    String(rightAssignment.id || '')
  );
}

export function buildStudentActivityRows(
  data,
  now = Date.now()
) {
  if (
    data?.user?.role !== 'student' ||
    !data.user.id
  ) {
    return [];
  }

  const time = currentTime(now);
  const studentId = data.user.id;

  return asArray(data.assignments)
    .filter(assignment => assignment?.id)
    .map(assignment => {
      const submission = findStudentSubmission(
        data.submissions,
        assignment.id,
        studentId
      );

      return {
        assignment,
        submission,
        state: getStudentActivityState(
          assignment,
          submission,
          time
        )
      };
    })
    .filter(row => row.state.visible)
    .sort(compareActivityDeadlines);
}

export function filterStudentActivityRows(
  rows,
  {
    tab = 'all',
    subject = '',
    quarter = '',
    search = ''
  } = {}
) {
  if (tab !== 'all' && !VALID_TABS.has(tab)) {
    return [];
  }

  const query = String(search ?? '')
    .trim()
    .toLowerCase();

  const hasQuarter =
    quarter !== '' &&
    quarter !== null &&
    quarter !== undefined;

  const selectedQuarter = hasQuarter
    ? Number(quarter)
    : null;

  if (
    hasQuarter &&
    (
      !Number.isInteger(selectedQuarter) ||
      selectedQuarter < 1 ||
      selectedQuarter > 4
    )
  ) {
    return [];
  }

  return asArray(rows).filter(row => {
    if (!row?.assignment || !row?.state?.visible) {
      return false;
    }

    const assignment = row.assignment;

    if (tab !== 'all' && row.state.tab !== tab) {
      return false;
    }

    if (subject && assignment.subject !== subject) {
      return false;
    }

    if (
      hasQuarter &&
      Number(assignment.quarter) !== selectedQuarter
    ) {
      return false;
    }

    if (query) {
      const searchableText = [
        assignment.title || '',
        assignment.subject || ''
      ].join(' ').toLowerCase();

      if (!searchableText.includes(query)) {
        return false;
      }
    }

    return true;
  });
}

export function countStudentActivities(rows) {
  const counts = {
    todo: 0,
    submitted: 0,
    graded: 0,
    closed: 0,
    total: 0,
    overdue: 0
  };

  for (const row of asArray(rows)) {
    if (!row?.state?.visible) continue;

    const tab = row.state.tab;

    if (!VALID_TABS.has(tab)) continue;

    counts[tab] += 1;
    counts.total += 1;

    if (tab === 'todo' && row.state.isOverdue) {
      counts.overdue += 1;
    }
  }

  return counts;
}

export function getNextStudentActivities(
  data,
  limit = 4,
  now = Date.now()
) {
  const numericLimit = Number(limit);

  const size = Number.isFinite(numericLimit)
    ? Math.max(0, Math.floor(numericLimit))
    : 4;

  return buildStudentActivityRows(data, now)
    .filter(row => row.state.tab === 'todo')
    .slice(0, size);
}

// ======================================================
// DRAFT AND HISTORY DATA
// ======================================================

function requireCondition(condition, message, status = 400) {
  if (condition) return;

  const error = new Error(message);
  error.status = status;
  throw error;
}

/**
 * Add the new collections without replacing existing records.
 *
 * Call this from the domain layer before projection or mutation.
 */
export function initializeStudentWorkflow(db) {
  migrate(db);

  if (db.assignmentDrafts === undefined) {
    db.assignmentDrafts = [];
  }

  if (db.submissionHistory === undefined) {
    db.submissionHistory = [];
  }

  requireCondition(
    Array.isArray(db.assignmentDrafts),
    'Assignment draft storage is invalid.',
    500
  );

  requireCondition(
    Array.isArray(db.submissionHistory),
    'Submission history storage is invalid.',
    500
  );

  return db;
}

/**
 * Resolve identity from stored accounts.
 * Never trust a role or studentId supplied in an action payload.
 */
function authenticatedUser(db, identity) {
  const user = db.users.find(item =>
    item.id === identity?.id &&
    item.active
  );

  requireCondition(
    user,
    'Please log in.',
    401
  );

  return user;
}

function authenticatedStudent(db, identity) {
  const user = authenticatedUser(db, identity);

  requireCondition(
    user.role === 'student',
    'Only students can manage their own drafts.',
    403
  );

  return user;
}

function appendAudit(db, user, action, target) {
  db.audit.push({
    id: crypto.randomUUID(),
    actor: user.name,
    action,
    target,
    at: new Date().toISOString()
  });

  if (db.audit.length > 2000) {
    db.audit.splice(0, db.audit.length - 2000);
  }
}

function revisionWindow(submission, now = Date.now()) {
  const request = submission?.revisionRequest;

  if (!request || request.status !== 'requested') {
    return null;
  }

  const deadline = timestamp(request.dueAt);

  return {
    request,
    deadline,
    open: deadline !== null && currentTime(now) <= deadline
  };
}

function returnSubmissionForRevision(db, identity, payload = {}) {
  initializeStudentWorkflow(db);

  const user = authenticatedUser(db, identity);

  requireCondition(
    ['teacher', 'admin'].includes(user.role),
    'Only teachers and administrators can return work.',
    403
  );

  const submission = db.submissions.find(
    item => item.id === payload.id
  );

  requireCondition(submission, 'Submission not found.', 404);

  const release = db.releases.find(
    item => item.id === submission.assignmentId
  );

  requireCondition(
    release &&
    teaches(db, user, release.sectionId, release.subjectId),
    'You cannot return this submission.',
    403
  );

  requireCondition(
    release.status === 'published' &&
    release.snapshot.kind !== 'quiz',
    'Only published written activities can be returned for revision.',
    400
  );

  const instructions = typeof payload.instructions === 'string'
    ? payload.instructions.trim()
    : '';

  requireCondition(
    instructions.length > 0 && instructions.length <= 4000,
    'Enter revision instructions of no more than 4,000 characters.'
  );

  const dueAt = timestamp(payload.dueAt);

  requireCondition(
    dueAt !== null && dueAt > Date.now(),
    'Choose a revision deadline in the future.'
  );

  requireCondition(
    payload.submittedAt === submission.submittedAt,
    'The student submitted newer work. Reopen the review before returning it.',
    409
  );

  requireCondition(
    submission.revisionRequest?.status !== 'requested',
    'This submission has already been returned for revision.',
    409
  );

  const requestedAt = new Date().toISOString();

  const request = {
    id: crypto.randomUUID(),
    status: 'requested',
    instructions,
    dueAt: new Date(dueAt).toISOString(),
    requestedAt,
    requestedBy: user.id,
    previousGrade: {
      score: submission.score ?? null,
      feedback: submission.feedback || '',
      graderId: submission.graderId || null,
      gradedAt: submission.gradedAt || null
    }
  };

  submission.revisionRequests = [
    ...asArray(submission.revisionRequests),
    structuredClone(request)
  ];

  submission.revisionRequest = request;

  // Returned work requires a new assessment.
  submission.score = null;
  submission.feedback = '';
  delete submission.graderId;
  delete submission.gradedAt;

  // Draft assessments of the previous work are now outdated.
  if (Array.isArray(db.gradeDrafts)) {
    db.gradeDrafts = db.gradeDrafts.filter(
      item => item.submissionId !== submission.id
    );
  }

  appendAudit(
    db,
    user,
    'submission.return',
    submission.id
  );

  return submission.id;
}

/**
 * Check the authoritative release and current enrollment.
 * Drafts are for written activities, not online quiz answers.
 */
function writableActivity(db, user, assignmentId) {
  const release = db.releases.find(
    item => item.id === assignmentId
  );

  requireCondition(
    release,
    'This activity is unavailable.',
    404
  );

  requireCondition(
    release.snapshot.kind !== 'quiz',
    'Online quizzes do not use assignment drafts.'
  );

  const submission = findStudentSubmission(
    db.submissions,
    assignmentId,
    user.id
  );

  const revision = revisionWindow(submission);

  if (revision) {
    requireCondition(
      revision.open,
      'Your revision deadline has passed. Contact your teacher.',
      409
    );

    // Use the stored teacher-authorized deadline.
    // The original release is not modified.
    checkSubmission(db, user, {
      ...release,
      due: revision.request.dueAt,
      closesAt: revision.request.dueAt,
      allowLate: false
    });
  } else {
    checkSubmission(db, user, release);
  }

  requireCondition(
    submission?.score == null,
    'Graded work cannot be changed.',
    409
  );

  return release;
}
/**
 * A student may delete their own draft even after the activity closes.
 * Deleting a draft never deletes an actual submission.
 */

export function findStudentDraft(
  drafts,
  assignmentId,
  studentId
) {
  if (!assignmentId || !studentId) return null;

  return asArray(drafts).find(draft =>
    draft &&
    draft.assignmentId === assignmentId &&
    draft.studentId === studentId
  ) || null;
}

export function saveStudentDraft(db, identity, payload = {}) {
  initializeStudentWorkflow(db);

  const user = authenticatedStudent(db, identity);

  requireCondition(
    typeof payload.assignmentId === 'string' &&
    payload.assignmentId.length > 0,
    'Select an activity.'
  );

  writableActivity(db, user, payload.assignmentId);

  requireCondition(
    typeof payload.text === 'string' &&
    payload.text.length <= 10000,
    'Your draft must be text of no more than 10,000 characters.'
  );

  const existing = findStudentDraft(
    db.assignmentDrafts,
    payload.assignmentId,
    user.id
  );

  const expectedRevision = payload.revision ?? 0;
  const actualRevision = existing?.revision ?? 0;

  requireCondition(
    Number.isInteger(expectedRevision) &&
    expectedRevision >= 0,
    'The draft revision is invalid.'
  );

  requireCondition(
    expectedRevision === actualRevision,
    'This draft changed in another tab. Refresh before saving again.',
    409
  );

  const savedAt = new Date().toISOString();

  const draft = {
    id: existing?.id || crypto.randomUUID(),
    studentId: user.id,
    assignmentId: payload.assignmentId,
    text: payload.text,
    revision: actualRevision + 1,
    createdAt: existing?.createdAt || savedAt,
    updatedAt: savedAt
  };

  if (existing) {
    Object.assign(existing, draft);
  } else {
    db.assignmentDrafts.push(draft);
  }

  appendAudit(
    db,
    user,
    'student.draft.save',
    payload.assignmentId
  );

  return draft.id;
}

export function deleteStudentDraft(db, identity, payload = {}) {
  initializeStudentWorkflow(db);

  const user = authenticatedStudent(db, identity);

  requireCondition(
    typeof payload.assignmentId === 'string' &&
    payload.assignmentId.length > 0,
    'Select an activity.'
  );

  const draft = findStudentDraft(
    db.assignmentDrafts,
    payload.assignmentId,
    user.id
  );

  if (!draft) {
    return null;
  }

  requireCondition(
    Number.isInteger(payload.revision) &&
    payload.revision === draft.revision,
    'This draft changed in another tab. Refresh before deleting it.',
    409
  );

  db.assignmentDrafts = db.assignmentDrafts.filter(
    item => item.id !== draft.id
  );

  appendAudit(
    db,
    user,
    'student.draft.delete',
    payload.assignmentId
  );

  return draft.id;
}

/**
 * Domain action dispatcher.
 *
 * The domain layer will call this before its existing action handlers.
 */
export function mutateStudentWorkflow(
  db,
  identity,
  action,
  payload = {}
) {
  if (action === 'student.draft.save') {
    return {
      handled: true,
      result: saveStudentDraft(db, identity, payload)
    };
  }

  if (action === 'student.draft.delete') {
    return {
      handled: true,
      result: deleteStudentDraft(db, identity, payload)
    };
  }

  return {
    handled: false
  };
}

// ======================================================
// SUBMISSION VERSION HISTORY
// ======================================================

function historyVersion(db, submissionId) {
  return db.submissionHistory
    .filter(item => item.submissionId === submissionId)
    .reduce(
      (highest, item) => Math.max(highest, item.version),
      0
    );
}

function submissionSnapshot(submission, version) {
  return {
    id: crypto.randomUUID(),
    submissionId: submission.id,
    assignmentId: submission.assignmentId,
    studentId: submission.studentId,
    version,
    text: submission.text || '',
    file: submission.file
      ? structuredClone(submission.file)
      : null,
    submittedAt: submission.submittedAt,
    recordedAt: new Date().toISOString()
  };
}

/**
 * Capture the current submission before replacing it.
 *
 * This does not change data. The returned copy must be kept internally
 * by the domain layer, never accepted from a client payload.
 */
export function prepareStudentSubmission(
  db,
  identity,
  assignmentId
) {
  initializeStudentWorkflow(db);

  const user = authenticatedStudent(db, identity);

  writableActivity(db, user, assignmentId);

  const previous = findStudentSubmission(
    db.submissions,
    assignmentId,
    user.id
  );

  return previous ? structuredClone(previous) : null;
}

/**
 * Run only AFTER the existing submission.save validation succeeds.
 *
 * The domain layer must perform the submission write and this function
 * inside the same working database transaction/clone.
 *
 * - Preserve the earlier submission when replacing work.
 * - Record the newly saved version.
 * - Clear the student's draft only after successful submission.
 *
 * This is an internal helper, not an API action.
 */
export function completeStudentSubmission(
  db,
  identity,
  assignmentId,
  previousSubmission = null
) {
  initializeStudentWorkflow(db);

  const user = authenticatedStudent(db, identity);

  const current = findStudentSubmission(
    db.submissions,
    assignmentId,
    user.id
  );

  requireCondition(
    current,
    'The saved submission could not be found.',
    500
  );

  const release = db.releases.find(
    item => item.id === assignmentId
  );

  requireCondition(
    release && release.snapshot.kind !== 'quiz',
    'Submission history applies to written activities.',
    400
  );

  requireCondition(
    !previousSubmission ||
    (
      previousSubmission.id === current.id &&
      previousSubmission.assignmentId === assignmentId &&
      previousSubmission.studentId === user.id
    ),
    'The previous submission does not match.',
    500
  );

  let version = historyVersion(db, current.id);

  // Existing installations may have a submission but no history.
  // Preserve that earlier work before adding the replacement.
  if (previousSubmission && version === 0) {
    version = 1;

    db.submissionHistory.push(
      submissionSnapshot(previousSubmission, version)
    );
  }
if (previousSubmission?.revisionRequest?.status === 'requested') {
  const requestId = previousSubmission.revisionRequest.id;

  current.revisionRequest = {
    ...structuredClone(previousSubmission.revisionRequest),
    status: 'resubmitted',
    resubmittedAt: current.submittedAt
  };

  current.revisionRequests = asArray(
    current.revisionRequests
  ).map(request =>
    request.id === requestId
      ? {
          ...request,
          status: 'resubmitted',
          resubmittedAt: current.submittedAt
        }
      : request
  );
}

  version += 1;

  db.submissionHistory.push(
    submissionSnapshot(current, version)
  );

  current.version = version;

  db.assignmentDrafts = db.assignmentDrafts.filter(draft =>
    !(
      draft.studentId === user.id &&
      draft.assignmentId === assignmentId
    )
  );

  return current.id;
}

/**
 * Read a student's versions from an already-authorized state.
 * Newest versions are listed first.
 */
export function getStudentSubmissionHistory(
  history,
  assignmentId,
  studentId
) {
  return asArray(history)
    .filter(item =>
      item.assignmentId === assignmentId &&
      item.studentId === studentId
    )
    .sort((a, b) => b.version - a.version);
}

// ======================================================
// AUTHORIZED DATA PROJECTION
// ======================================================

/**
 * Return only the drafts/history the signed-in account may receive.
 *
 * Drafts:
 * - Student: their own drafts only.
 * - Teacher, parent, admin: no draft content.
 *
 * Submission history:
 * - Student: their own authorized activities.
 * - Parent: linked children's authorized activities.
 * - Teacher: activities in their authorized teaching assignments.
 * - Admin: academic history available to the administrator.
 *
 * This function uses schoolProjection directly, avoiding a circular
 * import from domain.js.
 */
export function projectStudentWorkflow(db, identity) {
  initializeStudentWorkflow(db);

  const user = authenticatedUser(db, identity);
  const academic = schoolProjection(db, user);

  const visibleAssignmentIds = new Set(
    academic.assignments.map(item => item.id)
  );

  const studentIds =
    user.role === 'student'
      ? new Set([user.id])
      : user.role === 'parent'
        ? new Set(asArray(user.children))
        : null;

  const drafts = user.role === 'student'
    ? db.assignmentDrafts.filter(draft =>
        draft.studentId === user.id &&
        visibleAssignmentIds.has(draft.assignmentId)
      )
    : [];

  const history = db.submissionHistory.filter(item => {
    if (!visibleAssignmentIds.has(item.assignmentId)) {
      return false;
    }

    if (studentIds && !studentIds.has(item.studentId)) {
      return false;
    }

    return true;
  });

  return {
    assignmentDrafts: structuredClone(drafts),
    submissionHistory: structuredClone(history)
  };

  
}