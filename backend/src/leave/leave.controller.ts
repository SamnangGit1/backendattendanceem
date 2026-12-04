import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { LeaveStatus, Role } from '@prisma/client';
import { AuthUser, CurrentUser, Roles } from '../common/auth/auth-user';
import { JwtAuthGuard } from '../common/auth/jwt-auth.guard';
import { RolesGuard } from '../common/auth/roles.guard';
import { AdminCreateLeaveDto, CreateLeaveDto, ReviewDto } from './leave.dto';
import { LeaveService } from './leave.service';
@ApiTags('leave') @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard) @Controller('leave-requests')
export class LeaveController {
 constructor(private service: LeaveService) {}
 @Get('types') @Roles(Role.EMPLOYEE, Role.HR_ADMIN, Role.SUPER_ADMIN) types() { return this.service.types(); }
 @Post('admin') @Roles(Role.HR_ADMIN, Role.SUPER_ADMIN) createForEmployee(@Body() dto: AdminCreateLeaveDto, @CurrentUser() user: AuthUser) { return this.service.createForEmployee(dto, user.sub); }
 @Post() @Roles(Role.EMPLOYEE, Role.HR_ADMIN, Role.SUPER_ADMIN) create(@Body() dto: CreateLeaveDto, @CurrentUser() user: AuthUser) { return this.service.create(dto, user.role === Role.EMPLOYEE ? user.employeeId : undefined); }
 @Get() @Roles(Role.EMPLOYEE, Role.HR_ADMIN, Role.SUPER_ADMIN) list(@CurrentUser() user: AuthUser) { return this.service.list(user.role === Role.EMPLOYEE ? user.employeeId : undefined); }
 @Post(':uuid/review') @Roles(Role.HR_ADMIN, Role.SUPER_ADMIN) review(@Param('uuid') uuid: string, @Body() dto: ReviewDto, @CurrentUser() user: AuthUser) { return this.service.review(uuid, dto.status as LeaveStatus, dto.note, user.sub); }
}
