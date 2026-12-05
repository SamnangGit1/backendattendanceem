import { BadRequestException, Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { JwtAuthGuard } from '../common/auth/jwt-auth.guard';
import { RolesGuard } from '../common/auth/roles.guard';
import { Roles } from '../common/auth/auth-user';
import { hasCompleteAttendance, holidayForDate, isScheduledWorkday } from '../attendance/attendance-calendar';

const dateKey = (date: Date) => date.toISOString().slice(0, 10);
const businessToday = () => {
 const parts = new Intl.DateTimeFormat('en-CA', { timeZone: process.env.APP_TIMEZONE ?? 'Asia/Phnom_Penh', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
 const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
 return `${values.year}-${values.month}-${values.day}`;
};

@ApiTags('reports') @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard) @Roles(Role.SUPER_ADMIN, Role.HR_ADMIN) @Controller('reports')
export class ReportsController {
 constructor(private prisma: PrismaService) {}
 @Get('daily') async daily(@Query('date') date: string) {
  const day = new Date(date); if (!date || Number.isNaN(day.getTime())) return { error: 'Provide date as YYYY-MM-DD' };
  const from = new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate())); const to = new Date(from.getTime() + 86400000);
  const rows = await this.prisma.attendance.findMany({ where: { date: { gte: from, lt: to } }, include: { employee: { select: { employeeCode: true, firstName: true, lastName: true, department: { select: { name: true } } } } } });
  return { date: date.slice(0, 10), totalRecorded: rows.length, present: rows.filter(x => x.flags && (x.flags as string[]).includes('PRESENT')).length, late: rows.filter(x => x.lateMinutes > 0).length, incomplete: rows.filter(x => x.primaryStatus === 'INCOMPLETE').length, rows };
 }
 @Get('monthly-attendance') async monthly(@Query('month') month: string, @Query('year') year: string) {
  const m = Number(month), y = Number(year); if (m < 1 || m > 12 || !y) return { error: 'Provide valid month and year' };
  const from = new Date(Date.UTC(y, m - 1, 1)), to = new Date(Date.UTC(y, m, 1));
  const rows = await this.prisma.attendance.groupBy({ by: ['employeeId'], where: { date: { gte: from, lt: to } }, _count: { _all: true }, _sum: { lateMinutes: true, earlyLeaveMinutes: true, workedMinutes: true, overtimeMinutes: true } });
  const employees = await this.prisma.employee.findMany({ where: { id: { in: rows.map(r => r.employeeId) } }, select: { id: true, employeeCode: true, firstName: true, lastName: true, department: { select: { name: true } } } });
  return rows.map(r => ({ employee: employees.find(e => e.id === r.employeeId), attendanceDays: r._count._all, lateMinutes: r._sum.lateMinutes, earlyLeaveMinutes: r._sum.earlyLeaveMinutes, workedMinutes: r._sum.workedMinutes, overtimeMinutes: r._sum.overtimeMinutes }));
 }
 @Get('monthly-attendance-summary')
 async monthlySummary(@Query('month') month: string, @Query('year') year: string) {
  if (!/^\d{1,2}$/.test(month) || !/^\d{4}$/.test(year)) throw new BadRequestException('Provide month and year');
  const monthNumber = Number(month);
  const yearNumber = Number(year);
  if (monthNumber < 1 || monthNumber > 12 || yearNumber < 2000) throw new BadRequestException('Provide a valid month and year');
  const periodStart = new Date(Date.UTC(yearNumber, monthNumber - 1, 1));
  const periodEnd = new Date(Date.UTC(yearNumber, monthNumber, 1));
  const firstDay = dateKey(periodStart);
  const today = businessToday();
  if (firstDay > today) throw new BadRequestException('Attendance reports are available only for the current or a past month');
  const finalDay = new Date(Date.UTC(yearNumber, monthNumber, 0)).getUTCDate();
  const throughDay = firstDay.slice(0, 7) === today.slice(0, 7) ? Number(today.slice(8, 10)) : finalDay;
  const employees = await this.prisma.employee.findMany({
   where: { deletedAt: null, hireDate: { lt: periodEnd }, OR: [{ terminationDate: null }, { terminationDate: { gte: periodStart } }] },
   include: {
    department: { select: { name: true } },
    position: { select: { title: true } },
    workSchedule: { include: { sessions: true } },
   },
   orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
  });
  const employeeIds = employees.map(employee => employee.id);
  const [attendance, leaves, holidays, overrides] = employeeIds.length ? await Promise.all([
   this.prisma.attendance.findMany({ where: { employeeId: { in: employeeIds }, date: { gte: periodStart, lt: periodEnd } } }),
   this.prisma.leaveRequest.findMany({ where: { employeeId: { in: employeeIds }, status: 'APPROVED', startDate: { lt: periodEnd }, endDate: { gte: periodStart } }, include: { leaveType: { select: { name: true } } } }),
   this.prisma.holiday.findMany({ where: { OR: [{ date: { gte: periodStart, lt: periodEnd } }, { isRecurring: true }] } }),
   this.prisma.attendanceDayOverride.findMany({ where: { date: { gte: periodStart, lt: periodEnd } } }),
  ]) : [[], [], [], []];
  const attendanceByDate = new Map(attendance.map(row => [`${row.employeeId}:${dateKey(row.date)}`, row]));
  const overridesByDate = new Map(overrides.map(row => [dateKey(row.date), row]));
  const reportEmployees = employees.map(employee => {
   const workDays = Array.isArray(employee.workSchedule.workingDays) ? employee.workSchedule.workingDays.filter((day): day is number => typeof day === 'number') : [];
   const sessions = employee.workSchedule.sessions;
   const days = Array.from({ length: finalDay }, (_, index) => {
    const dayNumber = index + 1;
    const currentDate = new Date(Date.UTC(yearNumber, monthNumber - 1, dayNumber));
    const key = dateKey(currentDate);
    const override = overridesByDate.get(key);
    const holiday = holidayForDate(key, holidays);
    const row = attendanceByDate.get(`${employee.id}:${key}`);
    const isSunday = currentDate.getUTCDay() === 0;
    const employed = dateKey(employee.hireDate) <= key && (!employee.terminationDate || dateKey(employee.terminationDate) >= key);
    const scheduled = isScheduledWorkday(key, workDays, !!holiday || row?.primaryStatus === 'HOLIDAY', override?.type);
    const isFuture = dayNumber > throughDay;
    const approvedLeave = leaves.find(leave => leave.employeeId === employee.id && dateKey(leave.startDate) <= key && dateKey(leave.endDate) >= key);
    const hasPresence = !!row && ([row.morningIn, row.morningOut, row.afternoonIn, row.afternoonOut].some(Boolean) || (Array.isArray(row.flags) && row.flags.includes('PRESENT')));
    const complete = hasCompleteAttendance(sessions, row);
    let status: string;
    if (!employed) status = 'NOT_EMPLOYED';
    else if (isFuture) status = 'FUTURE';
    else if (hasPresence) status = 'PRESENT';
    else if (!scheduled) status = override?.type === 'OFF' ? 'OFF' : holiday || row?.primaryStatus === 'HOLIDAY' ? 'HOLIDAY' : isSunday ? 'SUNDAY_OFF' : 'OFF';
    else if (approvedLeave) status = 'LEAVE';
    else status = 'ABSENT';
    const attended = status === 'PRESENT';
    const lateMinutes = attended ? row?.lateMinutes ?? 0 : 0;
    const earlyLeaveMinutes = attended ? row?.earlyLeaveMinutes ?? 0 : 0;
    const codes = status === 'PRESENT'
     ? ['P', ...(lateMinutes > 0 ? ['L'] : []), ...(earlyLeaveMinutes > 0 ? ['E'] : []), ...(complete ? ['C'] : ['I'])]
     : status === 'ABSENT' ? ['A'] : status === 'LEAVE' ? ['LV'] : status === 'HOLIDAY' ? ['H'] : status === 'SUNDAY_OFF' ? ['SUN'] : status === 'FUTURE' ? ['-'] : status === 'NOT_EMPLOYED' ? ['NE'] : ['OFF'];
    return {
     date: key,
     dayNumber,
     isSunday,
     isHoliday: !!holiday || row?.primaryStatus === 'HOLIDAY' || !!(override?.type && override.note),
     holidayName: holiday?.name ?? (override?.note || null),
     scheduled,
     overrideType: override?.type ?? null,
     overrideNote: override?.note ?? null,
     status,
     codes,
     leaveName: approvedLeave?.leaveType.name ?? null,
     attendance: row ? {
      morningIn: row.morningIn,
      morningOut: row.morningOut,
      afternoonIn: row.afternoonIn,
      afternoonOut: row.afternoonOut,
      lateMinutes: row.lateMinutes,
      earlyLeaveMinutes: row.earlyLeaveMinutes,
      workedMinutes: row.workedMinutes,
     } : null,
    };
   });
   const count = (status: string) => days.filter(day => day.status === status).length;
   const presentDays = count('PRESENT');
   return {
    employee: { id: employee.id, uuid: employee.uuid, employeeCode: employee.employeeCode, firstName: employee.firstName, lastName: employee.lastName, status: employee.status, department: employee.department, position: employee.position },
    days,
    totals: {
     presentDays,
     absentDays: count('ABSENT'),
     lateDays: days.filter(day => day.status === 'PRESENT' && (day.attendance?.lateMinutes ?? 0) > 0).length,
     earlyCheckoutDays: days.filter(day => day.status === 'PRESENT' && (day.attendance?.earlyLeaveMinutes ?? 0) > 0).length,
     completeDays: days.filter(day => day.status === 'PRESENT' && day.codes.includes('C')).length,
     incompleteDays: days.filter(day => day.status === 'PRESENT' && day.codes.includes('I')).length,
     leaveDays: count('LEAVE'),
     holidayDays: days.filter(day => day.status !== 'FUTURE' && day.status !== 'NOT_EMPLOYED' && day.isHoliday).length,
     sundayOffDays: days.filter(day => day.status === 'SUNDAY_OFF').length,
     offDays: count('OFF'),
     specialWorkDays: days.filter(day => day.status === 'PRESENT' && day.overrideType === 'WORKING').length,
    },
   };
  });
  const totals = reportEmployees.reduce((sum, item) => {
   for (const [key, value] of Object.entries(item.totals)) sum[key] = (sum[key] ?? 0) + value;
   return sum;
  }, {} as Record<string, number>);
  return { month: monthNumber, year: yearNumber, asOf: today, calendar: Array.from({ length: finalDay }, (_, index) => {
   const key = dateKey(new Date(Date.UTC(yearNumber, monthNumber - 1, index + 1)));
   const holiday = holidayForDate(key, holidays);
   const override = overridesByDate.get(key);
   return { date: key, dayNumber: index + 1, isSunday: new Date(`${key}T00:00:00.000Z`).getUTCDay() === 0, holidayName: holiday?.name ?? null, overrideType: override?.type ?? null, overrideNote: override?.note ?? null };
  }), totals, employees: reportEmployees };
 }
 @Get('payroll-summary') payrollSummary(@Query('month') month: string, @Query('year') year: string) { return this.prisma.payroll.findUnique({ where: { month_year: { month: Number(month), year: Number(year) } }, include: { details: true } }); }
}
