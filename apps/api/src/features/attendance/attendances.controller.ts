import type { PrismaClient } from '@chulgeunkok/db';
import {
  AdminCreateAttendanceBody,
  AdminReplaceBreaksBody,
  AdminUpdateAttendanceBody,
  CreateCorrectionBody,
  StoreAttendanceQuery,
} from '@chulgeunkok/domain/attendance/schema';
import { Controller, Get, HttpCode, Inject, Param, Patch, Post, Put } from '@nestjs/common';
import type { z } from 'zod';

import { DB } from '@/server/db.provider';
import { notImplemented } from '@/server/http/api-error';
import { UserId } from '@/server/http/user-id.decorator';
import { ZodBody, ZodQuery } from '@/server/http/zod-params';

import {
  createAttendanceByAdmin,
  getAttendanceDetail,
  listStoreAttendances,
  updateAttendanceByAdmin,
} from './server/attendance-admin-service';
import { replaceBreaksByAdmin } from './server/break-edit-service';
import { createCorrectionRequest } from './server/correction-service';

/** 근무 기록(attendance) 단위 조회·관리자 수정·정정 요청 */
@Controller()
export class AttendancesController {
  constructor(@Inject(DB) private readonly db: PrismaClient) {}

  /** GET /api/v1/stores/:storeId/attendances — docs/specs/attendance/README.md §8 */
  @Get('api/v1/stores/:storeId/attendances')
  list(
    @UserId() userId: string,
    @Param('storeId') storeId: string,
    @ZodQuery(StoreAttendanceQuery) query: z.infer<typeof StoreAttendanceQuery>,
  ) {
    return listStoreAttendances(this.db, { storeId, actorUserId: userId, ...query, now: new Date() });
  }

  /** POST /api/v1/stores/:storeId/attendances — 관리자 근태 추가 (docs/specs/attendance/README.md §7.5) */
  @Post('api/v1/stores/:storeId/attendances')
  @HttpCode(200)
  create(
    @UserId() userId: string,
    @Param('storeId') storeId: string,
    @ZodBody(AdminCreateAttendanceBody) body: z.infer<typeof AdminCreateAttendanceBody>,
  ) {
    return createAttendanceByAdmin(this.db, { storeId, actorUserId: userId, body, now: new Date() });
  }

  /** GET /api/v1/attendances/:attendanceId — docs/specs/attendance/README.md §9 */
  @Get('api/v1/attendances/:attendanceId')
  detail(@UserId() userId: string, @Param('attendanceId') attendanceId: string) {
    return getAttendanceDetail(this.db, { attendanceId, actorUserId: userId, now: new Date() });
  }

  /** PATCH /api/v1/attendances/:attendanceId — 관리자 직접 수정 (docs/specs/attendance/README.md §7.4) */
  @Patch('api/v1/attendances/:attendanceId')
  update(
    @UserId() userId: string,
    @Param('attendanceId') attendanceId: string,
    @ZodBody(AdminUpdateAttendanceBody) body: z.infer<typeof AdminUpdateAttendanceBody>,
  ) {
    return updateAttendanceByAdmin(this.db, { attendanceId, actorUserId: userId, change: body, now: new Date() });
  }

  /** PUT /api/v1/attendances/:attendanceId/breaks — 관리자 휴게 고치기 (docs/specs/attendance/README.md §7.6) */
  @Put('api/v1/attendances/:attendanceId/breaks')
  replaceBreaks(
    @UserId() userId: string,
    @Param('attendanceId') attendanceId: string,
    @ZodBody(AdminReplaceBreaksBody) body: z.infer<typeof AdminReplaceBreaksBody>,
  ) {
    return replaceBreaksByAdmin(this.db, { attendanceId, actorUserId: userId, body, now: new Date() });
  }

  /** POST /api/v1/attendances/:attendanceId/correction-requests — 직원 본인 (docs/specs/attendance/README.md §7.1) */
  @Post('api/v1/attendances/:attendanceId/correction-requests')
  @HttpCode(200)
  createCorrection(
    @UserId() userId: string,
    @Param('attendanceId') attendanceId: string,
    @ZodBody(CreateCorrectionBody) body: z.infer<typeof CreateCorrectionBody>,
  ) {
    return createCorrectionRequest(this.db, { attendanceId, actorUserId: userId, body, now: new Date() });
  }

  /** GET /api/v1/attendances/:attendanceId/revisions — docs/specs/attendance/README.md §9 */
  @Get('api/v1/attendances/:attendanceId/revisions')
  revisions() {
    return notImplemented();
  }
}
