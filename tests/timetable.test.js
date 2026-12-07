import test from 'node:test';
import assert from 'node:assert/strict';
import { timeRange, scheduleError } from '../dist/js/shared/timetable.js';

const assignment = {id:'one', sectionId:'a', teacherId:'t1', room:'East', days:[1], time:'8:30 AM - 9:30 AM'};
const candidate = {id:'two', sectionId:'b', teacherId:'t2', room:'West', days:[1], time:'09:00–10:00'};

test('timetable interprets existing 12-hour labels and requires a valid same-day range', () => {
  assert.deepEqual(timeRange(assignment.time), ['08:30','09:30']);
  for (const label of ['09:30–09:30','10:00–09:30','24:00–25:00','see schedule']) assert.equal(timeRange(label),null);
});

test('overlapping teacher, room and section conflicts are scoped to teaching days', () => {
  for (const [field,value] of [['teacherId','t1'],['sectionId','a'],['room',' east ']]) {
    const shared = {...candidate, [field]:value};
    assert.ok(scheduleError(shared,[assignment]));
    assert.equal(scheduleError({...shared,days:[2]},[assignment]),'');
    assert.equal(scheduleError({...shared,time:'09:30–10:00'},[assignment]),'');
  }
  assert.equal(scheduleError(candidate,[assignment]),'');
  assert.equal(scheduleError(assignment,[assignment]),'');
});

test('schedule labels use the same clock for legacy and picker input', async () => {
  const { formatScheduleTime } = await import('../dist/js/shared/timetable.js');
  assert.equal(formatScheduleTime('9:00 am to 10:00 am'), '9:00 AM – 10:00 AM');
  assert.equal(formatScheduleTime('10:00–11:00'), '10:00 AM – 11:00 AM');
  assert.equal(formatScheduleTime('00:15-12:30'), '12:15 AM – 12:30 PM');
  assert.equal(formatScheduleTime('13:05'), '1:05 PM');
  assert.equal(formatScheduleTime('Not scheduled'), 'Not scheduled');
});
