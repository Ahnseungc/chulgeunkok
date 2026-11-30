import type { DbClient } from '@chulgeunkok/db';
import { type CanActivate, type ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';

import { getSessionUserId } from '@/server/auth/session';
import { DB } from '@/server/db.provider';

import { IS_PUBLIC_KEY } from './public.decorator';

/** 세션 확인을 마친 요청. `@UserId()` 가 읽는다 */
export interface SessionRequest extends Request {
  userId?: string;
}

/**
 * 전역 가드(AppModule APP_GUARD). `@Public()` 이 아니면 기기 토큰 세션을 요구하고 `req.userId` 를 채운다.
 * 세션이 없으면 getSessionUserId 가 ApiError('UNAUTHENTICATED') 를 던진다
 */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(DB) private readonly db: DbClient,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [ctx.getHandler(), ctx.getClass()]);
    if (isPublic) return true;
    const req = ctx.switchToHttp().getRequest<SessionRequest>();
    req.userId = await getSessionUserId(req, this.db);
    return true;
  }
}
