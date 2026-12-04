import { Body, Controller, ForbiddenException, Get, Headers, Ip, Patch, Post, Query, Param, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { FastifyRequest } from 'fastify';
import { AuthUser, CurrentUser, Roles } from '../common/auth/auth-user';
import { JwtAuthGuard } from '../common/auth/jwt-auth.guard';
import { RolesGuard } from '../common/auth/roles.guard';
import { AttendanceService } from './attendance.service';
import { AttendanceCorrectionDto, ScanDto } from './dto/attendance.dto';
@ApiTags('attendance') @Controller('attendance')
export class AttendanceController {
  constructor(private service: AttendanceService) {}
  @Post('scan') @ApiHeader({ name: 'x-scanner-key', required: true, description: 'Raw scanner key; API compares it to the stored key hash.' })
  scan(@Body() dto: ScanDto, @Headers('x-scanner-key') key: string, @Ip() ip: string) { return this.service.scan(dto, key, ip); }
  @Post('mobile-check-in') @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard) @Roles(Role.EMPLOYEE)
  mobileCheckIn(@CurrentUser() user: AuthUser, @Ip() ip: string) { return this.service.mobileCheckIn(user.sub, ip); }
  @Post('staff-check-in') @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard) @Roles(Role.EMPLOYEE)
  staffCheckIn(@CurrentUser() user: AuthUser, @Ip() ip: string) { return this.service.staffCheckIn(user.sub, ip); }
  @Get() @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  list(@CurrentUser() user: AuthUser, @Query('from') from?: string, @Query('to') to?: string) { if (user.role === Role.EMPLOYEE && !user.employeeId) throw new ForbiddenException('Employee profile is not linked'); return this.service.list(user.role === Role.EMPLOYEE ? user.employeeId : undefined, from, to); }
  @Patch(':uuid/correction') @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard) @Roles(Role.SUPER_ADMIN, Role.HR_ADMIN)
  correct(@Param('uuid') uuid: string, @Body() body: AttendanceCorrectionDto, @CurrentUser() user: AuthUser) { return this.service.correct(uuid, body, user.sub); }
}


