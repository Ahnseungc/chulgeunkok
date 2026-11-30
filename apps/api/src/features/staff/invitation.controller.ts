import type { PrismaClient } from '@chulgeunkok/db';
import {
  AcceptInvitationBody,
  CreateInvitationBody,
  InvitationListQuery,
  InvitationToken,
} from '@chulgeunkok/domain/staff/schema';
import { Controller, Delete, Get, HttpCode, Inject, Param, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import type { z } from 'zod';

import { setDeviceCookie } from '@/features/auth/server/device-cookie';
import { findSessionUserId } from '@/server/auth/session';
import { DB } from '@/server/db.provider';
import { getAppOrigin } from '@/server/env';
import { ApiError, notImplemented } from '@/server/http/api-error';
import { Public } from '@/server/http/public.decorator';
import { UserId } from '@/server/http/user-id.decorator';
import { ZodBody, ZodQuery } from '@/server/http/zod-params';

import { acceptInvitation, createInvitation, getInvitationInfo } from './server/invitation-service';

const parseToken = (raw: string): string => {
  const token = InvitationToken.safeParse(raw);
  if (!token.success) throw new ApiError('INVITATION_INVALID');
  return token.data;
};

@Controller()
export class InvitationController {
  constructor(@Inject(DB) private readonly db: PrismaClient) {}

  /** POST /api/v1/stores/:storeId/invitations — docs/specs/staff/README.md §3.1 */
  @Post('api/v1/stores/:storeId/invitations')
  @HttpCode(200)
  create(
    @UserId() userId: string,
    @Param('storeId') storeId: string,
    @ZodBody(CreateInvitationBody) body: z.infer<typeof CreateInvitationBody>,
  ) {
    return createInvitation(this.db, { storeId, actorUserId: userId, body, origin: getAppOrigin(), now: new Date() });
  }

  /** GET /api/v1/stores/:storeId/invitations — docs/specs/staff/README.md §6 */
  @Get('api/v1/stores/:storeId/invitations')
  list(@ZodQuery(InvitationListQuery) _query: z.infer<typeof InvitationListQuery>) {
    return notImplemented();
  }

  /** DELETE /api/v1/stores/:storeId/invitations/:invitationId — docs/specs/staff/README.md §3.3 */
  @Delete('api/v1/stores/:storeId/invitations/:invitationId')
  remove() {
    return notImplemented();
  }

  /** GET /api/v1/invitations/:token (공개) — docs/specs/staff/README.md §3.2 */
  @Public()
  @Get('api/v1/invitations/:token')
  async info(@Req() req: Request, @Param('token') rawToken: string) {
    return getInvitationInfo(this.db, {
      token: parseToken(rawToken),
      sessionUserId: await findSessionUserId(req, this.db),
      now: new Date(),
    });
  }

  /**
   * POST /api/v1/invitations/:token/accept (공개) — docs/specs/staff/README.md §3.3
   * 새 기기면 HttpOnly 기기 쿠키를 심는다. 토큰 원문은 응답 본문에 넣지 않는다 (auth §6)
   */
  @Public()
  @Post('api/v1/invitations/:token/accept')
  @HttpCode(200)
  async accept(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Param('token') rawToken: string,
    @ZodBody(AcceptInvitationBody) body: z.infer<typeof AcceptInvitationBody>,
  ) {
    const token = parseToken(rawToken);
    const { deviceToken, ...result } = await acceptInvitation(this.db, {
      token,
      sessionUserId: await findSessionUserId(req, this.db),
      name: body.name,
      userAgent: req.headers['user-agent'] ?? null,
      now: new Date(),
    });
    if (deviceToken) setDeviceCookie(res, deviceToken);
    return result;
  }
}
