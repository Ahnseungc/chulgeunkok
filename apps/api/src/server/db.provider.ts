import { createDbClient } from '@chulgeunkok/db';
import { Global, Module, type Provider } from '@nestjs/common';

/** PrismaClient 주입 토큰. 컨트롤러는 `@Inject(DB) db: PrismaClient` 로 받아 서비스 `(db, input)` 에 넘긴다 */
export const DB: unique symbol = Symbol('DB');

/** 프로세스당 1개. 테스트는 `createTestApp` 이 PGlite 로 바꿔 끼운다 */
export const dbProvider: Provider = { provide: DB, useFactory: () => createDbClient() };

/** 도메인 모듈 어디서나 `@Inject(DB)` 하도록 전역 모듈로 둔다 */
@Global()
@Module({ providers: [dbProvider], exports: [DB] })
export class DbModule {}
