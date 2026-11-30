import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import type { NextFunction, Request, Response } from 'express';

import { ApiExceptionFilter, isBodyParserError, toApiError } from '@/server/http/api-exception.filter';

const JSON_BODY_LIMIT = '1mb';

/**
 * main.ts 와 테스트 앱이 같은 HTTP 설정을 쓰도록 한곳에 둔다. `NestFactory.create(..., { bodyParser: false })` 와 함께 쓴다.
 * 세션 가드는 AppModule 의 APP_GUARD
 */
export function configureApp(app: NestExpressApplication): void {
  // Express 기본 ETag·304 는 Next 에 없던 동작이라 끈다
  app.set('etag', false);
  app.disable('x-powered-by');
  app.use(cookieParser());
  app.useBodyParser('json', { limit: JSON_BODY_LIMIT });
  app.use(convertBodyParserError);
  app.useGlobalFilters(new ApiExceptionFilter());
}

/**
 * Nest 는 깨진 JSON(SyntaxError, status 400)을 필터에 넘기기 전에 BadRequestException 으로 바꿔
 * body-parser `type` 이 사라진다(charset·encoding 오류 등 4xx 는 필터가 HttpException 으로 받는다). 파서 바로 뒤에서 ApiError 로 먼저 바꿔 필터가 같은 바디로 응답하게 한다
 */
function convertBodyParserError(error: unknown, _req: Request, _res: Response, next: NextFunction): void {
  next(isBodyParserError(error) ? toApiError(error) : error);
}
