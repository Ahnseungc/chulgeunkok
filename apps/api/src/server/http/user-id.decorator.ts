import { createParamDecorator, type ExecutionContext } from '@nestjs/common';

import { ApiError } from './api-error';
import type { SessionRequest } from './session.guard';

/** `SessionGuard` 가 채운 세션 사용자 id. `@Public()` 라우트처럼 세션이 없으면 UNAUTHENTICATED */
export const UserId = (): ParameterDecorator => readUserId();

const readUserId = createParamDecorator((_data: unknown, ctx: ExecutionContext): string => {
  const { userId } = ctx.switchToHttp().getRequest<SessionRequest>();
  if (!userId) throw new ApiError('UNAUTHENTICATED');
  return userId;
});
