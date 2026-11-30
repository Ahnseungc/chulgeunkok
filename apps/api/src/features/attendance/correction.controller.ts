import type { PrismaClient } from '@chulgeunkok/db';
import {
  ApproveCorrectionBody,
  CorrectionListQuery,
  RejectCorrectionBody,
} from '@chulgeunkok/domain/attendance/schema';
import { Controller, Get, HttpCode, Inject, Param, Post } from '@nestjs/common';
import type { z } from 'zod';

import { DB } from '@/server/db.provider';
import { UserId } from '@/server/http/user-id.decorator';
import { ZodBody, ZodQuery } from '@/server/http/zod-params';

import {
  approveCorrectionRequest,
  cancelCorrectionRequest,
  listStoreCorrections,
  rejectCorrectionRequest,
} from './server/correction-service';

/** 정정 요청 승인·반려·취소와 매장 목록 */
@Controller()
export class CorrectionController {
  constructor(@Inject(DB) private readonly db: PrismaClient) {}

  /** GET /api/v1/stores/:storeId/correction-requests — 관리자 (docs/specs/attendance/README.md §9) */
  @Get('api/v1/stores/:storeId/correction-requests')
  async list(
    @UserId() userId: string,
    @Param('storeId') storeId: string,
    @ZodQuery(CorrectionListQuery) query: z.infer<typeof CorrectionListQuery>,
  ) {
    return { requests: await listStoreCorrections(this.db, { storeId, actorUserId: userId, status: query.status }) };
  }

  /** POST /api/v1/correction-requests/:requestId/approve — docs/specs/attendance/README.md §7.3 */
  @Post('api/v1/correction-requests/:requestId/approve')
  @HttpCode(200)
  approve(
    @UserId() userId: string,
    @Param('requestId') requestId: string,
    @ZodBody(ApproveCorrectionBody) body: z.infer<typeof ApproveCorrectionBody>,
  ) {
    return approveCorrectionRequest(this.db, { requestId, actorUserId: userId, override: body, now: new Date() });
  }

  /** POST /api/v1/correction-requests/:requestId/reject — 반려 사유 필수 (docs/specs/attendance/README.md §7.3) */
  @Post('api/v1/correction-requests/:requestId/reject')
  @HttpCode(200)
  reject(
    @UserId() userId: string,
    @Param('requestId') requestId: string,
    @ZodBody(RejectCorrectionBody) body: z.infer<typeof RejectCorrectionBody>,
  ) {
    return rejectCorrectionRequest(this.db, {
      requestId,
      actorUserId: userId,
      decisionNote: body.decisionNote,
      now: new Date(),
    });
  }

  /** POST /api/v1/correction-requests/:requestId/cancel — 요청한 직원 본인 (docs/specs/attendance/README.md §7.1) */
  @Post('api/v1/correction-requests/:requestId/cancel')
  @HttpCode(200)
  cancel(@UserId() userId: string, @Param('requestId') requestId: string) {
    return cancelCorrectionRequest(this.db, { requestId, actorUserId: userId, now: new Date() });
  }
}
