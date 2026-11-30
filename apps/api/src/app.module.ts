import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';

import { AttendanceModule } from '@/features/attendance/attendance.module';
import { AuthModule } from '@/features/auth/auth.module';
import { LaborModule } from '@/features/labor/labor.module';
import { PayrollModule } from '@/features/payroll/payroll.module';
import { PayslipModule } from '@/features/payslip/payslip.module';
import { StaffModule } from '@/features/staff/staff.module';
import { StoreModule } from '@/features/store/store.module';
import { JobsModule } from '@/jobs/jobs.module';
import { DbModule } from '@/server/db.provider';
import { SessionGuard } from '@/server/http/session.guard';

/** 도메인 모듈 모음 */
@Module({
  imports: [
    DbModule,
    AuthModule,
    StoreModule,
    StaffModule,
    AttendanceModule,
    LaborModule,
    PayrollModule,
    PayslipModule,
    JobsModule,
  ],
  providers: [{ provide: APP_GUARD, useClass: SessionGuard }],
})
export class AppModule {}
