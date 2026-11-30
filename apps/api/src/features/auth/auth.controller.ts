import type { VerifyOtpResultDto } from '@chulgeunkok/domain/auth/model/me-types';
import {
  RedeemHandoffBody,
  SendOtpBody,
  UpdateMeBody,
  VerifyOtpBody,
} from '@chulgeunkok/domain/auth/schema';
import { RegisterPushTokenBody } from '@chulgeunkok/domain/push/schema';
import { Controller, Get, HttpCode, Inject, Patch, Post, Req, Res } from '@nestjs/common';
import type { PrismaClient } from '@chulgeunkok/db';
import type { Request, Response } from 'express';
import type { z } from 'zod';

import { createHandoffCode, redeemHandoffCode } from '@/features/auth/server/handoff-service';
import { getMe, updateMyName } from '@/features/auth/server/me-service';
import { sendOtp, verifyOtp } from '@/features/auth/server/otp-service';
import { registerPushToken } from '@/features/push/server/push-token-service';
import { getSessionUserId } from '@/server/auth/session';
import { DB } from '@/server/db.provider';
import { ApiError } from '@/server/http/api-error';
import { Public } from '@/server/http/public.decorator';
import { UserId } from '@/server/http/user-id.decorator';
import { ZodBody } from '@/server/http/zod-params';
import { getSmsSender } from '@/server/integrations/sms';

import { clearDeviceCookie, setDeviceCookie } from './server/device-cookie';
import { DEVICE_COOKIE, revokeDeviceToken } from './server/device';

@Controller()
export class AuthController {
  constructor(@Inject(DB) private readonly db: PrismaClient) {}

  /** POST /api/v1/auth/otp/send (공개) — docs/specs/auth/README.md §4 */
  @Public()
  @Post('api/v1/auth/otp/send')
  @HttpCode(200)
  sendOtp(@ZodBody(SendOtpBody) body: z.infer<typeof SendOtpBody>) {
    return sendOtp(this.db, { phone: body.phone, now: new Date(), sender: getSmsSender() });
  }

  /**
   * POST /api/v1/auth/otp/verify (공개) — 성공 시 기기 쿠키. docs/specs/auth/README.md §4
   * `attach`면 세션이 있어야 하고, 기기를 새로 만들지 않고 번호만 붙인다 (§4.2)
   */
  @Public()
  @Post('api/v1/auth/otp/verify')
  @HttpCode(200)
  async verifyOtp(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @ZodBody(VerifyOtpBody) body: z.infer<typeof VerifyOtpBody>,
  ): Promise<VerifyOtpResultDto> {
    const { deviceToken, needsName } = await verifyOtp(this.db, {
      phone: body.phone,
      code: body.code,
      userAgent: req.headers['user-agent'] ?? null,
      now: new Date(),
      attachToUserId: body.attach ? await getSessionUserId(req, this.db) : null,
    });
    if (deviceToken) setDeviceCookie(res, deviceToken);
    return { needsName };
  }

  /** POST /api/v1/auth/logout (공개) — 이 기기만 폐기. docs/specs/auth/README.md §8 */
  @Public()
  @Post('api/v1/auth/logout')
  @HttpCode(200)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const token = (req.cookies as Record<string, string | undefined> | undefined)?.[DEVICE_COOKIE];
    if (token) await revokeDeviceToken(this.db, { token, now: new Date() });
    clearDeviceCookie(res);
    return { ok: true };
  }

  /** POST /api/v1/auth/handoff — 로그인된 기기에서 1회용 교환 코드 발급 (docs/specs/auth/README.md §6.2) */
  @Post('api/v1/auth/handoff')
  @HttpCode(200)
  handoff(@UserId() userId: string) {
    return createHandoffCode(this.db, { userId, now: new Date() });
  }

  /**
   * POST /api/v1/auth/handoff/redeem (공개) — 앱 네이티브 전용. 새 기기 토큰을 본문으로 돌려준다.
   * 앱은 이 토큰을 SecureStore에만 두고 Bearer로 쓴다 (docs/specs/auth/README.md §6.2)
   */
  @Public()
  @Post('api/v1/auth/handoff/redeem')
  @HttpCode(200)
  async redeem(@Req() req: Request, @ZodBody(RedeemHandoffBody) body: z.infer<typeof RedeemHandoffBody>) {
    const { deviceToken } = await redeemHandoffCode(this.db, {
      code: body.code,
      userAgent: req.headers['user-agent'] ?? null,
      now: new Date(),
    });
    return { deviceToken };
  }

  /** GET /api/v1/me — docs/specs/auth/README.md §8 */
  @Get('api/v1/me')
  me(@UserId() userId: string) {
    return getMe(this.db, userId);
  }

  /** PATCH /api/v1/me — docs/specs/auth/README.md §8 */
  @Patch('api/v1/me')
  updateMe(@UserId() userId: string, @ZodBody(UpdateMeBody) body: z.infer<typeof UpdateMeBody>) {
    return updateMyName(this.db, { userId, name: body.name });
  }

  /**
   * POST /api/v1/push-tokens — 기기 푸시 토큰 등록 (docs/specs/payslip/README.md §6·§7)
   * 기기 id가 필요해 세션 대신 `Authorization: Bearer` 기기 토큰 원문을 직접 읽는다.
   */
  @Public()
  @Post('api/v1/push-tokens')
  @HttpCode(200)
  async registerPushToken(
    @Req() req: Request,
    @ZodBody(RegisterPushTokenBody) body: z.infer<typeof RegisterPushTokenBody>,
  ) {
    const [scheme, deviceToken] = req.headers.authorization?.split(' ') ?? [];
    if (scheme !== 'Bearer' || !deviceToken) throw new ApiError('UNAUTHENTICATED');
    await registerPushToken(this.db, { deviceToken, ...body });
    return { ok: true };
  }
}
