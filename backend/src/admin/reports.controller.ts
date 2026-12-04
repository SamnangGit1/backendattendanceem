import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { JwtAuthGuard } from '../common/auth/jwt-auth.guard';
import { RolesGuard } from '../common/auth/roles.guard';
import { Roles } from '../common/auth/auth-user';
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
 @Get('payroll-summary') payrollSummary(@Query('month') month: string, @Query('year') year: string) { return this.prisma.payroll.findUnique({ where: { month_year: { month: Number(month), year: Number(year) } }, include: { details: true } }); }
}
