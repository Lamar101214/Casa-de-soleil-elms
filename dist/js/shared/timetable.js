export function timeRange(value) {
  const parts = String(value || '').trim().split(/\s*(?:[-–—]|to)\s*/i);
  if (parts.length !== 2) return null;
  const times = parts.map(part => {
    const match = /^(\d{1,2}):([0-5]\d)\s*(am|pm)?$/i.exec(part);
    if (!match) return null;
    let hour = Number(match[1]);
    if (match[3]) {
      if (hour < 1 || hour > 12) return null;
      hour = hour % 12 + (match[3].toLowerCase() === 'pm' ? 12 : 0);
    } else if (hour > 23) return null;
    return String(hour).padStart(2, '0') + ':' + match[2];
  });
  return times.every(Boolean) && times[0] < times[1] ? times : null;
}

export function formatScheduleTime(value) {
  const range = timeRange(value);
  if (range) return range.map(formatScheduleTime).join(' – ');
  const clock = /^(\d{1,2}):([0-5]\d)$/.exec(String(value || '').trim());
  if (!clock || Number(clock[1]) > 23) return value ?? '';
  const hour = Number(clock[1]);
  return (hour % 12 || 12) + ':' + clock[2] + (hour < 12 ? ' AM' : ' PM');
}

export function scheduleError(candidate, others) {
  const interval = timeRange(candidate.time);
  if (!interval) return 'Choose an end time later than the start time.';
  const roomKey = room => String(room || '').trim().toLowerCase();
  for (const row of others) {
    if (row.id === candidate.id || !row.days.some(day => candidate.days.includes(Number(day)))) continue;
    const resource = row.teacherId === candidate.teacherId ? 'teacher' :
      row.sectionId === candidate.sectionId ? 'section' :
      roomKey(row.room) === roomKey(candidate.room) ? 'room' : '';
    if (!resource) continue;
    const other = timeRange(row.time);
    if (!other) return 'Review the existing time for this ' + resource + ' before scheduling another class on the same day.';
    if (interval[0] < other[1] && other[0] < interval[1]) {
      return 'The ' + resource + ' already has a class at ' + formatScheduleTime(row.time) + ' on an overlapping teaching day.';
    }
  }
  return '';
}
