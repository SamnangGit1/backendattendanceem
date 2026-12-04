import 'dotenv/config';
import { PrismaClient, Role, Gender, SessionType } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
const prisma = new PrismaClient();
async function main() {
  const username = process.env.BOOTSTRAP_ADMIN_USERNAME;
  const password = process.env.BOOTSTRAP_ADMIN_PASSWORD;
  if (!username || !password || password.length < 8) throw new Error('Set BOOTSTRAP_ADMIN_USERNAME and BOOTSTRAP_ADMIN_PASSWORD (at least 8 characters) before seeding.');
  const adminHash = await bcrypt.hash(password, 12);
  await prisma.user.upsert({ where: { username }, update: { passwordHash: adminHash, isActive: true }, create: { username, passwordHash: adminHash, role: Role.SUPER_ADMIN } });

  const department = await prisma.department.upsert({ where: { code: 'OPS' }, update: {}, create: { code: 'OPS', name: 'Operations', description: 'Default department' } });
  const position = await prisma.position.upsert({ where: { departmentId_title: { departmentId: department.id, title: 'Employee' } }, update: {}, create: { departmentId: department.id, title: 'Employee' } });
  const schedule = await prisma.workSchedule.upsert({ where: { name: 'Default weekday schedule' }, update: {}, create: { name: 'Default weekday schedule', workingDays: [1,2,3,4,5], graceMinutes: 0, duplicateScanSeconds: 60, maxScansPerDay: 4, isDefault: true } });
  for (const [sessionType, start, end] of [[SessionType.MORNING, '08:00', '11:00'], [SessionType.AFTERNOON, '13:00', '17:00']] as const) {
    const checkoutClose = sessionType === SessionType.MORNING ? '12:59' : '23:59';
    const checkInOpensAt = sessionType === SessionType.AFTERNOON ? '12:00' : '07:00';
    await prisma.workSession.upsert({ where: { workScheduleId_sessionType: { workScheduleId: schedule.id, sessionType } }, update: {}, create: { workScheduleId: schedule.id, sessionType, startTime: new Date(`1970-01-01T${start}:00Z`), endTime: new Date(`1970-01-01T${end}:00Z`), checkInOpensAt: new Date(`1970-01-01T${checkInOpensAt}:00Z`), checkInClosesAt: new Date(`1970-01-01T${end}:00Z`), checkOutClosesAt: new Date(`1970-01-01T${checkoutClose}:00Z`) } });
  }
  for (const [code, name, paid, days] of [['ANNUAL','Annual Leave',true,18],['SICK','Sick Leave',true,10],['UNPAID','Unpaid Leave',false,0]] as const) {
    await prisma.leaveType.upsert({ where: { code }, update: {}, create: { code, name, isPaid: paid, daysPerYear: days } });
  }

  const samplePassword = process.env.SAMPLE_EMPLOYEE_PASSWORD;
  if (samplePassword) {
    const sampleUser = await prisma.user.upsert({ where: { username: 'demo.employee' }, update: { passwordHash: await bcrypt.hash(samplePassword, 12), isActive: true }, create: { username: 'demo.employee', passwordHash: await bcrypt.hash(samplePassword, 12), role: Role.EMPLOYEE } });
    const sample = await prisma.employee.upsert({ where: { employeeCode: 'DEMO-001' }, update: {}, create: { userId: sampleUser.id, employeeCode: 'DEMO-001', firstName: 'Demo', lastName: 'Employee', gender: Gender.OTHER, departmentId: department.id, positionId: position.id, workScheduleId: schedule.id, hireDate: new Date('2024-01-01') } });
    const currentSalary = await prisma.salary.findFirst({ where: { employeeId: sample.id, isCurrent: true } });
    if (!currentSalary) await prisma.salary.create({ data: { employeeId: sample.id, basicSalary: 300, workingDaysPerMonth: 26, workingHoursPerDay: 8, dailyRate: 300 / 26, hourlyRate: 300 / 26 / 8, effectiveFrom: new Date('2024-01-01') } });
  }
  console.log(`Seeded super admin ${username}${samplePassword ? ' and demo employee demo.employee' : ''}.`);
}
main().finally(() => prisma.$disconnect());

