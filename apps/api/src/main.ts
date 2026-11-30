import 'reflect-metadata';

import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';

import { AppModule } from '@/app.module';
import { configureApp } from '@/configure-app';
import { getAppOrigin } from '@/server/env';

const DEFAULT_PORT = 3021;

async function bootstrap(): Promise<void> {
  // production 에서 APP_ORIGIN 이 없으면 여기서 기동을 멈춘다
  getAppOrigin();
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bodyParser: false });
  // 프록시(web) 뒤라 Host·X-Forwarded-* 를 믿지 않는다
  app.set('trust proxy', false);
  configureApp(app);
  const port = Number(process.env.PORT ?? DEFAULT_PORT);
  await app.listen(port);
  console.log(`[api] NODE_ENV=${process.env.NODE_ENV ?? ''} port=${port}`);
}

void bootstrap();
