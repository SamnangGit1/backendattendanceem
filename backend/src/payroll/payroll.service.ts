import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, PayrollStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

const num = (v: Prisma.Decimal | number | null | undefined) => Number(v ?? 0);
const round2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;
const dateKey = (date: Date) => date.toISOString().slice(0, 10);
@Injectable()
export class PayrollService {
 constructor(private prisma: PrismaService) {}
 list() { return this.prisma.payroll.findMany({ where: { deletedAt: null }, include: { details: { include: { employee: { select: { uuid: true, employeeCode: true, firstName: true, lastName: true } } } }, approvedBy: { select: { username: true } } }, orderBy: [{ year: 'desc' }, { month: 'desc' }] }); }
 async get(uuid: string) {
  const row = await this.prisma.payroll.findFirst({
   where: { uuid, deletedAt: null },
   include: { details: { include: { employee: { select: { uuid: true, employeeCode: true, firstName: true, lastName: true, department: { select: { name: true } } } } } } },
  });
  if (!row) throw new NotFoundException('Payroll not found');
  return row;
 }
 async generate(month: number, year: number, actorId: number) {
  if (await this.prisma.payroll.findUnique({ where: { month_year: { month, year } } })) throw new BadRequestException('A payroll already exists for this month');
  const periodStart = new Date(Date.UTC(year, month - 1, 1)); const periodEnd = new Date(Date.UTC(year, month, 0));
  const payroll = await this.prisma.$transaction(async tx => {
   const run = await tx.payroll.create({ data: { month, year, generatedById: actorId, createdById: actorId, status: 'DRAFT' } });
   const employees = await tx.employee.findMany({
    where: { status: 'ACTIVE', deletedAt: null, hireDate: { lte: periodEnd }, OR: [{ terminationDate: null }, { terminationDate: { gte: periodStart } }] },
    include: { workSchedule: true, salaries: { where: { effectiveFrom: { lte: periodEnd }, OR: [{ effectiveTo: null }, { effectiveTo: { gte: periodStart } }] }, orderBy: { effectiveFrom: 'desc' }, take: 1 } },
   });
   const holidays = await tx.holiday.findMany({ where: { OR: [{ date: { gte: periodStart, lte: periodEnd } }, { isRecurring: true }] } });
   const holidayKeys = new Set(holidays.filter(h => !h.isRecurring).map(h => dateKey(h.date)));
   const recurringHolidayKeys = new Set(holidays.filter(h => h.isRecurring).map(h => dateKey(h.date).slice(5)));
   const attendanceByEmployee = new Map<number, any[]>();
   const leaves = await tx.leaveRequest.findMany({ where: { status: 'APPROVED', startDate: { lte: periodEnd }, endDate: { gte: periodStart } }, include: { leaveType: true } });
   const overtime = await tx.overtime.findMany({ where: { status: 'APPROVED', payrollId: null, date: { gte: periodStart, lte: periodEnd } } });
   const bonuses = await tx.bonus.findMany({ where: { month, year, payrollId: null, deletedAt: null } });
   const deductions = await tx.deduction.findMany({ where: { month, year, payrollId: null, deletedAt: null } });
   const allowances = await tx.allowance.findMany({ where: { deletedAt: null, effectiveFrom: { lte: periodEnd }, OR: [{ effectiveTo: null }, { effectiveTo: { gte: periodStart } }] } });
   const detailData: Prisma.PayrollDetailCreateManyInput[] = [];
   let totalGross = 0; let totalDeductions = 0; let totalNet = 0;
   for (const employee of employees) {
    const salary = employee.salaries[0]; if (!salary) continue;
    const attendance = await tx.attendance.findMany({ where: { employeeId: employee.id, date: { gte: periodStart, lte: periodEnd } } });
    attendanceByEmployee.set(employee.id, attendance);
    const presentDays = attendance.filter(a => [a.morningIn, a.afternoonIn, a.morningOut, a.afternoonOut].some(Boolean)).length;
    const employeeLeaves = leaves.filter(l => l.employeeId === employee.id);
    let paidLeaveDays = 0; let leaveDays = 0;
    for (const leave of employeeLeaves) {
      const from = new Date(Math.max(leave.startDate.getTime(), periodStart.getTime())); const to = new Date(Math.min(leave.endDate.getTime(), periodEnd.getTime()));
      const days = Math.floor((to.getTime() - from.getTime()) / 86400000) + 1; leaveDays += days; if (leave.leaveType.isPaid) paidLeaveDays += days;
    }
    const workDays = Array.isArray(employee.workSchedule.workingDays) ? employee.workSchedule.workingDays as number[] : [];
    let expectedDays = 0;
    for (let day = new Date(periodStart); day <= periodEnd; day.setUTCDate(day.getUTCDate() + 1)) {
      const weekday = day.getUTCDay() || 7; const key = dateKey(day); if (workDays.includes(weekday) && !holidayKeys.has(key) && !recurringHolidayKeys.has(key.slice(5)) && day >= employee.hireDate && (!employee.terminationDate || day <= employee.terminationDate)) expectedDays++;
    }
    const absentDays = Math.max(0, expectedDays - presentDays - paidLeaveDays);
    const lateMinutes = attendance.reduce((sum, a) => sum + a.lateMinutes, 0); const earlyLeaveMinutes = attendance.reduce((sum, a) => sum + a.earlyLeaveMinutes, 0);
    const empOt = overtime.filter(o => o.employeeId === employee.id); const approvedOvertimeHours = empOt.reduce((s,o) => s + o.minutes / 60, 0);
    const overtimePay = empOt.reduce((s,o) => s + salary.hourlyRate.toNumber() * o.minutes / 60 * o.multiplier.toNumber(), 0);
    const empBonuses = bonuses.filter(x => x.employeeId === employee.id); const totalBonus = empBonuses.reduce((s,x) => s + x.amount.toNumber(), 0);
    const totalAllowance = allowances.filter(x => x.employeeId === employee.id && (x.isRecurring || (x.effectiveFrom >= periodStart && x.effectiveFrom <= periodEnd))).reduce((s,x) => s + x.amount.toNumber(), 0);
    const empDeductions = deductions.filter(x => x.employeeId === employee.id); const otherDeduction = empDeductions.reduce((s,x) => s + x.amount.toNumber(), 0);
    const lateDeduction = salary.lateMode === 'PER_MINUTE' ? lateMinutes * num(salary.lateValue) : salary.lateMode === 'PER_HOUR' ? lateMinutes / 60 * num(salary.lateValue) : lateMinutes > 0 ? num(salary.lateValue) : 0;
    const earlyDeduction = salary.earlyLeaveMode === 'PER_MINUTE' ? earlyLeaveMinutes * num(salary.earlyLeaveValue) : salary.earlyLeaveMode === 'PER_HOUR' ? earlyLeaveMinutes / 60 * num(salary.earlyLeaveValue) : earlyLeaveMinutes > 0 ? num(salary.earlyLeaveValue) : 0;
    const absenceRate = num(salary.absenceValue) > 0 ? num(salary.absenceValue) : num(salary.dailyRate);
    const absenceDeduction = salary.absenceMode === 'PER_DAY' ? absentDays * absenceRate : absentDays > 0 ? num(salary.absenceValue) : 0;
    const net = round2(num(salary.basicSalary) + totalAllowance + totalBonus + overtimePay - absenceDeduction - lateDeduction - earlyDeduction - otherDeduction);
    totalGross += num(salary.basicSalary) + totalAllowance + totalBonus + overtimePay; totalDeductions += absenceDeduction + lateDeduction + earlyDeduction + otherDeduction; totalNet += net;
    detailData.push({ payrollId: run.id, employeeId: employee.id, basicSalary: salary.basicSalary, dailyRate: salary.dailyRate, hourlyRate: salary.hourlyRate, presentDays, absentDays, leaveDays, lateMinutes, earlyLeaveMinutes, approvedOvertimeHours, overtimePay: round2(overtimePay), totalBonus, totalAllowance, absenceDeduction: round2(absenceDeduction), lateDeduction: round2(lateDeduction), earlyLeaveDeduction: round2(earlyDeduction), otherDeduction: round2(otherDeduction), netSalary: net, policySnapshot: { lateMode: salary.lateMode, lateValue: num(salary.lateValue), earlyLeaveMode: salary.earlyLeaveMode, earlyLeaveValue: num(salary.earlyLeaveValue), absenceMode: salary.absenceMode, absenceValue: num(salary.absenceValue), overtimeRate: 'approved overtime multiplier' }, createdById: actorId });
   }
   if (detailData.length) await tx.payrollDetail.createMany({ data: detailData });
   await tx.payroll.update({ where: { id: run.id }, data: { totalGross: round2(totalGross), totalDeductions: round2(totalDeductions), totalNet: round2(totalNet), status: 'CALCULATED' } });
   await tx.overtime.updateMany({ where: { id: { in: overtime.map(o => o.id) } }, data: { payrollId: run.id } });
   await tx.bonus.updateMany({ where: { id: { in: bonuses.map(x => x.id) } }, data: { payrollId: run.id } });
   await tx.deduction.updateMany({ where: { id: { in: deductions.map(x => x.id) } }, data: { payrollId: run.id } });
   await tx.auditLog.create({ data: { actorUserId: actorId, action: 'GENERATE', entityType: 'Payroll', entityId: run.id, newValues: { month, year, employees: detailData.length, totalNet: round2(totalNet) } } });
   return run;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  return this.get(payroll.uuid);
 }
 async approve(uuid: string, actorId: number) {
  const row = await this.prisma.payroll.findUnique({ where: { uuid } }); if (!row) throw new NotFoundException('Payroll not found');
  if (row.status !== 'CALCULATED') throw new BadRequestException('Only calculated payroll can be approved');
  const updated = await this.prisma.payroll.update({ where: { id: row.id }, data: { status: 'APPROVED', approvedById: actorId, approvedAt: new Date(), updatedById: actorId } });
  await this.prisma.auditLog.create({ data: { actorUserId: actorId, action: 'APPROVE', entityType: 'Payroll', entityId: row.id, oldValues: { status: row.status }, newValues: { status: updated.status } } }); return updated;
 }
 async markPaid(uuid: string, actorId: number) {
  const row = await this.prisma.payroll.findUnique({ where: { uuid } }); if (!row) throw new NotFoundException('Payroll not found');
  if (row.status !== 'APPROVED') throw new BadRequestException('Only approved payroll can be marked paid');
  return this.prisma.payroll.update({ where: { id: row.id }, data: { status: 'PAID', updatedById: actorId } });
 }
}
