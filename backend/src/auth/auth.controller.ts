import { Body, Controller, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { AuthUser, CurrentUser, Roles } from '../common/auth/auth-user';
import { JwtAuthGuard } from '../common/auth/jwt-auth.guard';
import { RolesGuard } from '../common/auth/roles.guard';
import { AuthService } from './auth.service';
import { AdminUpdateUserDto, CreateUserDto, LoginDto, UpdateAccountDto } from './dto/auth.dto';

@ApiTags('authentication')
@Controller('auth')
export class AuthController {
  constructor(private auth: AuthService) {}
  @Post('login') login(@Body() dto: LoginDto) { return this.auth.login(dto); }
  @Post('users') @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard) @Roles(Role.SUPER_ADMIN)
  createUser(@Body() dto: CreateUserDto, @CurrentUser() actor: AuthUser) { return this.auth.createUser(dto, actor.sub, Role.HR_ADMIN); }
  @Post('users/employee') @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard) @Roles(Role.SUPER_ADMIN, Role.HR_ADMIN)
  createEmployeeLogin(@Body() dto: CreateUserDto, @CurrentUser() actor: AuthUser) { return this.auth.createUser(dto, actor.sub, Role.EMPLOYEE); }
  @Get('users') @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard) @Roles(Role.SUPER_ADMIN)
  listUsers() { return this.auth.listUsers(); }
  @Patch('users/:uuid') @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard) @Roles(Role.SUPER_ADMIN)
  updateUser(@Param('uuid') uuid: string, @Body() dto: AdminUpdateUserDto, @CurrentUser() actor: AuthUser) { return this.auth.updateUser(uuid, dto, actor.sub); }
  @Patch('account') @ApiBearerAuth() @UseGuards(JwtAuthGuard)
  updateAccount(@Body() dto: UpdateAccountDto, @CurrentUser() user: AuthUser) { return this.auth.updateAccount(dto, user.sub); }
}
