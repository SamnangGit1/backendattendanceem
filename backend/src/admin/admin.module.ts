import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AdminController, EmployeeSelfController } from './admin.controller';
import { AdminService } from './admin.service';
@Module({ imports: [AuthModule], controllers: [AdminController, EmployeeSelfController], providers: [AdminService] }) export class AdminModule {}
