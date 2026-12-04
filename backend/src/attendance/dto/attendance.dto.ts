import { IsDateString, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
export class ScanDto {
  @IsString() deviceCode: string;
  @IsString() credentialRef: string;
  @IsOptional() @IsDateString() deviceTimestamp?: string;
  @IsOptional() @IsInt() @Min(0) @Max(100) matchScore?: number;
  @IsOptional() @IsString() appVersion?: string;
}
export class AttendanceCorrectionDto {
  @IsString() reason: string;
  @IsOptional() @IsDateString() morningIn?: string | null;
  @IsOptional() @IsDateString() morningOut?: string | null;
  @IsOptional() @IsDateString() afternoonIn?: string | null;
  @IsOptional() @IsDateString() afternoonOut?: string | null;
}
