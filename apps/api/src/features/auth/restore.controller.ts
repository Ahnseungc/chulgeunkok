import type { PrismaClient } from '@chulgeunkok/db';
import { RedeemHandoffBody } from '@chulgeunkok/domain/auth/schema';
import { Controller, Get, Inject, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';

import { redeemHandoffCode, safeRestorePath } from '@/features/auth/server/handoff-service';
import { DB } from '@/server/db.provider';
import { getAppOrigin } from '@/server/env';
import { Public } from '@/server/http/public.decorator';

import { setDeviceCookie } from './server/device-cookie';

const REDIRECT_TEMPORARY = 307;

@Controller()
export class RestoreController {
  constructor(@Inject(DB) private readonly db: PrismaClient) {}

  /**
   * GET /auth/restore?code=&next= — 앱이 WebView를 열 때 기기 세션 쿠키를 심고 화면으로 보낸다 (docs/specs/auth/README.md §6.2).
   * 코드가 틀려도 화면은 연다 (그 화면이 미등록 안내를 보여 준다).
   * 리다이렉트 기준은 요청 Host 가 아니라 APP_ORIGIN (설계 §6.3.1)
   */
  @Public()
  @Get('auth/restore')
  async restore(
    @Req() req: Request,
    @Res() res: Response,
    @Query('code') code: unknown,
    @Query('next') next: unknown,
  ): Promise<void> {
    const target = `${getAppOrigin()}${safeRestorePath(typeof next === 'string' ? next : null)}`;
    const parsed = RedeemHandoffBody.safeParse({ code: typeof code === 'string' ? code : null });
    if (parsed.success) await this.tryRestoreCookie(req, res, parsed.data.code);
    res.redirect(REDIRECT_TEMPORARY, target);
  }

  private async tryRestoreCookie(req: Request, res: Response, code: string): Promise<void> {
    try {
      const { deviceToken } = await redeemHandoffCode(this.db, {
        code,
        userAgent: req.headers['user-agent'] ?? null,
        now: new Date(),
      });
      setDeviceCookie(res, deviceToken);
    } catch (error) {
      console.warn('[auth] 웹뷰 세션 복원 실패', error instanceof Error ? error.message : error);
    }
  }
}
