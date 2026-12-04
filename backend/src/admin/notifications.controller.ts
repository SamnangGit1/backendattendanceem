import { Controller, Get, Param, Patch, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/auth/jwt-auth.guard';
import { CurrentUser, AuthUser } from '../common/auth/auth-user';
import { PrismaService } from '../prisma/prisma.service';
@ApiTags('notifications') @ApiBearerAuth() @UseGuards(JwtAuthGuard) @Controller('notifications')
export class NotificationsController {
 constructor(private prisma: PrismaService) {}
 @Get() list(@CurrentUser() user: AuthUser) { return this.prisma.notification.findMany({ where: { userId: user.sub }, orderBy: { createdAt: 'desc' }, take: 100 }); }
 @Patch(':uuid/read') async read(@Param('uuid') uuid: string, @CurrentUser() user: AuthUser) { return this.prisma.notification.updateMany({ where: { uuid, userId: user.sub }, data: { isRead: true, readAt: new Date() } }); }
}
