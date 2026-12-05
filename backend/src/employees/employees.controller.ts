import { Body, Controller, Delete, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { AuthUser, CurrentUser, Roles } from '../common/auth/auth-user';
import { JwtAuthGuard } from '../common/auth/jwt-auth.guard';
import { RolesGuard } from '../common/auth/roles.guard';
import { CreateEmployeeDto } from './dto/employee.dto';
import { EmployeesService } from './employees.service';
@ApiTags('employees') @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard) @Controller('employees')
export class EmployeesController {
  constructor(private service: EmployeesService) {}
  @Get() @Roles(Role.SUPER_ADMIN, Role.HR_ADMIN) list(@Query('search') search?: string, @Query('departmentId') department?: string) { return this.service.list(search, department ? Number(department) : undefined); }
  @Get('next-code') @Roles(Role.SUPER_ADMIN, Role.HR_ADMIN) nextCode() { return this.service.nextEmployeeCode(); }
  @Get(':uuid') @Roles(Role.SUPER_ADMIN, Role.HR_ADMIN) get(@Param('uuid') uuid: string) { return this.service.get(uuid); }
  @Post() @Roles(Role.SUPER_ADMIN, Role.HR_ADMIN) create(@Body() dto: CreateEmployeeDto, @CurrentUser() user: AuthUser) { return this.service.create(dto, user.sub); }
  @Patch(':uuid') @Roles(Role.SUPER_ADMIN, Role.HR_ADMIN) update(@Param('uuid') uuid: string, @Body() body: Record<string, unknown>, @CurrentUser() user: AuthUser) { return this.service.update(uuid, body, user.sub); }
  @Delete(':uuid') @Roles(Role.SUPER_ADMIN, Role.HR_ADMIN) deactivate(@Param('uuid') uuid: string, @CurrentUser() user: AuthUser) { return this.service.deactivate(uuid, user.sub); }
}
