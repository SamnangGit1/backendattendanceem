import { IsDateString, IsEnum, IsInt, IsNumber, IsOptional, IsString, Min } from 'class-validator';
import { OvertimeSession } from '@prisma/client';
export class ManualOvertimeDto { @IsInt() employeeId: number; @IsDateString() date: string; @IsEnum(OvertimeSession) sessionType: OvertimeSession; @IsInt() @Min(1) minutes: number; @IsNumber() multiplier: number; @IsString() reason: string; }
