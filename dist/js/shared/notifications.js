// The API supplies a role-scoped state. Persist only read identifiers on this device.
export function notifications(data, now = Date.now()) {
  const items = [];
  const add = (type, id, label, detail, stamp, route) => {
    items.push({ key: [type,id,stamp || ''].join('/'), label, detail, stamp, route });
  };
  for (const row of data.announcements) add('notice',row.id,'Announcement',row.title,row.createdAt,'announcements');
  for (const row of data.messages.filter(m => m.to === data.user.id && m.status !== 'hidden')) {
    add('message',row.id,'New message','Open your inbox',row.createdAt || row.at,'messages');
  }
  if (['student','parent'].includes(data.user.role)) {
    const learners = data.user.role === 'student' ? [data.user.id] : data.user.children || [];
    for (const work of data.assignments) {
      const enrolled = learners.filter(id => data.enrollments?.some(en => en.studentId === id && en.status === 'confirmed' && en.sectionId === work.classId &&
        data.subjectEnrollments?.some(se => se.enrollmentId === en.id && se.subjectId === work.subjectId)));
      for (const student of enrolled) {
        const item = data.submissions.find(s => s.studentId === student && s.assignmentId === work.id);
        const detail = data.user.role === 'parent' ? (data.users.find(u => u.id === student)?.name || 'Child') + ' · ' + work.title : work.title;
        const route = data.user.role === 'parent' ? 'dashboard' : 'assignments';
        add('release',work.id + '/' + student,'Released activity',detail,work.opensAt,route);
        if (item?.revisionRequest?.status === 'requested') add('revision',item.id,'Revision requested',detail,item.revisionRequest.requestedAt,route);
        else if (item?.score != null) add('grade',item.id,'Published grade and feedback',detail,item.gradedAt,'grades');
        else if (!item && Date.parse(work.due) - now <= 7*86400000) {
          const label = Date.parse(work.due) < now ? 'Overdue' : 'Due this week';
          add(label,work.id + '/' + student,label,detail,work.due,route);
        }
      }
    }
  }
  return items.sort((a,b) => (Date.parse(b.stamp)||0)-(Date.parse(a.stamp)||0));
}

export function readKeys(userId) {
  try { return new Set(JSON.parse(localStorage.getItem('casa-notices/' + userId) || '[]')); }
  catch { return new Set(); }
}
