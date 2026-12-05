export type AttendanceDayOverrideType = 'WORKING' | 'OFF';
export type HolidayDate = { date: Date; isRecurring: boolean; name?: string };
export type AttendancePunches = {
  morningIn?: Date | null;
  morningOut?: Date | null;
  afternoonIn?: Date | null;
  afternoonOut?: Date | null;
};

export function holidayForDate(date: string, holidays: HolidayDate[]): HolidayDate | undefined {
  const monthDay = date.slice(5);
  return holidays.find(holiday => {
    const holidayDate = holiday.date.toISOString().slice(0, 10);
    return holidayDate === date || (holiday.isRecurring && holidayDate.slice(5) === monthDay);
  });
}

export function isScheduledWorkday(
  date: string,
  workingDays: readonly number[],
  isHoliday: boolean,
  override?: AttendanceDayOverrideType,
): boolean {
  if (override === 'WORKING') return true;
  if (override === 'OFF' || isHoliday) return false;
  const weekday = new Date(`${date}T00:00:00.000Z`).getUTCDay() || 7;
  return workingDays.includes(weekday);
}

export function hasCompleteAttendance(
  sessions: readonly { sessionType: string }[],
  attendance?: AttendancePunches | null,
): boolean {
  return !!attendance && sessions.length > 0 && sessions.every(session => {
    if (session.sessionType === 'MORNING') return !!attendance.morningIn && !!attendance.morningOut;
    if (session.sessionType === 'AFTERNOON') return !!attendance.afternoonIn && !!attendance.afternoonOut;
    return false;
  });
}
