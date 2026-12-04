import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { LeaveStatus, Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AdminCreateLeaveDto, CreateLeaveDto } from './leave.dto';
@Injectable()
export class LeaveService {
 constructor(private prisma: PrismaService) {}
 types() { return this.prisma.leaveType.findMany({ where: { deletedAt: null }, select: { id: true, name: true, code: true, daysPerYear: true, isPaid: true, requiresDocument: true }, orderBy: { name: 'asc' } }); }
 async create(dto: CreateLeaveDto, employeeId?: number) {
  if (!employeeId) throw new BadRequestException('Employee account is not linked to an employee');
  const start = new Date(dto.startDate); const end = new Date(dto.endDate);
  if (end < start) throw new BadRequestException('End date must be on or after start date');
  const type = await this.prisma.leaveType.findUnique({ where: { id: dto.leaveTypeId } });
  if (!type || type.deletedAt) throw new NotFoundException('Leave type not found');
  if (type.requiresDocument && !dto.documentUrl) throw new BadRequestException('Supporting document is required');
  const overlap = await this.prisma.leaveRequest.findFirst({ where: { employeeId, status: { in: ['PENDING','APPROVED'] }, startDate: { lte: end }, endDate: { gte: start } } });
  if (overlap) throw new BadRequestException('Leave request overlaps an existing request');
  const totalDays = Math.floor((end.getTime() - start.getTime()) / 86400000) + 1;
  return this.prisma.leaveRequest.create({ data: { employeeId, leaveTypeId: dto.leaveTypeId, startDate: start, endDate: end, totalDays, reason: dto.reason, documentUrl: dto.documentUrl }, include: { leaveType: true } });
 }
 async createForEmployee(dto: AdminCreateLeaveDto, actorId: number) {
  const employee = await this.prisma.employee.findFirst({ where: { uuid: dto.employeeUuid, status: 'ACTIVE', deletedAt: null } });
  if (!employee) throw new NotFoundException('Active employee not found');
  const start = new Date(dto.startDate); const end = new Date(dto.endDate);
  if (end < start) throw new BadRequestException('End date must be on or after start date');
  const type = await this.prisma.leaveType.findUnique({ where: { id: dto.leaveTypeId } });
  if (!type || type.deletedAt) throw new NotFoundException('Leave type not found');
  if (type.requiresDocument && !dto.documentUrl) throw new BadRequestException('Supporting document is required for this permission type');
  const overlap = await this.prisma.leaveRequest.findFirst({ where: { employeeId: employee.id, status: { in: ['PENDING','APPROVED'] }, startDate: { lte: end }, endDate: { gte: start } } });
  if (overlap) throw new BadRequestException('This employee already has a pending or approved absence for these dates');
  const totalDays = Math.floor((end.getTime() - start.getTime()) / 86400000) + 1;
  return this.prisma.$transaction(async tx => {
   const created = await tx.leaveRequest.create({ data: { employeeId: employee.id, leaveTypeId: type.id, startDate: start, endDate: end, totalDays, reason: dto.reason, documentUrl: dto.documentUrl, status: 'APPROVED', reviewedById: actorId, reviewedAt: new Date(), createdById: actorId }, include: { leaveType: true, employee: { select: { uuid: true, employeeCode: true, firstName: true, lastName: true } } } });
   await tx.auditLog.create({ data: { actorUserId: actorId, action: 'ADMIN_RECORDED_PERMISSION', entityType: 'LeaveRequest', entityId: created.id, reason: dto.reason, newValues: { employeeUuid: employee.uuid, leaveTypeId: type.id, startDate: dto.startDate, endDate: dto.endDate, status: 'APPROVED' } } });
   return created;
  });
 }
 list(employeeId?: number) { return this.prisma.leaveRequest.findMany({ where: employeeId ? { employeeId } : {}, include: { employee: { select: { uuid: true, employeeCode: true, firstName: true, lastName: true } }, leaveType: true, reviewedBy: { select: { username: true } } }, orderBy: { createdAt: 'desc' } }); }
 async review(uuid: string, status: LeaveStatus, note: string | undefined, actorId: number) {
  if (!['APPROVED','REJECTED'].includes(status)) throw new BadRequestException('Review status must be APPROVED or REJECTED');
  const row = await this.prisma.leaveRequest.findUnique({ where: { uuid } }); if (!row) throw new NotFoundException('Leave request not found');
  if (row.status !== 'PENDING') throw new BadRequestException('Only pending leave requests can be reviewed');
  return this.prisma.$transaction(async tx => {
   const updated = await tx.leaveRequest.update({ where: { id: row.id }, data: { status, reviewedById: actorId, reviewedAt: new Date(), reviewNote: note, updatedById: actorId } });
   await tx.auditLog.create({ data: { actorUserId: actorId, action: status, entityType: 'LeaveRequest', entityId: row.id, oldValues: { status: row.status }, newValues: { status, note } } }); return updated;
  });
 }
}
