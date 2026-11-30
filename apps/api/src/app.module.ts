import { Module } from '@nestjs/common';

import { dbProvider } from '@/server/db.provider';

/** 도메인 컨트롤러는 Task 3~8 에서 붙는다 */
@Module({
  providers: [dbProvider],
  exports: [dbProvider],
})
export class AppModule {}
