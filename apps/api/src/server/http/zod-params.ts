import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import type { ZodType, ZodTypeDef } from 'zod';

import { ApiError } from './api-error';

/** transform·default 가 있는 스키마도 받도록 입력 타입은 unknown */
type Schema<T> = ZodType<T, ZodTypeDef, unknown>;

/**
 * JSON 본문을 Zod 로 검증한다. 실패하면 ZodError → 필터가 VALIDATION_FAILED + flatten().
 * JSON 이 아니거나 본문이 비면 web `readJson` 과 같은 문구로 VALIDATION_FAILED
 */
export const ZodBody = <T>(schema: Schema<T>): ParameterDecorator => parseBody({ schema });

/** 쿼리를 Zod 로 검증한다. 같은 키가 여러 번 오면 web(`URLSearchParams` → `Object.fromEntries`)처럼 마지막 값 */
export const ZodQuery = <T>(schema: Schema<T>): ParameterDecorator => parseQuery({ schema });

/**
 * 스키마를 객체로 감싸 넘긴다. Zod 스키마에는 `transform` 메서드가 있어 그대로 넘기면
 * createParamDecorator 가 파이프로 보고 data 를 버린다
 */
interface SchemaData {
  schema: Schema<unknown>;
}

const parseBody = createParamDecorator(({ schema }: SchemaData, ctx: ExecutionContext) => {
  const req = ctx.switchToHttp().getRequest<Request>();
  if (!req.is('application/json') || req.headers['content-length'] === '0') throw invalidJsonError();
  return schema.parse(req.body);
});

const parseQuery = createParamDecorator(({ schema }: SchemaData, ctx: ExecutionContext) => {
  const req = ctx.switchToHttp().getRequest<Request>();
  return schema.parse(Object.fromEntries(new URL(req.originalUrl, 'http://x').searchParams));
});

/** web `define-route` readJson 과 같은 문구 */
export function invalidJsonError(details?: unknown): ApiError {
  return new ApiError('VALIDATION_FAILED', { message: '요청 본문이 올바른 JSON이 아니에요.', details });
}
