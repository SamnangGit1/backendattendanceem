import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AuthModule } from './auth/auth.module';
import { AttendanceModule } from './attendance/attendance.module';
import { EmployeesModule } from './employees/employees.module';
import { LeaveModule } from './leave/leave.module';
import { OvertimeModule } from './overtime/overtime.module';
import { PayrollModule } from './payroll/payroll.module';
import { AdminModule } from './admin/admin.module';
import { HealthController } from './health/health.controller';
import { NotificationsController } from './admin/notifications.controller';
import { ReportsController } from './admin/reports.controller';
import { PrismaModule } from './prisma/prisma.module';
@Module({ imports: [ConfigModule.forRoot({ isGlobal: true }), PrismaModule, AuthModule, EmployeesModule, AttendanceModule, LeaveModule, OvertimeModule, PayrollModule, AdminModule], controllers: [HealthController, NotificationsController, ReportsController] })
export class AppModule {}
