import { type ArgumentsHost, Catch, type ExceptionFilter, NotFoundException } from '@nestjs/common';
import type { Response } from 'express';
import { ZodError } from 'zod';

import { ApiError, type ApiErrorBody } from './api-error';
import { invalidJsonError } from './zod-params';

/** body-parser(express.json) 가 붙이는 오류 종류. 깨진 JSON·1MB 초과 */
const BODY_PARSER_ERROR_TYPES = new Set(['entity.parse.failed', 'entity.too.large']);

/**
 * 전역 예외 필터. web `define-route` toErrorResponse 와 같은 바디 `{ error: { code, message, details } }`.
 * 없는 경로·틀린 메서드(Nest NotFoundException)는 NOT_FOUND JSON 404
 */
@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const apiError = toApiError(exception);
    const body: ApiErrorBody = {
      error: { code: apiError.code, message: apiError.message, details: apiError.details },
    };
    host.switchToHttp().getResponse<Response>().status(apiError.status).json(body);
  }
}

/** 예외 → 응답할 ApiError. 이 필터와 configureApp 의 body-parser 오류 변환이 같이 쓴다 */
export function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  if (error instanceof ZodError) return new ApiError('VALIDATION_FAILED', { details: error.flatten() });
  if (error instanceof NotFoundException) return new ApiError('NOT_FOUND');
  if (isBodyParserError(error)) return invalidJsonError(error.message);
  // ponytail: 관측 도구(Sentry 등) 연결 전까지 서버 로그로만 남긴다
  console.error('[api] unhandled error', error);
  return new ApiError('INTERNAL');
}

export function isBodyParserError(error: unknown): error is Error & { type: string } {
  return error instanceof Error && BODY_PARSER_ERROR_TYPES.has(String((error as { type?: unknown }).type));
}
