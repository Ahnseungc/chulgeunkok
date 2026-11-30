import { Module } from '@nestjs/common';

import { PayslipController } from './payslip.controller';

@Module({ controllers: [PayslipController] })
export class PayslipModule {}
