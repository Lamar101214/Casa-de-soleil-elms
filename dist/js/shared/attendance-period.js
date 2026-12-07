import { timeRange } from './timetable.js';

export function schoolClock(now = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone:'Asia/Manila', year:'numeric', month:'2-digit', day:'2-digit',
    hour:'2-digit', minute:'2-digit', hourCycle:'h23'
  }).formatToParts(now).map(p => [p.type,p.value]));
  const date = parts.year + '-' + parts.month + '-' + parts.day;
  return { date, time:parts.hour + ':' + parts.minute, day:new Date(date + 'T00:00:00Z').getUTCDay() };
}

export function periodOpen(slot, date, now = new Date()) {
  if (!slot) return false;
  const clock = schoolClock(now);
  const range = timeRange(slot.time);
  return Boolean(date === clock.date && slot.days.includes(clock.day) && range &&
    clock.time >= range[0] && clock.time < range[1]);
}

export function registerKey(assignmentId, teacherId, time) {
  return JSON.stringify([assignmentId, teacherId, timeRange(time)?.join('-') || time]);
}
