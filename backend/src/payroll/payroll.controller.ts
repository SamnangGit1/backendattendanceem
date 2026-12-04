import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { AuthUser, CurrentUser, Roles } from '../common/auth/auth-user';
import { JwtAuthGuard } from '../common/auth/jwt-auth.guard';
import { RolesGuard } from '../common/auth/roles.guard';
import { GeneratePayrollDto } from './payroll.dto';
import { PayrollService } from './payroll.service';
@ApiTags('payroll') @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard) @Roles(Role.HR_ADMIN, Role.SUPER_ADMIN) @Controller('payroll')
export class PayrollController {
 constructor(private service: PayrollService) {}
 @Get() list() { return this.service.list(); }
 @Get(':uuid') get(@Param('uuid') uuid: string) { return this.service.get(uuid); }
 @Post('generate') generate(@Body() dto: GeneratePayrollDto, @CurrentUser() user: AuthUser) { return this.service.generate(dto.month, dto.year, user.sub); }
 @Post(':uuid/approve') approve(@Param('uuid') uuid: string, @CurrentUser() user: AuthUser) { return this.service.approve(uuid, user.sub); }
 @Post(':uuid/paid') paid(@Param('uuid') uuid: string, @CurrentUser() user: AuthUser) { return this.service.markPaid(uuid, user.sub); }
}
