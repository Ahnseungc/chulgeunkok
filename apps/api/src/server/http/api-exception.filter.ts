import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException, NotFoundException } from '@nestjs/common';
import type { Response } from 'express';
import { ZodError } from 'zod';

import { ApiError, type ApiErrorBody } from './api-error';

const SERVER_ERROR_MIN_STATUS = 500;

/**
 * 전역 예외 필터. Next 시절 `toErrorResponse` 와 같은 바디 `{ error: { code, message, details } }`.
 * 없는 경로·틀린 메서드(Nest NotFoundException)는 NOT_FOUND JSON 404, 그 밖의 Nest 4xx 예외는 VALIDATION_FAILED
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

/** 예외 → 응답할 ApiError */
function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  if (error instanceof ZodError) return new ApiError('VALIDATION_FAILED', { details: error.flatten() });
  if (error instanceof NotFoundException) return new ApiError('NOT_FOUND');
  if (error instanceof HttpException && error.getStatus() < SERVER_ERROR_MIN_STATUS) {
    return new ApiError('VALIDATION_FAILED');
  }
  // ponytail: 관측 도구(Sentry 등) 연결 전까지 서버 로그로만 남긴다
  console.error('[api] unhandled error', error);
  return new ApiError('INTERNAL');
}
