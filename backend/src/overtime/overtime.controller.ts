import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { OvertimeStatus, Role } from '@prisma/client';
import { AuthUser, CurrentUser, Roles } from '../common/auth/auth-user';
import { JwtAuthGuard } from '../common/auth/jwt-auth.guard';
import { RolesGuard } from '../common/auth/roles.guard';
import { ManualOvertimeDto } from './overtime.dto';
import { OvertimeService } from './overtime.service';
@ApiTags('overtime') @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard) @Roles(Role.HR_ADMIN, Role.SUPER_ADMIN) @Controller('overtime')
export class OvertimeController {
 constructor(private service: OvertimeService) {}
 @Get() list(@Query('status') status?: string) { return this.service.list(status); }
 @Post('manual') add(@Body() dto: ManualOvertimeDto, @CurrentUser() user: AuthUser) { return this.service.addManual(dto, user.sub); }
 @Post(':uuid/review') review(@Param('uuid') uuid: string, @Body('status') status: OvertimeStatus, @CurrentUser() user: AuthUser) { return this.service.review(uuid, status, user.sub); }
}
