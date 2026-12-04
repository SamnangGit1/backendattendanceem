import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from './auth.service';
import { UpdateAccountDto } from './dto/auth.dto';

async function createService(existingUsername?: string) {
  const user = {
    id: 7,
    username: 'employee',
    passwordHash: await bcrypt.hash('current-pass', 4),
  };
  const prisma = {
    user: {
      findUnique: async () => user,
      findFirst: async () => existingUsername ? { id: 8 } : null,
      update: async ({ data }: { data: Record<string, unknown> }) => {
        Object.assign(user, data);
        return { uuid: 'user-uuid', username: user.username, role: 'EMPLOYEE' };
      },
    },
  };
  return {
    service: new AuthService(prisma as unknown as PrismaService, {} as JwtService),
    user,
  };
}

test('account changes require the current password', async () => {
  const { service } = await createService();
  await assert.rejects(
    service.updateAccount({ currentPassword: 'wrong-pass', username: 'new-name' }, 7),
    BadRequestException,
  );
});

test('only remembered employee logins get a seven-day token', async () => {
  const user = {
    id: 7,
    uuid: 'employee-uuid',
    username: 'employee',
    role: 'EMPLOYEE',
    isActive: true,
    passwordHash: await bcrypt.hash('employee-pass', 4),
  };
  const tokenOptions: Array<{ expiresIn?: string } | undefined> = [];
  const prisma = {
    user: {
      findFirst: async () => user,
      update: async () => user,
    },
    employee: {
      findUnique: async () => ({ id: 9, uuid: 'employee-profile' }),
    },
  };
  const jwt = {
    signAsync: async (_payload: unknown, options?: { expiresIn?: string }) => {
      tokenOptions.push(options);
      return 'employee-token';
    },
  };
  const service = new AuthService(prisma as unknown as PrismaService, jwt as unknown as JwtService);

  const result = await service.login({ username: 'employee', password: 'employee-pass', rememberMe: true });
  const standardResult = await service.login({ username: 'employee', password: 'employee-pass' });

  assert.equal(result.expiresIn, '7d');
  assert.equal(standardResult.expiresIn, process.env.JWT_EXPIRES_IN ?? '8h');
  assert.deepEqual(tokenOptions, [{ expiresIn: '7d' }, undefined]);
});

test('account changes update username and hash a new password', async () => {
  const { service, user } = await createService();
  const result = await service.updateAccount({
    currentPassword: 'current-pass',
    username: 'new-name',
    newPassword: 'new-password',
  }, 7);

  assert.equal(result.user.username, 'new-name');
  assert.equal(user.username, 'new-name');
  assert.equal(await bcrypt.compare('new-password', user.passwordHash), true);
});

test('account changes reject usernames already owned by another user', async () => {
  const { service } = await createService('new-name');
  await assert.rejects(
    service.updateAccount({ currentPassword: 'current-pass', username: 'new-name' }, 7),
    ConflictException,
  );
});

test('admin user list includes creator and employee details but no password hashes', async () => {
  const listedUser = {
    id: 8,
    uuid: 'employee-uuid',
    username: 'employee',
    email: 'employee@example.test',
    role: 'EMPLOYEE',
    isActive: true,
    createdAt: new Date('2025-01-01T00:00:00Z'),
    createdById: 7,
    employee: { employeeCode: 'EMP-008', firstName: 'Sam', lastName: 'Lee' },
  };
  const prisma = {
    user: {
      findMany: async ({ where }: { where: Record<string, unknown> }) =>
        'deletedAt' in where ? [listedUser] : [{ id: 7, username: 'admin' }],
    },
  };
  const service = new AuthService(prisma as unknown as PrismaService, {} as JwtService);

  const users = await service.listUsers();

  assert.equal(users[0].createdByUsername, 'admin');
  assert.deepEqual(users[0].employee, listedUser.employee);
  assert.equal('passwordHash' in users[0], false);
});

test('admin credential update hashes the replacement password and records the actor', async () => {
  let updateData: Record<string, unknown> | undefined;
  const prisma = {
    user: {
      findFirst: async ({ where }: { where: Record<string, unknown> }) =>
        where.uuid ? { id: 8, uuid: 'employee-uuid', username: 'employee' } : null,
      update: async ({ data }: { data: Record<string, unknown> }) => {
        updateData = data;
        return { uuid: 'employee-uuid', username: data.username, role: 'EMPLOYEE' };
      },
    },
  };
  const service = new AuthService(prisma as unknown as PrismaService, {} as JwtService);

  const result = await service.updateUser(
    'employee-uuid',
    { username: 'updated-employee', newPassword: 'replacement-password' },
    3,
  );

  assert.equal(result.username, 'updated-employee');
  assert.equal(updateData?.updatedById, 3);
  assert.equal(
    await bcrypt.compare('replacement-password', String(updateData?.passwordHash)),
    true,
  );
});
