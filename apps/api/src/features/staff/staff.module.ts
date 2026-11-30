import { Module } from '@nestjs/common';

import { InvitationController } from './invitation.controller';
import { StaffController } from './staff.controller';

@Module({ controllers: [StaffController, InvitationController] })
export class StaffModule {}
