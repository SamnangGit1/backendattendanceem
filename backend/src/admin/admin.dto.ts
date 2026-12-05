import { IsBoolean, IsDateString, IsEnum, IsInt, IsNumber, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { AttendanceDayOverrideType } from '@prisma/client';
export class UpsertSalaryDto {
 @IsNumber() @Min(0) basicSalary: number; @IsDateString() effectiveFrom: string;
 @IsOptional() @IsInt() workingDaysPerMonth?: number; @IsOptional() @IsNumber() workingHoursPerDay?: number;
 @IsOptional() @IsEnum(['PER_MINUTE','PER_HOUR','FIXED']) lateMode?: string; @IsOptional() @IsNumber() lateValue?: number;
 @IsOptional() @IsEnum(['PER_MINUTE','PER_HOUR','FIXED']) earlyLeaveMode?: string; @IsOptional() @IsNumber() earlyLeaveValue?: number;
 @IsOptional() @IsEnum(['PER_DAY','FIXED']) absenceMode?: string; @IsOptional() @IsNumber() absenceValue?: number;
 @IsOptional() @IsNumber() defaultOvertimeMultiplier?: number;
}
export class AmountAdjustmentDto { @IsNumber() @Min(0) amount: number; @IsString() reason: string; @IsOptional() @IsString() name?: string; @IsOptional() @IsInt() month?: number; @IsOptional() @IsInt() year?: number; @IsOptional() @IsBoolean() recurring?: boolean; @IsOptional() @IsDateString() effectiveFrom?: string; }
export class EnrollFingerprintDto { @IsInt() employeeId: number; @IsInt() fingerIndex: number; @IsString() scannerDeviceCode: string; @IsString() vendorRef: string; @IsString() templateHash: string; @IsOptional() @IsInt() qualityScore?: number; }
export class UpsertAttendanceDayOverrideDto {
 @IsEnum(AttendanceDayOverrideType) type: AttendanceDayOverrideType;
 @IsOptional() @IsString() @MaxLength(255) note?: string;
}
