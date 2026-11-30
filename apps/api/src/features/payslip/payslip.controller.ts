import type { PrismaClient } from '@chulgeunkok/db';
import {
  AddPayslipLineBody,
  MyPayslipsQuery,
  PayslipListQuery,
  SendPayslipsBody,
  UpdatePayslipBody,
  UpdatePayslipLineBody,
} from '@chulgeunkok/domain/payslip/schema';
import { Controller, Delete, Get, HttpCode, Inject, Param, Patch, Post, Put } from '@nestjs/common';
import type { z } from 'zod';

import { DB } from '@/server/db.provider';
import { UserId } from '@/server/http/user-id.decorator';
import { ZodBody, ZodQuery } from '@/server/http/zod-params';

import { addPayslipLine, deletePayslipLine, updatePayslip, upsertPayslipLine } from './server/payslip-edit-service';
import { getPayslip, listMyPayslips, listStorePayslips, markPayslipViewed } from './server/payslip-query-service';
import { sendPayslip, sendPayslips } from './server/payslip-send-service';

@Controller()
export class PayslipController {
  constructor(@Inject(DB) private readonly db: PrismaClient) {}

  /** GET /api/v1/payslips/:payslipId — Owner·PAYROLL_READ, 본인은 보낸 것만 (docs/specs/payslip/README.md §7) */
  @Get('api/v1/payslips/:payslipId')
  detail(@UserId() userId: string, @Param('payslipId') payslipId: string) {
    return getPayslip(this.db, { payslipId, actorUserId: userId });
  }

  /** PATCH /api/v1/payslips/:payslipId — 지급일·정정 사유·공제 방식 (docs/specs/payslip/README.md §3.3·§7) */
  @Patch('api/v1/payslips/:payslipId')
  update(
    @UserId() userId: string,
    @Param('payslipId') payslipId: string,
    @ZodBody(UpdatePayslipBody) body: z.infer<typeof UpdatePayslipBody>,
  ) {
    return updatePayslip(this.db, { payslipId, actorUserId: userId, body });
  }

  /** POST /api/v1/payslips/:payslipId/lines — CUSTOM 줄 추가 (docs/specs/payslip/README.md §4.2·§7) */
  @Post('api/v1/payslips/:payslipId/lines')
  @HttpCode(200)
  addLine(
    @UserId() userId: string,
    @Param('payslipId') payslipId: string,
    @ZodBody(AddPayslipLineBody) body: z.infer<typeof AddPayslipLineBody>,
  ) {
    return addPayslipLine(this.db, { payslipId, actorUserId: userId, body });
  }

  /** PUT /api/v1/payslips/:payslipId/lines/:lineId — 금액 수정, 계산값과 다르면 사유 필수 (docs/specs/payslip/README.md §4.2·§7) */
  @Put('api/v1/payslips/:payslipId/lines/:lineId')
  updateLine(
    @UserId() userId: string,
    @Param('payslipId') payslipId: string,
    @Param('lineId') lineId: string,
    @ZodBody(UpdatePayslipLineBody) body: z.infer<typeof UpdatePayslipLineBody>,
  ) {
    return upsertPayslipLine(this.db, { payslipId, lineId, actorUserId: userId, body });
  }

  /** DELETE /api/v1/payslips/:payslipId/lines/:lineId — CUSTOM 줄만 (docs/specs/payslip/README.md §7) */
  @Delete('api/v1/payslips/:payslipId/lines/:lineId')
  deleteLine(@UserId() userId: string, @Param('payslipId') payslipId: string, @Param('lineId') lineId: string) {
    return deletePayslipLine(this.db, { payslipId, lineId, actorUserId: userId });
  }

  /** POST /api/v1/payslips/:payslipId/send — 단건 보내기 (docs/specs/payslip/README.md §4.2·§6·§7) */
  @Post('api/v1/payslips/:payslipId/send')
  @HttpCode(200)
  send(@UserId() userId: string, @Param('payslipId') payslipId: string) {
    return sendPayslip(this.db, { payslipId, actorUserId: userId, now: new Date() });
  }

  /** POST /api/v1/payslips/:payslipId/view — 본인 첫 열람 기록, INACTIVE 포함 (docs/specs/payslip/README.md §5.3·§7) */
  @Post('api/v1/payslips/:payslipId/view')
  @HttpCode(200)
  async view(@UserId() userId: string, @Param('payslipId') payslipId: string) {
    await markPayslipViewed(this.db, { payslipId, userId, now: new Date() });
    return { ok: true };
  }

  /** GET /api/v1/stores/:storeId/payslips — 끝난 기간이면 동기화 후 목록 (docs/specs/payslip/README.md §4.3·§7) */
  @Get('api/v1/stores/:storeId/payslips')
  storeList(
    @UserId() userId: string,
    @Param('storeId') storeId: string,
    @ZodQuery(PayslipListQuery) query: z.infer<typeof PayslipListQuery>,
  ) {
    return listStorePayslips(this.db, { storeId, actorUserId: userId, periodStart: query.periodStart, now: new Date() });
  }

  /** POST /api/v1/stores/:storeId/payslips/send — 일괄 보내기 (docs/specs/payslip/README.md §4.2·§6·§7) */
  @Post('api/v1/stores/:storeId/payslips/send')
  @HttpCode(200)
  sendMany(
    @UserId() userId: string,
    @Param('storeId') storeId: string,
    @ZodBody(SendPayslipsBody) body: z.infer<typeof SendPayslipsBody>,
  ) {
    return sendPayslips(this.db, { storeId, payslipIds: body.payslipIds, actorUserId: userId, now: new Date() });
  }

  /** GET /api/v1/attendance/me/payslips — 본인 보낸 명세서 목록 (docs/specs/payslip/README.md §5.3·§7) */
  @Get('api/v1/attendance/me/payslips')
  async myList(@UserId() userId: string, @ZodQuery(MyPayslipsQuery) query: z.infer<typeof MyPayslipsQuery>) {
    return { items: await listMyPayslips(this.db, { userId, storeId: query.storeId }) };
  }
}
