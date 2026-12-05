import { BadRequestException, Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { CreateEmployeeDto } from './dto/employee.dto';

const employeeInclude = { user: { select: { uuid: true, username: true, isActive: true, role: true } }, department: true, position: true, workSchedule: { include: { sessions: true } } } as const;
@Injectable()
export class EmployeesService {
  constructor(private prisma: PrismaService) {}
  async list(search?: string, departmentId?: number) {
    return this.prisma.employee.findMany({ where: { deletedAt: null, ...(departmentId ? { departmentId } : {}), ...(search ? { OR: [{ firstName: { contains: search } }, { lastName: { contains: search } }, { employeeCode: { contains: search } }] } : {}) }, include: employeeInclude, orderBy: { employeeCode: 'asc' } });
  }
  async nextEmployeeCode() {
    const rows = await this.prisma.employee.findMany({ select: { employeeCode: true } });
    const used = new Set(rows.map(row => row.employeeCode.toUpperCase()));
    let next = Math.max(0, ...rows.map(row => /^EMP-(\d+)$/i.exec(row.employeeCode)?.[1] ? Number(/^EMP-(\d+)$/i.exec(row.employeeCode)![1]) : 0)) + 1;
    let code = `EMP-${String(next).padStart(3, '0')}`;
    while (used.has(code)) { next += 1; code = `EMP-${String(next).padStart(3, '0')}`; }
    return { employeeCode: code };
  }
  async get(uuid: string) {
    const row = await this.prisma.employee.findFirst({ where: { uuid, deletedAt: null }, include: employeeInclude });
    if (!row) throw new NotFoundException('Employee not found'); return row;
  }
  async create(dto: CreateEmployeeDto, actorId: number) {
    const employeeCode = dto.employeeCode?.trim() || (await this.nextEmployeeCode()).employeeCode;
    const existing = await this.prisma.employee.findFirst({ where: { OR: [{ employeeCode }, { user: { username: dto.username } }] } });
    if (existing) throw new ConflictException('Employee code or username already exists');
    const hasDepartment = typeof dto.departmentId === 'number';
    const hasPosition = typeof dto.positionId === 'number';
    if (hasPosition && !hasDepartment) throw new BadRequestException('Select a department for this position');
    if (hasDepartment) {
      const department = await this.prisma.department.findFirst({ where: { id: dto.departmentId, deletedAt: null }, select: { id: true } });
      if (!department) throw new NotFoundException('Department not found');
    }
    if (hasPosition) {
      const position = await this.prisma.position.findFirst({ where: { id: dto.positionId, departmentId: dto.departmentId, deletedAt: null }, select: { id: true } });
      if (!position) throw new BadRequestException('Choose a position belonging to the selected department');
    }
    return this.prisma.$transaction(async tx => {
      const user = await tx.user.create({ data: { username: dto.username, email: dto.loginEmail, passwordHash: await bcrypt.hash(dto.password, 12), role: Role.EMPLOYEE, createdById: actorId } });
      const employee = await tx.employee.create({ data: { userId: user.id, employeeCode, firstName: dto.firstName, lastName: dto.lastName, gender: dto.gender, ...(hasDepartment ? { departmentId: dto.departmentId } : {}), ...(hasPosition ? { positionId: dto.positionId } : {}), workScheduleId: dto.workScheduleId, hireDate: new Date(dto.hireDate), email: dto.email, phone: dto.phone, address: dto.address, createdById: actorId }, include: employeeInclude });
      if (dto.basicSalary !== undefined) {
        if (dto.basicSalary < 0) throw new ConflictException('Salary cannot be negative');
        const basic = dto.basicSalary;
        const daily = basic / 26;
        await tx.salary.create({ data: { employeeId: employee.id, basicSalary: basic, workingDaysPerMonth: 26, workingHoursPerDay: 8, dailyRate: daily, hourlyRate: daily / 8, absenceValue: daily, effectiveFrom: new Date(dto.hireDate), createdById: actorId } });
      }
      await tx.auditLog.create({ data: { actorUserId: actorId, action: 'CREATE', entityType: 'Employee', entityId: employee.id, newValues: { employeeCode: employee.employeeCode } } });
      return employee;
    });
  }
  async update(uuid: string, changes: Record<string, unknown>, actorId: number) {
    const current = await this.get(uuid);
    const password = changes.password;
    const requestedUsername = changes.username;
    if (password !== undefined && password !== '' && (typeof password !== 'string' || password.length < 8)) {
      throw new BadRequestException('New password must be at least 8 characters');
    }
    if (requestedUsername !== undefined && (typeof requestedUsername !== 'string' || requestedUsername.trim().length < 3 || requestedUsername.trim().length > 50)) {
      throw new BadRequestException('Username must be between 3 and 50 characters');
    }
    const username = typeof requestedUsername === 'string' ? requestedUsername.trim() : undefined;
    if (username && username !== current.user.username) {
      const existing = await this.prisma.user.findFirst({ where: { username, id: { not: current.userId } } });
      if (existing) throw new ConflictException('That username is already in use');
    }
    const allowed = ['firstName', 'lastName', 'firstNameKh', 'lastNameKh', 'gender', 'phone', 'email', 'address', 'photoUrl', 'departmentId', 'positionId', 'workScheduleId', 'status', 'terminationDate'];
    const data = Object.fromEntries(Object.entries(changes).filter(([key]) => allowed.includes(key)));
    return this.prisma.$transaction(async tx => {
      const result = await tx.employee.update({ where: { id: current.id }, data: { ...data, updatedById: actorId }, include: employeeInclude });
      if ((username && username !== current.user.username) || (typeof password === 'string' && password.length > 0)) {
        await tx.user.update({
          where: { id: current.userId },
          data: {
            ...(username && username !== current.user.username ? { username } : {}),
            ...(typeof password === 'string' && password.length > 0 ? { passwordHash: await bcrypt.hash(password, 12) } : {}),
            updatedById: actorId,
          },
        });
      }
      await tx.auditLog.create({ data: { actorUserId: actorId, action: 'UPDATE', entityType: 'Employee', entityId: current.id, oldValues: { status: current.status }, newValues: JSON.parse(JSON.stringify(data)) } });
      return result;
    });
  }
  async deactivate(uuid: string, actorId: number) {
    const current = await this.get(uuid);
    return this.prisma.$transaction(async tx => {
      const row = await tx.employee.update({ where: { id: current.id }, data: { status: 'INACTIVE', deletedAt: new Date(), deletedById: actorId, updatedById: actorId }, include: employeeInclude });
      await tx.user.update({ where: { id: current.userId }, data: { isActive: false, deletedAt: new Date(), deletedById: actorId } });
      await tx.auditLog.create({ data: { actorUserId: actorId, action: 'DELETE', entityType: 'Employee', entityId: current.id, oldValues: { status: current.status }, newValues: { status: 'INACTIVE' } } });
      return row;
    });
  }
}


