import type { PrismaClient } from '@chulgeunkok/db';
import { MyAttendanceQuery, PunchBody, PunchPreviewQuery } from '@chulgeunkok/domain/attendance/schema';
import { IdempotencyKey, StoreIdQuery } from '@chulgeunkok/domain/common/schema';
import { Controller, Get, Headers, HttpCode, Inject, Post } from '@nestjs/common';
import type { z } from 'zod';

import { DB } from '@/server/db.provider';
import { ApiError } from '@/server/http/api-error';
import { UserId } from '@/server/http/user-id.decorator';
import { ZodBody, ZodQuery } from '@/server/http/zod-params';

import { endBreak, startBreak } from './server/break-service';
import { getMyAttendances } from './server/my-attendance-service';
import { getCurrentAttendance, getPunchPreview, punch } from './server/punch-service';

/** 직원 본인의 출퇴근·휴게·내 기록. `attendance/me/payroll`·`payslips` 는 다른 컨트롤러 */
@Controller()
export class AttendanceController {
  constructor(@Inject(DB) private readonly db: PrismaClient) {}

  /** GET /api/v1/attendance/punch-preview — docs/specs/attendance/README.md §3.2 */
  @Get('api/v1/attendance/punch-preview')
  punchPreview(@UserId() userId: string, @ZodQuery(PunchPreviewQuery) query: z.infer<typeof PunchPreviewQuery>) {
    return getPunchPreview(this.db, { userId, qrToken: query.qrToken, now: new Date() });
  }

  /** POST /api/v1/attendance/punch — docs/specs/attendance/README.md §3.3 */
  @Post('api/v1/attendance/punch')
  @HttpCode(200)
  punch(
    @UserId() userId: string,
    @Headers('idempotency-key') rawKey: string | undefined,
    @ZodBody(PunchBody) body: z.infer<typeof PunchBody>,
  ) {
    const idempotencyKey = IdempotencyKey.safeParse(rawKey ?? null);
    if (!idempotencyKey.success) {
      throw new ApiError('VALIDATION_FAILED', { message: 'Idempotency-Key 헤더가 필요해요.' });
    }
    return punch(this.db, { userId, ...body, idempotencyKey: idempotencyKey.data, now: new Date() });
  }

  /** GET /api/v1/attendance/current — docs/specs/attendance/README.md §3.5 */
  @Get('api/v1/attendance/current')
  async current(@UserId() userId: string, @ZodQuery(StoreIdQuery) query: z.infer<typeof StoreIdQuery>) {
    return { attendance: await getCurrentAttendance(this.db, { userId, storeId: query.storeId }) };
  }

  /** GET /api/v1/attendance/me — 직원 본인 기록·예상 기본급 (docs/specs/attendance/README.md §8) */
  @Get('api/v1/attendance/me')
  mine(@UserId() userId: string, @ZodQuery(MyAttendanceQuery) query: z.infer<typeof MyAttendanceQuery>) {
    return getMyAttendances(this.db, { userId, storeId: query.storeId, periodStart: query.periodStart, now: new Date() });
  }

  /** POST /api/v1/attendance/break/start — docs/specs/attendance/README.md §3.6 */
  @Post('api/v1/attendance/break/start')
  @HttpCode(200)
  breakStart(@UserId() userId: string, @ZodBody(StoreIdQuery) body: z.infer<typeof StoreIdQuery>) {
    return startBreak(this.db, { userId, storeId: body.storeId, now: new Date() });
  }

  /** POST /api/v1/attendance/break/end — docs/specs/attendance/README.md §3.6 */
  @Post('api/v1/attendance/break/end')
  @HttpCode(200)
  breakEnd(@UserId() userId: string, @ZodBody(StoreIdQuery) body: z.infer<typeof StoreIdQuery>) {
    return endBreak(this.db, { userId, storeId: body.storeId, now: new Date() });
  }
}
