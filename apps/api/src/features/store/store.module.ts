import { Module } from '@nestjs/common';

import { QrController } from './qr.controller';
import { StoreController } from './store.controller';

@Module({ controllers: [StoreController, QrController] })
export class StoreModule {}
