type SessionTimes = {
  startTime: Date;
  endTime: Date;
  checkInOpensAt: Date;
  checkInClosesAt: Date;
  checkOutClosesAt: Date;
};

const minutesOf = (value: Date) => value.getUTCHours() * 60 + value.getUTCMinutes();

export function isWithinSessionWindow(
  session: SessionTimes,
  timeOfDay: number,
  dayOffset: number,
  hasCheckedIn: boolean,
): boolean {
  const start = minutesOf(session.startTime);
  const end = minutesOf(session.endTime);
  const overnight = end < start;
  const time = timeOfDay + dayOffset * 1440;
  const alignedEnd = overnight ? end + 1440 : end;

  const checkInOpensAt = minutesOf(session.checkInOpensAt);
  const checkInClosesAt = minutesOf(session.checkInClosesAt);
  const checkOutClosesAt = minutesOf(session.checkOutClosesAt);
  const alignedCheckInOpensAt = overnight && checkInOpensAt < start ? checkInOpensAt + 1440 : checkInOpensAt;
  const alignedCheckInClosesAt = overnight && checkInClosesAt < start ? checkInClosesAt + 1440 : checkInClosesAt;
  const alignedCheckOutClosesAt = overnight && checkOutClosesAt < alignedEnd ? checkOutClosesAt + 1440 : checkOutClosesAt;
  const earliestCheckIn = Math.min(alignedCheckInOpensAt, start - 30);
  const opensAt = hasCheckedIn ? Number.NEGATIVE_INFINITY : earliestCheckIn;
  const closesAt = hasCheckedIn ? alignedCheckOutClosesAt : alignedCheckInClosesAt;

  return time >= opensAt && time <= closesAt;
}

export function sessionMinuteAt(date: Date, anchorDate: Date, timeZone: string): number {
  const parts = (value: Date) => Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(value).map(part => [part.type, part.value]),
  ) as Record<string, string>;
  const current = parts(date);
  const currentDay = Date.UTC(Number(current.year), Number(current.month) - 1, Number(current.day));
  const anchorDay = Date.UTC(anchorDate.getUTCFullYear(), anchorDate.getUTCMonth(), anchorDate.getUTCDate());
  const dayOffset = Math.round((currentDay - anchorDay) / 86400000);
  return dayOffset * 1440 + Number(current.hour) * 60 + Number(current.minute);
}

export function lateMinutesForSession(
  session: Pick<SessionTimes, 'startTime'>,
  checkIn: Date,
  anchorDate: Date,
  timeZone: string,
  graceMinutes: number,
): number {
  const scheduledStart = minutesOf(session.startTime);
  return Math.max(0, sessionMinuteAt(checkIn, anchorDate, timeZone) - scheduledStart - graceMinutes);
}
