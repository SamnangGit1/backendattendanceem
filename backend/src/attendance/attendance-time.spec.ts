import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isWithinSessionWindow, lateMinutesForSession, sessionMinuteAt } from './attendance-time';

const time = (value: string) => new Date(`1970-01-01T${value}:00Z`);
const overnightSession = {
  startTime: time('23:00'),
  endTime: time('05:00'),
  checkInOpensAt: time('01:00'),
  checkInClosesAt: time('05:00'),
  checkOutClosesAt: time('23:59'),
};

test('overnight shift respects the configured check-in opening', () => {
  assert.equal(isWithinSessionWindow(overnightSession, 23 * 60 + 11, 0, false), false);
  assert.equal(isWithinSessionWindow(overnightSession, 60, 1, false), true);
  assert.equal(isWithinSessionWindow(overnightSession, 5 * 60 + 1, 1, false), false);
});

test('overnight shift accepts early check-out after midnight until the next-day cutoff', () => {
  assert.equal(isWithinSessionWindow(overnightSession, 5 * 60 + 15, 1, true), true);
  assert.equal(isWithinSessionWindow(overnightSession, 0, 1, true), true);
  assert.equal(isWithinSessionWindow(overnightSession, 0, 2, true), false);
});

test('same-day session windows retain their existing behavior', () => {
  const daySession = {
    startTime: time('08:00'),
    endTime: time('11:00'),
    checkInOpensAt: time('07:00'),
    checkInClosesAt: time('11:00'),
    checkOutClosesAt: time('12:59'),
  };

  assert.equal(isWithinSessionWindow(daySession, 7 * 60, 0, false), true);
  assert.equal(isWithinSessionWindow(daySession, 11 * 60 + 1, 0, false), false);
  assert.equal(isWithinSessionWindow(daySession, 11 * 60 + 1, 0, true), true);
  assert.equal(isWithinSessionWindow(daySession, 12 * 60 + 59, 0, true), true);
});

test('08:00 shift treats a 07:59 check-in as on time and marks 08:01 late', () => {
  const morningSession = {
    startTime: time('08:00'),
    endTime: time('11:00'),
    checkInOpensAt: time('07:00'),
    checkInClosesAt: time('11:00'),
    checkOutClosesAt: time('12:59'),
  };
  const anchorDate = new Date('2025-01-06T00:00:00Z');

  assert.equal(isWithinSessionWindow(morningSession, 7 * 60 + 59, 0, false), true);
  assert.equal(lateMinutesForSession(morningSession, new Date('2025-01-06T00:59:00Z'), anchorDate, 'Asia/Phnom_Penh', 0), 0);
  assert.equal(lateMinutesForSession(morningSession, new Date('2025-01-06T01:00:00Z'), anchorDate, 'Asia/Phnom_Penh', 0), 0);
  assert.equal(lateMinutesForSession(morningSession, new Date('2025-01-06T01:01:00Z'), anchorDate, 'Asia/Phnom_Penh', 0), 1);
});

test('a check-in before the scheduled start is not counted as late', () => {
  const afternoonSession = {
    startTime: time('13:00'),
    endTime: time('17:00'),
    checkInOpensAt: time('12:00'),
    checkInClosesAt: time('17:00'),
    checkOutClosesAt: time('23:59'),
  };
  const anchorDate = new Date('2025-01-06T00:00:00Z');
  const earlyCheckIn = new Date('2025-01-06T05:26:00Z');
  const lateCheckIn = new Date('2025-01-06T07:26:00Z');

  assert.equal(isWithinSessionWindow(afternoonSession, 12 * 60 + 26, 0, false), true);
  assert.equal(isWithinSessionWindow(afternoonSession, 12 * 60 + 37, 0, true), true);
  assert.equal(lateMinutesForSession(afternoonSession, earlyCheckIn, anchorDate, 'Asia/Phnom_Penh', 0), 0);
  assert.equal(lateMinutesForSession(afternoonSession, lateCheckIn, anchorDate, 'Asia/Phnom_Penh', 0), 86);
});

test('a continuous shift can use its one session for check-in and end-of-day check-out', () => {
  const continuousSession = {
    startTime: time('08:00'),
    endTime: time('17:00'),
    checkInOpensAt: time('07:00'),
    checkInClosesAt: time('12:00'),
    checkOutClosesAt: time('18:59'),
  };

  assert.equal(isWithinSessionWindow(continuousSession, 8 * 60, 0, false), true);
  assert.equal(isWithinSessionWindow(continuousSession, 17 * 60, 0, true), true);
  assert.equal(isWithinSessionWindow(continuousSession, 17 * 60 + 1, 0, true), true);
  assert.equal(isWithinSessionWindow(continuousSession, 18 * 60 + 59, 0, true), true);
  assert.equal(isWithinSessionWindow(continuousSession, 19 * 60, 0, true), false);
});

test('session minutes keep after-midnight scans on the previous shift date', () => {
  const anchorDate = new Date('2025-01-06T12:00:00Z');
  const scannedAt = new Date('2025-01-06T18:00:00Z');

  assert.equal(sessionMinuteAt(scannedAt, anchorDate, 'Asia/Phnom_Penh'), 1500);
});

test('session minutes use the date-only anchor across time zones west of UTC', () => {
  const anchorDate = new Date('2025-01-06T00:00:00Z');
  const scannedAt = new Date('2025-01-07T08:00:00Z');

  assert.equal(sessionMinuteAt(scannedAt, anchorDate, 'America/Los_Angeles'), 1440);
});
