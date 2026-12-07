import test from 'node:test';
import assert from 'node:assert/strict';
import {periodOpen, registerKey} from '../dist/js/shared/attendance-period.js';

test('Monday attendance switches teachers at 10:00 Philippine time', () => {
  const first = {days:[1], time:'9:00 AM - 10:00 AM'};
  const second = {days:[1], time:'10:00–11:00'};
  const date = '2026-12-07';
  const open = (slot,utc) => periodOpen(slot,date,new Date(date+'T'+utc+'Z'));
  assert.equal(open(first,'01:00:00'),true);
  assert.equal(open(first,'01:59:59'),true);
  assert.equal(open(first,'02:00:00'),false);
  assert.equal(open(second,'01:59:59'),false);
  assert.equal(open(second,'02:00:00'),true);
  assert.equal(open(second,'03:00:00'),false);
  assert.equal(open({...first,days:[2]},'01:10:00'),false);
  assert.equal(registerKey('a','t',first.time), registerKey('a','t','09:00–10:00'));
});
