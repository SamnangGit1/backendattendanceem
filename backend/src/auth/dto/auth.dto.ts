import { IsBoolean, IsEmail, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
export class LoginDto {
  @IsString() username: string;
  @IsString() @MinLength(8) password: string;
  @IsOptional() @IsBoolean() rememberMe?: boolean;
}
export class CreateUserDto {
  @IsString() username: string;
  @IsOptional() @IsEmail() email?: string;
  @IsString() @MinLength(8) password: string;
}
export class UpdateAccountDto {
  @IsString() @MinLength(8) currentPassword: string;
  @IsOptional() @IsString() @MinLength(3) @MaxLength(50) username?: string;
  @IsOptional() @IsString() @MinLength(8) newPassword?: string;
}
export class AdminUpdateUserDto {
  @IsOptional() @IsString() @MinLength(3) @MaxLength(50) username?: string;
  @IsOptional() @IsString() @MinLength(8) newPassword?: string;
}
