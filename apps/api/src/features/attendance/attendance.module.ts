import { Module } from '@nestjs/common';

import { AttendanceController } from './attendance.controller';
import { AttendancesController } from './attendances.controller';
import { CorrectionController } from './correction.controller';

@Module({ controllers: [AttendanceController, AttendancesController, CorrectionController] })
export class AttendanceModule {}
