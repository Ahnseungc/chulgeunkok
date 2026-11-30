import type { PrismaClient } from '@chulgeunkok/db';
import { createTestDb } from '@chulgeunkok/db/testing';
import type { INestApplication, ModuleMetadata } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import supertest from 'supertest';

import { AppModule } from '@/app.module';
import { configureApp } from '@/configure-app';
import { DEVICE_COOKIE, registerDevice } from '@/features/auth/server/device';
import { DB } from '@/server/db.provider';

export interface TestAppOptions {
  /** AppModule 에 더 붙일 모듈 */
  imports?: ModuleMetadata['imports'];
  /** 테스트에서만 쓰는 컨트롤러 (AppModule 에는 넣지 않는다) */
  controllers?: ModuleMetadata['controllers'];
}

export interface TestApp {
  app: INestApplication;
  db: PrismaClient;
  request: () => supertest.Agent;
  /** 그 사용자의 기기를 등록하고 `ck_device=<token>` 을 돌려준다. User 행은 호출 전에 만들어 둔다 */
  cookieFor: (userId: string) => Promise<string>;
  close: () => Promise<void>;
}

/** 실제 HTTP 계층(가드·필터·body 파서)을 그대로 쓰고 DB 만 인메모리 PGlite 로 바꾼 Nest 앱 */
export async function createTestApp(options: TestAppOptions = {}): Promise<TestApp> {
  const testDb = await createTestDb();
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule, ...(options.imports ?? [])],
    controllers: options.controllers ?? [],
  })
    .overrideProvider(DB)
    .useValue(testDb.db)
    .compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({ bodyParser: false, logger: false });
  configureApp(app);
  await app.init();

  return {
    app,
    db: testDb.db,
    request: () => supertest.agent(app.getHttpServer()),
    cookieFor: async (userId) => {
      const token = await registerDevice(testDb.db, { userId, userAgent: null });
      return `${DEVICE_COOKIE}=${token}`;
    },
    close: async () => {
      await app.close();
      await testDb.close();
    },
  };
}
