import { Body, Controller, Delete, Get, Param, Post, Put, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { AuthUser, CurrentUser, Roles } from '../common/auth/auth-user';
import { JwtAuthGuard } from '../common/auth/jwt-auth.guard';
import { RolesGuard } from '../common/auth/roles.guard';
import { AdminService } from './admin.service';
import { AmountAdjustmentDto, EnrollFingerprintDto, UpsertAttendanceDayOverrideDto, UpsertSalaryDto } from './admin.dto';
@ApiTags('administration') @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard) @Roles(Role.SUPER_ADMIN, Role.HR_ADMIN) @Controller('admin')
export class AdminController {
 constructor(private service: AdminService) {}
 @Get('settings') settings() { return this.service.settings(); }
 @Put('settings/:key') @Roles(Role.SUPER_ADMIN) setting(@Param('key') key: string, @Body() body: any, @CurrentUser() user: AuthUser) { return this.service.saveSetting(key, body, user.sub); }
 @Get('departments') departments() { return this.service.departments(); }
 @Post('departments') @Roles(Role.SUPER_ADMIN) department(@Body() body: any, @CurrentUser() user: AuthUser) { return this.service.createDepartment(body, user.sub); }
 @Post('positions') position(@Body() body: any, @CurrentUser() user: AuthUser) { return this.service.createPosition(body, user.sub); }
 @Get('schedules') schedules() { return this.service.schedules(); }
 @Post('schedules') @Roles(Role.SUPER_ADMIN) schedule(@Body() body: any, @CurrentUser() user: AuthUser) { return this.service.createSchedule(body, user.sub); }
 @Put('schedules/:id') @Roles(Role.SUPER_ADMIN) updateSchedule(@Param('id') id: string, @Body() body: any, @CurrentUser() user: AuthUser) { return this.service.updateSchedule(Number(id), body, user.sub); }
 @Get('holidays') holidays() { return this.service.holidays(); }
 @Post('holidays') holiday(@Body() body: any, @CurrentUser() user: AuthUser) { return this.service.createHoliday(body, user.sub); }
 @Put('attendance-day-overrides/:date') attendanceDayOverride(@Param('date') date: string, @Body() body: UpsertAttendanceDayOverrideDto, @CurrentUser() user: AuthUser) { return this.service.setAttendanceDayOverride(date, body, user.sub); }
 @Delete('attendance-day-overrides/:date') removeAttendanceDayOverride(@Param('date') date: string, @CurrentUser() user: AuthUser) { return this.service.removeAttendanceDayOverride(date, user.sub); }
 @Get('leave-types') leaveTypes() { return this.service.leaveTypes(); }
 @Post('leave-types') leaveType(@Body() body: any, @CurrentUser() user: AuthUser) { return this.service.createLeaveType(body, user.sub); }
 @Post('scanners') @Roles(Role.SUPER_ADMIN) scanner(@Body() body: any, @CurrentUser() user: AuthUser) { return this.service.registerScanner(body, user.sub); }
 @Post('fingerprints/enroll') enroll(@Body() body: EnrollFingerprintDto, @CurrentUser() user: AuthUser) { return this.service.enrollFingerprint(body, user.sub); }
 @Get('employees/:uuid/salaries') salaries(@Param('uuid') uuid: string) { return this.service.salaryHistory(uuid); }
 @Post('employees/:uuid/salaries') salary(@Param('uuid') uuid: string, @Body() body: UpsertSalaryDto, @CurrentUser() user: AuthUser) { return this.service.setSalary(uuid, body, user.sub); }
 @Post('employees/:uuid/bonuses') bonus(@Param('uuid') uuid: string, @Body() body: AmountAdjustmentDto, @CurrentUser() user: AuthUser) { return this.service.addBonus(uuid, body, user.sub); }
 @Post('employees/:uuid/allowances') allowance(@Param('uuid') uuid: string, @Body() body: AmountAdjustmentDto, @CurrentUser() user: AuthUser) { return this.service.addAllowance(uuid, body, user.sub); }
 @Post('employees/:uuid/deductions') deduction(@Param('uuid') uuid: string, @Body() body: AmountAdjustmentDto, @CurrentUser() user: AuthUser) { return this.service.addDeduction(uuid, body, user.sub); }
}
@ApiTags('employee self service') @ApiBearerAuth() @UseGuards(JwtAuthGuard) @Controller('me')
export class EmployeeSelfController {
 constructor(private service: AdminService) {}
 @Get('payslips') payslips(@CurrentUser() user: AuthUser) { return this.service.myPayslips(user.employeeId); }
 @Get('salary') salary(@CurrentUser() user: AuthUser) { return this.service.mySalary(user.employeeId); }
}
