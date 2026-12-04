import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { OvertimeStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
@Injectable()
export class OvertimeService {
 constructor(private prisma: PrismaService) {}
 list(status?: string) { return this.prisma.overtime.findMany({ where: status ? { status: status as OvertimeStatus } : {}, include: { employee: { select: { uuid: true, employeeCode: true, firstName: true, lastName: true } }, attendance: true }, orderBy: [{ date: 'desc' }, { createdAt: 'desc' }] }); }
 async review(uuid: string, status: OvertimeStatus, actorId: number) {
  if (!['APPROVED','REJECTED'].includes(status)) throw new BadRequestException('Status must be APPROVED or REJECTED');
  const row = await this.prisma.overtime.findUnique({ where: { uuid } }); if (!row) throw new NotFoundException('Overtime not found');
  if (row.status !== 'PENDING' || row.payrollId) throw new BadRequestException('Overtime has already been processed');
  return this.prisma.$transaction(async tx => {
   const updated = await tx.overtime.update({ where: { id: row.id }, data: { status, approvedById: actorId, approvedAt: new Date(), updatedById: actorId } });
   await tx.auditLog.create({ data: { actorUserId: actorId, action: status, entityType: 'Overtime', entityId: row.id, oldValues: { status: row.status }, newValues: { status } } }); return updated;
  });
 }
 async addManual(data: any, actorId: number) {
  if (!data.reason?.trim()) throw new BadRequestException('A reason is required for manual overtime');
  const employee = await this.prisma.employee.findFirst({ where: { id: data.employeeId, deletedAt: null } }); if (!employee) throw new NotFoundException('Employee not found');
  return this.prisma.overtime.create({ data: { employeeId: data.employeeId, date: new Date(data.date), sessionType: data.sessionType, minutes: data.minutes, multiplier: data.multiplier, source: 'MANUAL', reason: data.reason, status: 'PENDING', createdById: actorId } });
 }
}
