import { BadRequestException, ConflictException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { AdminUpdateUserDto, CreateUserDto, LoginDto, UpdateAccountDto } from './dto/auth.dto';

@Injectable()
export class AuthService {
  constructor(private prisma: PrismaService, private jwt: JwtService) {}
  async login(dto: LoginDto) {
    const user = await this.prisma.user.findFirst({ where: { username: dto.username, deletedAt: null } });
    if (!user?.isActive || !(await bcrypt.compare(dto.password, user.passwordHash))) throw new UnauthorizedException('Invalid credentials');
    await this.prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    const employee = await this.prisma.employee.findUnique({ where: { userId: user.id }, select: { id: true, uuid: true } });
    const payload = { sub: user.id, username: user.username, role: user.role, employeeId: employee?.id };
    const rememberEmployee = dto.rememberMe === true && user.role === Role.EMPLOYEE;
    const expiresIn = rememberEmployee ? '7d' : process.env.JWT_EXPIRES_IN ?? '8h';
    const accessToken = rememberEmployee
      ? await this.jwt.signAsync(payload, { expiresIn: '7d' })
      : await this.jwt.signAsync(payload);
    return { accessToken, tokenType: 'Bearer', expiresIn, user: { uuid: user.uuid, username: user.username, role: user.role, employee } };
  }
  async createUser(dto: CreateUserDto, actorId: number, role: Role) {
    const exists = await this.prisma.user.findFirst({ where: { OR: [{ username: dto.username }, ...(dto.email ? [{ email: dto.email }] : [])] } });
    if (exists) throw new ConflictException('Username or email already exists');
    return this.prisma.user.create({ data: { username: dto.username, email: dto.email, passwordHash: await bcrypt.hash(dto.password, 12), role, createdById: actorId }, select: { uuid: true, username: true, email: true, role: true, createdAt: true } });
  }
  async listUsers() {
    const users = await this.prisma.user.findMany({
      where: { deletedAt: null },
      select: {
        id: true,
        uuid: true,
        username: true,
        email: true,
        role: true,
        isActive: true,
        createdAt: true,
        createdById: true,
        employee: { select: { employeeCode: true, firstName: true, lastName: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    const creatorIds = [...new Set(users.flatMap((user) => user.createdById === null ? [] : [user.createdById]))];
    const creators = creatorIds.length
      ? await this.prisma.user.findMany({ where: { id: { in: creatorIds } }, select: { id: true, username: true } })
      : [];
    const creatorNames = new Map(creators.map((creator) => [creator.id, creator.username]));
    return users.map(({ id, createdById, ...user }) => ({
      ...user,
      createdByUsername: createdById === null ? null : creatorNames.get(createdById) ?? null,
    }));
  }
  async updateUser(uuid: string, dto: AdminUpdateUserDto, actorId: number) {
    const user = await this.prisma.user.findFirst({ where: { uuid, deletedAt: null } });
    if (!user) throw new NotFoundException('User account not found');
    const username = dto.username?.trim();
    if (dto.username !== undefined && (!username || username.length < 3 || username.length > 50)) {
      throw new BadRequestException('Username must be between 3 and 50 characters');
    }
    if (!username && !dto.newPassword) {
      throw new BadRequestException('Enter a new username or password');
    }
    if (username && username !== user.username) {
      const existing = await this.prisma.user.findFirst({ where: { username, id: { not: user.id } } });
      if (existing) throw new ConflictException('That username is already in use');
    }
    const updated = await this.prisma.user.update({
      where: { id: user.id },
      data: {
        ...(username ? { username } : {}),
        ...(dto.newPassword ? { passwordHash: await bcrypt.hash(dto.newPassword, 12) } : {}),
        updatedById: actorId,
      },
      select: { uuid: true, username: true, email: true, role: true, isActive: true },
    });
    return updated;
  }
  async updateAccount(dto: UpdateAccountDto, userId: number) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || !(await bcrypt.compare(dto.currentPassword, user.passwordHash))) {
      throw new BadRequestException('Current password is incorrect');
    }

    const username = dto.username?.trim();
    if (dto.username !== undefined && (!username || username.length < 3 || username.length > 50)) {
      throw new BadRequestException('Username must be between 3 and 50 characters');
    }
    if (!username && !dto.newPassword) {
      throw new BadRequestException('Enter a new username or password');
    }
    if (username && username !== user.username) {
      const existing = await this.prisma.user.findFirst({ where: { username, id: { not: userId } } });
      if (existing) throw new ConflictException('That username is already in use');
    }

    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: {
        ...(username ? { username } : {}),
        ...(dto.newPassword ? { passwordHash: await bcrypt.hash(dto.newPassword, 12) } : {}),
        updatedById: userId,
      },
      select: { uuid: true, username: true, role: true },
    });
    return { user: updated };
  }
}
