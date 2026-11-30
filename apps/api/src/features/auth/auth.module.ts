import { Module } from '@nestjs/common';

import { AuthController } from './auth.controller';
import { DevController } from './dev.controller';
import { RestoreController } from './restore.controller';

@Module({ controllers: [AuthController, DevController, RestoreController] })
export class AuthModule {}
