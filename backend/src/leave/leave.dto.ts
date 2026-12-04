import { IsDateString, IsInt, IsOptional, IsString, Min } from 'class-validator';
export class CreateLeaveDto { @IsInt() leaveTypeId: number; @IsDateString() startDate: string; @IsDateString() endDate: string; @IsString() reason: string; @IsOptional() @IsString() documentUrl?: string; }
export class AdminCreateLeaveDto extends CreateLeaveDto { @IsString() employeeUuid: string; }
export class ReviewDto { @IsString() status: string; @IsOptional() @IsString() note?: string; }
