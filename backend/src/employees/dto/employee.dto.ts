import { IsDateString, IsEmail, IsEnum, IsInt, IsNumber, IsOptional, IsString, Min, MinLength } from 'class-validator';
import { Gender } from '@prisma/client';
export class CreateEmployeeDto {
  @IsString() @MinLength(3) username: string;
  @IsString() @MinLength(8) password: string;
  @IsOptional() @IsEmail() loginEmail?: string;
  @IsOptional() @IsString() employeeCode?: string;
  @IsString() firstName: string;
  @IsString() lastName: string;
  @IsEnum(Gender) gender: Gender;
  @IsOptional() @IsInt() departmentId?: number;
  @IsOptional() @IsInt() positionId?: number;
  @IsInt() workScheduleId: number;
  @IsDateString() hireDate: string;
  @IsOptional() @IsEmail() email?: string;
  @IsOptional() @IsString() phone?: string;
  @IsOptional() @IsString() address?: string;
  @IsOptional() @IsNumber() @Min(0) basicSalary?: number;
}
