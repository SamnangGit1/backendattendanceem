import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hasCompleteAttendance, holidayForDate, isScheduledWorkday } from './attendance-calendar';

const weekdays = [1, 2, 3, 4, 5];

test('date overrides allow or prevent attendance regardless of weekly schedule or holiday', () => {
  assert.equal(isScheduledWorkday('2025-01-12', weekdays, false), false);
  assert.equal(isScheduledWorkday('2025-01-12', weekdays, false, 'WORKING'), true);
  assert.equal(isScheduledWorkday('2025-01-06', weekdays, false, 'OFF'), false);
  assert.equal(isScheduledWorkday('2025-01-06', weekdays, true), false);
  assert.equal(isScheduledWorkday('2025-01-06', weekdays, true, 'WORKING'), true);
});

test('recurring holidays match the same month and day in later years', () => {
  const holidays = [{ date: new Date('2020-04-14T00:00:00.000Z'), isRecurring: true, name: 'Festival' }];

  assert.equal(holidayForDate('2025-04-14', holidays)?.name, 'Festival');
  assert.equal(holidayForDate('2025-04-15', holidays), undefined);
});

test('complete shifts require both punches for every scheduled session', () => {
  const morning = { morningIn: new Date(), morningOut: new Date() };
  const splitSessions = [{ sessionType: 'MORNING' }, { sessionType: 'AFTERNOON' }];

  assert.equal(hasCompleteAttendance([{ sessionType: 'MORNING' }], morning), true);
  assert.equal(hasCompleteAttendance(splitSessions, morning), false);
  assert.equal(hasCompleteAttendance(splitSessions, { ...morning, afternoonIn: new Date(), afternoonOut: new Date() }), true);
});
