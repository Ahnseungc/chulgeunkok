import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException, NotFoundException } from '@nestjs/common';
import type { Response } from 'express';
import { ZodError } from 'zod';

import { ApiError, type ApiErrorBody } from './api-error';
import { invalidJsonError } from './zod-params';

const CLIENT_ERROR_MIN_STATUS = 400;
const SERVER_ERROR_MIN_STATUS = 500;

/**
 * 전역 예외 필터. Next 시절 `toErrorResponse` 와 같은 바디 `{ error: { code, message, details } }`.
 * 없는 경로·틀린 메서드(Nest NotFoundException)는 NOT_FOUND JSON 404, 그 밖의 4xx(본문 읽기 실패 등)는 VALIDATION_FAILED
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
  if (error instanceof HttpException && error.getStatus() < SERVER_ERROR_MIN_STATUS) {
    return new ApiError('VALIDATION_FAILED');
  }
  // ponytail: 관측 도구(Sentry 등) 연결 전까지 서버 로그로만 남긴다
  console.error('[api] unhandled error', error);
  return new ApiError('INTERNAL');
}

/**
 * body-parser(express.json) 오류. 깨진 JSON·1MB 초과·지원하지 않는 charset/encoding·압축 해제 실패 등
 * http-errors 가 4xx `status` 로 던지는 것. web 은 본문을 못 읽으면 모두 VALIDATION_FAILED 로 처리했다
 */
export function isBodyParserError(error: unknown): error is Error & { status: number } {
  if (!(error instanceof Error)) return false;
  const { status } = error as { status?: unknown };
  return typeof status === 'number' && status >= CLIENT_ERROR_MIN_STATUS && status < SERVER_ERROR_MIN_STATUS;
}
