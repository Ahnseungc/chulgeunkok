import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import type { NextFunction, Request, Response } from 'express';

import { ApiExceptionFilter } from '@/server/http/api-exception.filter';
import { invalidJsonError } from '@/server/http/zod-params';

const JSON_BODY_LIMIT = '1mb';
const CLIENT_ERROR_MIN_STATUS = 400;
const SERVER_ERROR_MIN_STATUS = 500;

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
 * body-parser(express.json) 바로 뒤에서만 돈다. 깨진 JSON·1MB 초과·지원하지 않는 charset/encoding·압축 해제 실패 등
 * http-errors 가 4xx `status` 로 던지는 오류를 ApiError(VALIDATION_FAILED) 로 먼저 바꿔 필터가 같은 바디로 응답하게 한다.
 * Nest 가 SyntaxError 를 BadRequestException 으로 바꿔 body-parser `type` 이 사라지므로 필터에서는 구분할 수 없다.
 * 필터에는 서드파티 Error 도 오기 때문에 status 판별은 여기서만 한다
 */
function convertBodyParserError(error: unknown, _req: Request, _res: Response, next: NextFunction): void {
  next(isBodyParserError(error) ? invalidJsonError(error.message) : error);
}

function isBodyParserError(error: unknown): error is Error & { status: number } {
  if (!(error instanceof Error)) return false;
  const { status } = error as { status?: unknown };
  return typeof status === 'number' && status >= CLIENT_ERROR_MIN_STATUS && status < SERVER_ERROR_MIN_STATUS;
}
