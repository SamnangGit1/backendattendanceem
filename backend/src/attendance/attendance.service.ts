import { BadRequestException, ForbiddenException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { EventResult, EventType, Prisma } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { ScanDto } from './dto/attendance.dto';
import { isWithinSessionWindow, lateMinutesForSession, sessionMinuteAt } from './attendance-time';
import { holidayForDate, isScheduledWorkday } from './attendance-calendar';

function localParts(date: Date) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: process.env.APP_TIMEZONE ?? 'Asia/Phnom_Penh', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(date);
  return Object.fromEntries(parts.map(p => [p.type, p.value])) as Record<string, string>;
}
const mins = (d: Date) => d.getUTCHours() * 60 + d.getUTCMinutes();
const dayStart = (d: Date) => { const p = localParts(d); return new Date(Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day))); };
const addCalendarDays = (d: Date, days: number) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + days));
const localDayStartInstant = (d: Date) => {
  const target = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  const offset = (instant: number) => {
    const x = localParts(new Date(instant));
    return Date.UTC(Number(x.year), Number(x.month) - 1, Number(x.day), Number(x.hour), Number(x.minute), Number(x.second)) - Math.floor(instant / 1000) * 1000;
  };
  let result = target - offset(d.getTime());
  result = target - offset(result);
  return new Date(result);
};
function ipv4Number(value: string): number | null {
  const parts = value.replace(/^::ffff:/i, '').split('.');
  if (parts.length !== 4 || parts.some((part) => !/^\d{1,3}$/.test(part) || Number(part) > 255)) return null;
  return parts.reduce((result, part) => ((result * 256) + Number(part)) >>> 0, 0);
}
function isCompanyNetwork(ip?: string): boolean {
  const ranges = (process.env.ALLOWED_ATTENDANCE_CIDRS ?? '').split(',').map((value) => value.trim()).filter(Boolean);
  if (!ranges.length || !ip) return false;
  const address = ipv4Number(ip);
  if (address === null) return false;
  return ranges.some((range) => {
    const [network, prefixText] = range.split('/');
    const base = ipv4Number(network);
    const prefix = prefixText === undefined ? 32 : Number(prefixText);
    if (base === null || !Number.isInteger(prefix) || prefix < 0 || prefix > 32) return false;
    const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
    return (address & mask) === (base & mask);
  });
}

@Injectable()
export class AttendanceService {
  constructor(private prisma: PrismaService) {}

  async scan(dto: ScanDto, apiKey: string, ip?: string) {
    if (!isCompanyNetwork(ip)) throw new ForbiddenException('Attendance scanning is available only on the company network');
    const device = await this.prisma.scannerDevice.findFirst({ where: { deviceCode: dto.deviceCode, status: 'ACTIVE', deletedAt: null } });
    if (!device || !apiKey || !(await bcrypt.compare(apiKey, device.apiKeyHash))) throw new UnauthorizedException('Scanner authentication failed');
    const credential = await this.prisma.fingerprintCredential.findFirst({ where: { vendorRef: dto.credentialRef, enrolledDeviceId: device.id, status: 'ACTIVE', employee: { status: 'ACTIVE', deletedAt: null } }, include: { employee: { include: { workSchedule: { include: { sessions: true } } } } } });
    if (!credential) throw new UnauthorizedException('Fingerprint match is not enrolled or active');
    return this.recordAttendance(credential.employee, device.id, credential.id, ip, dto);
  }
  async mobileCheckIn(userId: number, ip?: string) {
    if (!isCompanyNetwork(ip)) throw new ForbiddenException('Connect to the company Wi-Fi to record attendance');
    const employee = await this.prisma.employee.findFirst({
      where: { userId, status: 'ACTIVE', deletedAt: null },
      include: { workSchedule: { include: { sessions: true } } },
    });
    if (!employee) throw new ForbiddenException('No active employee profile is linked to this account');
    return this.recordAttendance(employee, null, null, ip);
  }
  async staffCheckIn(userId: number, ip?: string) {
    if (!isCompanyNetwork(ip)) throw new ForbiddenException('Connect to the company Wi-Fi to record attendance');
    const employee = await this.prisma.employee.findFirst({
      where: { userId, status: 'ACTIVE', deletedAt: null },
      include: { workSchedule: { include: { sessions: true } } },
    });
    if (!employee) throw new ForbiddenException('No active employee profile is linked to this account');
    return this.recordAttendance(employee, null, null, ip);
  }
  private async recordAttendance(
    employee: Prisma.EmployeeGetPayload<{ include: { workSchedule: { include: { sessions: true } } } }>,
    scannerDeviceId: number | null,
    fingerprintCredentialId: number | null,
    ip?: string,
    dto?: ScanDto,
  ) {
    const now = new Date(); // source of truth: API server clock
    const schedule = employee.workSchedule;
    if (!schedule || !Array.isArray(schedule.workingDays) || !schedule.sessions.length) throw new BadRequestException('Employee work schedule is incomplete');
    const today = dayStart(now);
    const yesterday = addCalendarDays(today, -1);
    const anchorDates = [yesterday, today];
    const [scheduledDays, holidayDates, dayOverrides] = await Promise.all([
      this.prisma.attendance.findMany({
        where: { employeeId: employee.id, date: { in: anchorDates } },
        select: { date: true, primaryStatus: true },
      }),
      this.prisma.holiday.findMany({ where: { OR: [{ date: { in: anchorDates } }, { isRecurring: true }] } }),
      this.prisma.attendanceDayOverride.findMany({ where: { date: { in: anchorDates } } }),
    ]);
    const holidays = new Set(scheduledDays.filter(row => row.primaryStatus === 'HOLIDAY').map(row => row.date.toISOString().slice(0, 10)));
    const overrides = new Map(dayOverrides.map(row => [row.date.toISOString().slice(0, 10), row.type]));
    const workingDays = schedule.workingDays as number[];
    const isScheduledDate = (date: Date) => {
      const key = date.toISOString().slice(0, 10);
      const isHoliday = holidays.has(key) || !!holidayForDate(key, holidayDates);
      return isScheduledWorkday(key, workingDays, isHoliday, overrides.get(key));
    };
    const hasScheduledAnchor = anchorDates.some(isScheduledDate);
    if (!hasScheduledAnchor) throw new BadRequestException('No attendance is scheduled for today');
    const timeZone = process.env.APP_TIMEZONE ?? 'Asia/Phnom_Penh';
    const currentParts = localParts(now);
    const timeOfDay = Number(currentParts.hour) * 60 + Number(currentParts.minute);
    const eventDayStart = localDayStartInstant(yesterday);
    const eventDayEnd = localDayStartInstant(addCalendarDays(today, 1));

    const outcome = await this.prisma.$transaction(async tx => {
      const existingEvents = await tx.attendanceEvent.findMany({ where: { employeeId: employee.id, scannedAt: { gte: eventDayStart, lt: eventDayEnd }, result: EventResult.ACCEPTED }, orderBy: { scannedAt: 'asc' } });
      const latest = existingEvents.at(-1);
      const duplicateSeconds = schedule.duplicateScanSeconds;
      let reason: string | undefined;
      if (latest && (now.getTime() - latest.scannedAt.getTime()) / 1000 < duplicateSeconds) reason = 'duplicate';

      const candidates = anchorDates.flatMap(anchorDate => {
        const anchorKey = anchorDate.toISOString().slice(0, 10);
        const dayOffset = (today.getTime() - anchorDate.getTime()) / 86400000;
        if (!isScheduledDate(anchorDate)) return [];

        return schedule.sessions.flatMap(session => {
          const overnight = mins(session.endTime) < mins(session.startTime);
          const eventRangeEnd = localDayStartInstant(addCalendarDays(anchorDate, overnight ? 2 : 1));
          const dayEvents = existingEvents.filter(event => event.scannedAt >= localDayStartInstant(anchorDate) && event.scannedAt < eventRangeEnd);
          const sessionEvents = dayEvents.filter(event => event.sessionType === session.sessionType);
          const hasIn = sessionEvents.some(event => event.eventType === 'CHECK_IN');
          const hasOut = sessionEvents.some(event => event.eventType === 'CHECK_OUT');
          if (hasOut || !isWithinSessionWindow(session, timeOfDay, dayOffset, hasIn)) return [];
          return [{ session, anchorDate, dayEvents, sessionEvents, hasIn, dayOffset }];
        });
      });
      candidates.sort((a, b) => Number(b.hasIn) - Number(a.hasIn) || a.dayOffset - b.dayOffset);
      const candidate = candidates[0];
      if (!reason && !candidate) reason = 'outside_attendance_window';
      if (!reason && candidate && candidate.dayEvents.length >= schedule.maxScansPerDay) reason = 'daily_scan_limit';
      let eventType: EventType = 'CHECK_IN';
      if (candidate?.hasIn) eventType = 'CHECK_OUT';
      if (!reason && eventType === 'CHECK_OUT') {
        const checkIn = candidate?.sessionEvents.find(e => e.eventType === 'CHECK_IN');
        if (!checkIn || now <= checkIn.scannedAt) reason = 'invalid_attendance_state';
      }
      if (!reason && candidate && eventType === 'CHECK_IN' && candidate.sessionEvents.length) reason = 'invalid_attendance_state';

      const event = await tx.attendanceEvent.create({ data: { employeeId: employee.id, scannerDeviceId, fingerprintCredentialId, sessionType: candidate?.session.sessionType, eventType, result: reason ? 'REJECTED' : 'ACCEPTED', rejectionReason: reason, scannedAt: now, deviceTimestamp: dto?.deviceTimestamp ? new Date(dto.deviceTimestamp) : null, matchScore: dto?.matchScore, ipAddress: ip, appVersion: dto?.appVersion, metadata: scannerDeviceId ? undefined : { source: 'MOBILE_APP' } } });
      if (scannerDeviceId) await tx.scannerDevice.update({ where: { id: scannerDeviceId }, data: { lastSeenAt: now } });
      if (reason || !candidate) return { accepted: false, reason, event };

      const fields: Record<string, Date> = {};
      const field = `${candidate.session.sessionType.toLowerCase()}${eventType === 'CHECK_IN' ? 'In' : 'Out'}`;
      fields[field] = now;
      const existingAttendance = await tx.attendance.findUnique({ where: { employeeId_date: { employeeId: employee.id, date: candidate.anchorDate } } })
        ?? await tx.attendance.create({ data: { employeeId: employee.id, date: candidate.anchorDate, flags: [], primaryStatus: 'INCOMPLETE' } });
      const updated = await tx.attendance.update({ where: { id: existingAttendance.id }, data: fields });
      const all = { ...updated, ...fields } as any;
      let workedMinutes = 0; let lateMinutes = 0; let earlyLeaveMinutes = 0;
      for (const session of schedule.sessions) {
        const name = session.sessionType.toLowerCase();
        const checkIn: Date | null = all[`${name}In`]; const checkOut: Date | null = all[`${name}Out`];
        if (checkIn) {
          lateMinutes += lateMinutesForSession(session, checkIn, candidate.anchorDate, timeZone, schedule.graceMinutes);
        }
        if (checkIn && checkOut) {
          workedMinutes += Math.max(0, Math.floor((checkOut.getTime() - checkIn.getTime()) / 60000));
          const start = mins(session.startTime); const endOfDay = mins(session.endTime);
          const end = endOfDay < start ? endOfDay + 1440 : endOfDay;
          const co = sessionMinuteAt(checkOut, candidate.anchorDate, timeZone);
          earlyLeaveMinutes += Math.max(0, end - co);
        }
      }
      const overtimeMinutes = 0;
      const flags = ['PRESENT']; if (lateMinutes) flags.push('LATE'); if (earlyLeaveMinutes) flags.push('EARLY_CHECKOUT'); if (!all.morningOut && all.morningIn || !all.afternoonOut && all.afternoonIn) flags.push('INCOMPLETE');
      const primaryStatus = lateMinutes ? 'LATE' : earlyLeaveMinutes ? 'EARLY_CHECKOUT' : flags.includes('INCOMPLETE') ? 'INCOMPLETE' : 'PRESENT';
      const summary = await tx.attendance.update({ where: { id: existingAttendance.id }, data: { workedMinutes, lateMinutes, earlyLeaveMinutes, overtimeMinutes, flags, primaryStatus } });
      await tx.attendanceEvent.update({ where: { id: event.id }, data: { attendanceId: summary.id } });
      return { accepted: true, event: { uuid: event.uuid, eventType, sessionType: candidate.session.sessionType, scannedAt: now }, attendance: summary };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    if (!outcome.accepted) throw new BadRequestException({ message: 'Attendance scan rejected', reason: outcome.reason, eventUuid: outcome.event.uuid });
    return outcome;
  }

  async list(userEmployeeId: number | undefined, from?: string, to?: string) {
    return this.prisma.attendance.findMany({ where: { ...(userEmployeeId ? { employeeId: userEmployeeId } : {}), ...(from || to ? { date: { ...(from ? { gte: new Date(from) } : {}), ...(to ? { lte: new Date(to) } : {}) } } : {}) }, include: { employee: { select: { uuid: true, employeeCode: true, firstName: true, lastName: true } }, events: true, overtimes: true }, orderBy: { date: 'desc' } });
  }
  async correct(uuid: string, body: any, actorId: number) {
    if (!body.reason?.trim()) throw new BadRequestException('A correction reason is required');
    const row = await this.prisma.attendance.findUnique({ where: { uuid }, include: { employee: { include: { workSchedule: { include: { sessions: true } } } } } }); if (!row) throw new NotFoundException('Attendance not found');
    const old = { morningIn: row.morningIn, morningOut: row.morningOut, afternoonIn: row.afternoonIn, afternoonOut: row.afternoonOut };
    const data: any = { isManuallyEdited: true, editReason: body.reason, updatedById: actorId };
    for (const key of Object.keys(old)) if (body[key] !== undefined) data[key] = body[key] ? new Date(body[key]) : null;
    const punches = { ...old, ...Object.fromEntries(Object.entries(data).filter(([key]) => key in old)) } as Record<keyof typeof old, Date | null>;
    let workedMinutes = 0; let lateMinutes = 0; let earlyLeaveMinutes = 0;
    const sessions = row.employee.workSchedule?.sessions ?? [];
    for (const session of sessions) {
      const name = session.sessionType.toLowerCase() as 'morning' | 'afternoon';
      const checkIn = punches[`${name}In`]; const checkOut = punches[`${name}Out`];
      if (checkIn) lateMinutes += lateMinutesForSession(session, checkIn, row.date, process.env.APP_TIMEZONE ?? 'Asia/Phnom_Penh', row.employee.workSchedule?.graceMinutes ?? 0);
      if (checkIn && checkOut) {
        workedMinutes += Math.max(0, Math.floor((checkOut.getTime() - checkIn.getTime()) / 60000));
        const start = mins(session.startTime); const endOfDay = mins(session.endTime);
        const end = endOfDay < start ? endOfDay + 1440 : endOfDay;
        earlyLeaveMinutes += Math.max(0, end - sessionMinuteAt(checkOut, row.date, process.env.APP_TIMEZONE ?? 'Asia/Phnom_Penh'));
      }
    }
    const incomplete = sessions.some(session => {
      const name = session.sessionType.toLowerCase();
      return !!punches[`${name}In` as keyof typeof punches] !== !!punches[`${name}Out` as keyof typeof punches];
    });
    const flags = ['PRESENT']; if (lateMinutes) flags.push('LATE'); if (earlyLeaveMinutes) flags.push('EARLY_CHECKOUT'); if (incomplete) flags.push('INCOMPLETE');
    const primaryStatus = lateMinutes ? 'LATE' : earlyLeaveMinutes ? 'EARLY_CHECKOUT' : incomplete ? 'INCOMPLETE' : 'PRESENT';
    const result = await this.prisma.$transaction(async tx => {
      const updated = await tx.attendance.update({ where: { id: row.id }, data });
      await tx.attendance.update({ where: { id: row.id }, data: { workedMinutes, lateMinutes, earlyLeaveMinutes, flags, primaryStatus } });
      await tx.auditLog.create({ data: { actorUserId: actorId, action: 'MANUAL_CORRECTION', entityType: 'Attendance', entityId: row.id, reason: body.reason, oldValues: old, newValues: data } }); return updated;
    }); return result;
  }
}

