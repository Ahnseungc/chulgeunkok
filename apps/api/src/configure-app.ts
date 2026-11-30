import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';

const JSON_BODY_LIMIT = '1mb';

/** main.ts 와 테스트 앱이 같은 HTTP 설정을 쓰도록 한곳에 둔다 */
export function configureApp(app: NestExpressApplication): void {
  app.use(cookieParser());
  app.useBodyParser('json', { limit: JSON_BODY_LIMIT });
}
