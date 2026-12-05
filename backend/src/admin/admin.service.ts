import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { randomBytes } from 'crypto';
import * as bcrypt from 'bcryptjs';
import { UpsertAttendanceDayOverrideDto } from './admin.dto';
import { PrismaService } from '../prisma/prisma.service';
@Injectable()
export class AdminService {
 constructor(private prisma: PrismaService) {}
 async settings() { return this.prisma.companySetting.findMany({ orderBy: [{ category: 'asc' }, { key: 'asc' }] }); }
 async saveSetting(key: string, body: any, actorId: number) { return this.prisma.companySetting.upsert({ where: { key }, create: { key, value: body.value, category: body.category ?? 'company', description: body.description, createdById: actorId }, update: { value: body.value, category: body.category ?? 'company', description: body.description, updatedById: actorId } }); }
 departments() { return this.prisma.department.findMany({ where: { deletedAt: null }, include: { positions: true, _count: { select: { employees: true } } }, orderBy: { name: 'asc' } }); }
 async createDepartment(body: any, actorId: number) { return this.prisma.department.create({ data: { name: body.name, code: body.code, description: body.description, createdById: actorId } }); }
 async createPosition(body: any, actorId: number) { return this.prisma.position.create({ data: { title: body.title, departmentId: Number(body.departmentId), description: body.description, createdById: actorId } }); }
 schedules() { return this.prisma.workSchedule.findMany({ where: { deletedAt: null }, include: { sessions: true }, orderBy: { name: 'asc' } }); }
 async createSchedule(body: any, actorId: number) {
  if (typeof body.name !== 'string' || !body.name.trim()) throw new BadRequestException('Schedule name is required');
  if (!Array.isArray(body.workingDays) || !body.workingDays.length || body.workingDays.some((day: any) => !Number.isInteger(day) || day < 1 || day > 7) || new Set(body.workingDays).size !== body.workingDays.length) throw new BadRequestException('Choose valid working days (1 = Monday, 7 = Sunday)');
  if (!Array.isArray(body.sessions) || body.sessions.length < 1 || body.sessions.length > 2) throw new BadRequestException('Provide one or two work sessions');
  const types = new Set<string>();
  const toTime = (value: any, field: string) => {
   if (typeof value !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) throw new BadRequestException(`${field} must be a valid 24-hour time (HH:mm)`);
   return new Date(`1970-01-01T${value}:00Z`);
  };
  const defaultCheckOutCutoff = (endTime: string) => {
   const [hours, minutes] = endTime.split(':').map(Number);
   const cutoffMinutes = hours * 60 + minutes + 119;
   if (cutoffMinutes >= 1440) return '23:59';
   return `${String(Math.floor(cutoffMinutes / 60)).padStart(2, '0')}:${String(cutoffMinutes % 60).padStart(2, '0')}`;
  };
  const sessions = body.sessions.map((session: any) => {
   if (!session || !['MORNING', 'AFTERNOON'].includes(session.sessionType) || types.has(session.sessionType)) throw new BadRequestException('Use one MORNING and/or one AFTERNOON session');
   types.add(session.sessionType);
   const endTime = toTime(session.endTime, 'endTime');
   return {
    sessionType: session.sessionType,
    startTime: toTime(session.startTime, 'startTime'),
    endTime,
    checkInOpensAt: toTime(session.checkInOpensAt ?? session.startTime, 'checkInOpensAt'),
    checkInClosesAt: toTime(session.checkInClosesAt ?? session.endTime, 'checkInClosesAt'),
    checkOutClosesAt: toTime(session.checkOutClosesAt ?? defaultCheckOutCutoff(session.endTime), 'checkOutClosesAt'),
    createdById: actorId,
   };
  });
  return this.prisma.workSchedule.create({ data: { name: body.name.trim(), workingDays: body.workingDays, graceMinutes: body.graceMinutes ?? 0, duplicateScanSeconds: body.duplicateScanSeconds ?? 60, maxScansPerDay: body.maxScansPerDay ?? 4, isDefault: !!body.isDefault, createdById: actorId, sessions: { create: sessions } }, include: { sessions: true } });
 }
 async updateSchedule(id: number, body: any, actorId: number) {
  if (!Number.isInteger(id) || id < 1) throw new BadRequestException('Invalid schedule id');
  if (!Array.isArray(body.workingDays) || body.workingDays.some((d: any) => !Number.isInteger(d) || d < 1 || d > 7) || new Set(body.workingDays).size !== body.workingDays.length) throw new BadRequestException('Choose valid working days (1 = Monday, 7 = Sunday)');
  if (!Array.isArray(body.sessions) || body.sessions.length < 1 || body.sessions.length > 2) throw new BadRequestException('Provide one or two work sessions');
  const types = new Set<string>();
  const toTime = (value: any, field: string) => { if (typeof value !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) throw new BadRequestException(`${field} must be a valid 24-hour time (HH:mm)`); return new Date(`1970-01-01T${value}:00Z`); };
  const sessions = body.sessions.map((s: any) => {
   if (!['MORNING', 'AFTERNOON'].includes(s.sessionType) || types.has(s.sessionType)) throw new BadRequestException('Use one MORNING and/or one AFTERNOON session');
   types.add(s.sessionType);
   return { sessionType: s.sessionType, startTime: toTime(s.startTime, 'startTime'), endTime: toTime(s.endTime, 'endTime'), checkInOpensAt: toTime(s.checkInOpensAt, 'checkInOpensAt'), checkInClosesAt: toTime(s.checkInClosesAt, 'checkInClosesAt'), checkOutClosesAt: toTime(s.checkOutClosesAt, 'checkOutClosesAt'), createdById: actorId };
  });
  return this.prisma.$transaction(async tx => {
   const existing = await tx.workSchedule.findFirst({ where: { id, deletedAt: null } });
   if (!existing) throw new NotFoundException('Work schedule not found');
   return tx.workSchedule.update({ where: { id }, data: { name: body.name ?? existing.name, workingDays: body.workingDays, graceMinutes: body.graceMinutes ?? existing.graceMinutes, duplicateScanSeconds: body.duplicateScanSeconds ?? existing.duplicateScanSeconds, maxScansPerDay: body.maxScansPerDay ?? existing.maxScansPerDay, updatedById: actorId, sessions: { deleteMany: {}, create: sessions } }, include: { sessions: true } });
  });
 }
 async holidays() { return this.prisma.holiday.findMany({ orderBy: { date: 'asc' } }); }
 async createHoliday(body: any, actorId: number) { return this.prisma.holiday.create({ data: { name: body.name, date: new Date(body.date), isRecurring: !!body.isRecurring, createdById: actorId } }); }
 async setAttendanceDayOverride(date: string, dto: UpsertAttendanceDayOverrideDto, actorId: number) {
  const dateValue = this.parseAttendanceDate(date);
  return this.prisma.$transaction(async tx => {
   const previous = await tx.attendanceDayOverride.findUnique({ where: { date: dateValue } });
   const override = await tx.attendanceDayOverride.upsert({
    where: { date: dateValue },
    create: { date: dateValue, type: dto.type, note: dto.note?.trim() || null, createdById: actorId },
    update: { type: dto.type, note: dto.note?.trim() || null, updatedById: actorId },
   });
   await tx.auditLog.create({ data: {
    actorUserId: actorId,
    action: previous ? 'UPDATE' : 'CREATE',
    entityType: 'AttendanceDayOverride',
    entityId: override.id,
    oldValues: previous ? { date, type: previous.type, note: previous.note } : undefined,
    newValues: { date, type: override.type, note: override.note },
   } });
   return override;
  });
 }
 async removeAttendanceDayOverride(date: string, actorId: number) {
  const dateValue = this.parseAttendanceDate(date);
  return this.prisma.$transaction(async tx => {
   const existing = await tx.attendanceDayOverride.findUnique({ where: { date: dateValue } });
   if (!existing) throw new NotFoundException('Attendance day override not found');
   await tx.attendanceDayOverride.delete({ where: { id: existing.id } });
   await tx.auditLog.create({ data: { actorUserId: actorId, action: 'DELETE', entityType: 'AttendanceDayOverride', entityId: existing.id, oldValues: { date, type: existing.type, note: existing.note } } });
   return { date, removed: true };
  });
 }
 private parseAttendanceDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new BadRequestException('Date must be YYYY-MM-DD');
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw new BadRequestException('Date must be a valid calendar date');
  return date;
 }
 leaveTypes() { return this.prisma.leaveType.findMany({ where: { deletedAt: null } }); }
 createLeaveType(body: any, actorId: number) { return this.prisma.leaveType.create({ data: { name: body.name, code: body.code, daysPerYear: body.daysPerYear, isPaid: body.isPaid ?? true, requiresDocument: !!body.requiresDocument, createdById: actorId } }); }
 async registerScanner(body: any, actorId: number) {
  const secret = randomBytes(32).toString('base64url'); const apiKeyHash = await bcrypt.hash(secret, 12);
  const scanner = await this.prisma.scannerDevice.create({ data: { deviceCode: body.deviceCode, name: body.name, vendor: body.vendor, model: body.model, serialNumber: body.serialNumber, location: body.location, apiKeyHash, createdById: actorId }, select: { uuid: true, deviceCode: true, name: true, vendor: true, model: true, serialNumber: true, location: true, status: true, createdAt: true } });
  return { scanner, apiKey: secret, note: 'Save this key now. It is only returned once.' };
 }
 async enrollFingerprint(body: any, actorId: number) {
  if (!Number.isInteger(body.fingerIndex) || body.fingerIndex < 0 || body.fingerIndex > 9) throw new BadRequestException('fingerIndex must be from 0 to 9');
  const employee = await this.prisma.employee.findFirst({ where: { id: body.employeeId, deletedAt: null } }); if (!employee) throw new NotFoundException('Employee not found');
  const device = await this.prisma.scannerDevice.findFirst({ where: { deviceCode: body.scannerDeviceCode, status: 'ACTIVE' } }); if (!device) throw new NotFoundException('Active scanner not found');
  if (!body.vendorRef && !body.templateHash) throw new BadRequestException('A vendor template reference and hash are required');
  const credential = await this.prisma.fingerprintCredential.create({ data: { employeeId: employee.id, fingerIndex: body.fingerIndex, vendorRef: body.vendorRef, templateHash: body.templateHash, qualityScore: body.qualityScore, enrolledDeviceId: device.id, enrolledById: actorId, createdById: actorId } });
  await this.prisma.auditLog.create({ data: { actorUserId: actorId, action: 'ENROLL', entityType: 'FingerprintCredential', entityId: credential.id, newValues: { employeeId: employee.id, fingerIndex: body.fingerIndex, scannerDeviceCode: device.deviceCode } } });
  return credential;
 }
 async salaryHistory(employeeUuid: string) { const e = await this.prisma.employee.findFirst({ where: { uuid: employeeUuid } }); if (!e) throw new NotFoundException('Employee not found'); return this.prisma.salary.findMany({ where: { employeeId: e.id }, orderBy: { effectiveFrom: 'desc' } }); }
 async setSalary(employeeUuid: string, dto: any, actorId: number) {
  const e = await this.prisma.employee.findFirst({ where: { uuid: employeeUuid, deletedAt: null } }); if (!e) throw new NotFoundException('Employee not found');
  const days = dto.workingDaysPerMonth ?? 26; const hours = dto.workingHoursPerDay ?? 8; if (days < 1 || hours <= 0) throw new BadRequestException('Working days and hours must be positive');
  return this.prisma.$transaction(async tx => {
   await tx.salary.updateMany({ where: { employeeId: e.id, isCurrent: true }, data: { isCurrent: false, effectiveTo: new Date(new Date(dto.effectiveFrom).getTime() - 86400000), updatedById: actorId } });
   const dailyRate = dto.basicSalary / days;
   const row = await tx.salary.create({ data: { employeeId: e.id, basicSalary: dto.basicSalary, workingDaysPerMonth: days, workingHoursPerDay: hours, dailyRate, hourlyRate: dailyRate / hours, lateMode: dto.lateMode ?? 'PER_MINUTE', lateValue: dto.lateValue ?? 0, earlyLeaveMode: dto.earlyLeaveMode ?? 'PER_MINUTE', earlyLeaveValue: dto.earlyLeaveValue ?? 0, absenceMode: dto.absenceMode ?? 'PER_DAY', absenceValue: dto.absenceValue ?? dailyRate, defaultOvertimeMultiplier: dto.defaultOvertimeMultiplier ?? 1.5, effectiveFrom: new Date(dto.effectiveFrom), createdById: actorId } });
   await tx.auditLog.create({ data: { actorUserId: actorId, action: 'SET_SALARY', entityType: 'Salary', entityId: row.id, newValues: { employeeUuid, basicSalary: dto.basicSalary, effectiveFrom: dto.effectiveFrom } } }); return row;
  });
 }
 async addBonus(employeeUuid: string, body: any, actorId: number) { const e = await this.prisma.employee.findFirst({ where: { uuid: employeeUuid } }); if (!e) throw new NotFoundException('Employee not found'); const now = new Date(); return this.prisma.bonus.create({ data: { employeeId: e.id, amount: body.amount, reason: body.reason, month: body.month ?? now.getMonth() + 1, year: body.year ?? now.getFullYear(), createdById: actorId } }); }
 async addAllowance(employeeUuid: string, body: any, actorId: number) { const e = await this.prisma.employee.findFirst({ where: { uuid: employeeUuid } }); if (!e) throw new NotFoundException('Employee not found'); return this.prisma.allowance.create({ data: { employeeId: e.id, name: body.name ?? body.reason, amount: body.amount, isRecurring: body.recurring ?? true, effectiveFrom: new Date(body.effectiveFrom ?? new Date()), createdById: actorId } }); }
 async addDeduction(employeeUuid: string, body: any, actorId: number) { const e = await this.prisma.employee.findFirst({ where: { uuid: employeeUuid } }); if (!e) throw new NotFoundException('Employee not found'); const now = new Date(); return this.prisma.deduction.create({ data: { employeeId: e.id, name: body.name ?? 'Other deduction', reason: body.reason, amount: body.amount, month: body.month ?? now.getMonth() + 1, year: body.year ?? now.getFullYear(), createdById: actorId } }); }
 async myPayslips(employeeId?: number) { if (!employeeId) throw new NotFoundException('No employee profile is linked to this account'); return this.prisma.payrollDetail.findMany({ where: { employeeId, payroll: { status: { in: ['APPROVED','PAID'] } } }, include: { payroll: { select: { uuid: true, month: true, year: true, status: true } } }, orderBy: [{ payroll: { year: 'desc' } }, { payroll: { month: 'desc' } }] }); }
 async mySalary(employeeId?: number) { if (!employeeId) throw new NotFoundException('No employee profile is linked to this account'); return this.prisma.salary.findFirst({ where: { employeeId, isCurrent: true }, select: { basicSalary: true, workingDaysPerMonth: true, workingHoursPerDay: true, effectiveFrom: true, effectiveTo: true } }); }
}

