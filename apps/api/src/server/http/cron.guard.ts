import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import type { Request } from 'express';

import { ApiError } from './api-error';
import { isAuthorizedCronRequest } from './cron-auth';

/**
 * 내부 배치(`/api/internal/jobs/*`) 가드. `Authorization: Bearer <CRON_SECRET>` 가 아니면 UNAUTHENTICATED.
 * 세션이 없는 호출이라 컨트롤러에 `@Public()` 과 함께 붙인다
 */
@Injectable()
export class CronGuard implements CanActivate {
  canActivate(ctx: ExecutionContext): boolean {
    const req = ctx.switchToHttp().getRequest<Request>();
    if (!isAuthorizedCronRequest(req.headers.authorization ?? null)) throw new ApiError('UNAUTHENTICATED');
    return true;
  }
}
