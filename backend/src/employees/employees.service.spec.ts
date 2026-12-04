import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateEmployeeDto } from './dto/employee.dto';
import { EmployeesService } from './employees.service';

const employeeInput: CreateEmployeeDto = {
  username: 'new.employee',
  password: 'temporary-password',
  employeeCode: 'EMP-100',
  firstName: 'New',
  lastName: 'Employee',
  gender: 'OTHER',
  workScheduleId: 1,
  hireDate: '2026-12-03',
};

function createService() {
  let createdEmployeeData: Record<string, unknown> | undefined;
  const transaction = {
    user: { create: async () => ({ id: 2 }) },
    employee: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        createdEmployeeData = data;
        return { id: 3, employeeCode: data.employeeCode };
      },
    },
    auditLog: { create: async () => ({}) },
  };
  const prisma = {
    employee: { findFirst: async () => null },
    department: { findFirst: async () => null },
    position: { findFirst: async () => null },
    $transaction: async (callback: (client: typeof transaction) => Promise<unknown>) =>
      callback(transaction),
  };
  return {
    service: new EmployeesService(prisma as unknown as PrismaService),
    getCreatedEmployeeData: () => createdEmployeeData,
  };
}

test('employee account can be created without department or position', async () => {
  const { service, getCreatedEmployeeData } = createService();

  await service.create(employeeInput, 1);

  const data = getCreatedEmployeeData();
  assert.ok(data);
  assert.equal('departmentId' in data, false);
  assert.equal('positionId' in data, false);
});

test('employee position requires a department', async () => {
  const { service } = createService();

  await assert.rejects(
    service.create({ ...employeeInput, positionId: 1 }, 1),
    BadRequestException,
  );
});
