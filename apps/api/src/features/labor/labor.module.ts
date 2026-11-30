import { Module } from '@nestjs/common';

import { LaborController } from './labor.controller';

@Module({ controllers: [LaborController] })
export class LaborModule {}
