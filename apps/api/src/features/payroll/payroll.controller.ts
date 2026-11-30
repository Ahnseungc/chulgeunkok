import type { PrismaClient } from '@chulgeunkok/db';
import { payrollCsvFileName } from '@chulgeunkok/domain/payroll/model/payroll-csv';
import { MyPayrollQuery, PayrollExportQuery, PayrollPreviewQuery } from '@chulgeunkok/domain/payroll/schema';
import { Controller, Get, Inject, Param, Res } from '@nestjs/common';
import type { Response } from 'express';
import type { z } from 'zod';

import { getMyAttendances } from '@/features/attendance/server/my-attendance-service';
import { DB } from '@/server/db.provider';
import { UserId } from '@/server/http/user-id.decorator';
import { ZodQuery } from '@/server/http/zod-params';

import { buildDetailCsv, buildSummaryCsv } from './server/payroll-export';
import { getPayrollPreview, loadPayroll } from './server/payroll-service';

@Controller()
export class PayrollController {
  constructor(@Inject(DB) private readonly db: PrismaClient) {}

  /** GET /api/v1/stores/:storeId/payroll/preview — docs/specs/payroll/README.md §4 */
  @Get('api/v1/stores/:storeId/payroll/preview')
  preview(
    @UserId() userId: string,
    @Param('storeId') storeId: string,
    @ZodQuery(PayrollPreviewQuery) query: z.infer<typeof PayrollPreviewQuery>,
  ) {
    return getPayrollPreview(this.db, { storeId, actorUserId: userId, periodStart: query.periodStart, now: new Date() });
  }

  /** GET /api/v1/stores/:storeId/payroll/export — CSV 다운로드 (docs/specs/payroll/README.md §5) */
  @Get('api/v1/stores/:storeId/payroll/export')
  async export(
    @UserId() userId: string,
    @Param('storeId') storeId: string,
    @ZodQuery(PayrollExportQuery) query: z.infer<typeof PayrollExportQuery>,
    @Res() res: Response,
  ) {
    const payroll = await loadPayroll(this.db, { storeId, actorUserId: userId, periodStart: query.periodStart, now: new Date() });
    const fileName = payrollCsvFileName({ storeName: payroll.storeName, ...payroll.preview.period, detail: query.detail });
    res
      .status(200)
      .set({
        'content-type': 'text/csv; charset=utf-8',
        // 한글 파일명은 RFC 5987 형식으로. 구형 브라우저용 ASCII 이름을 같이 둔다
        'content-disposition': `attachment; filename="payroll.csv"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
        'cache-control': 'no-store',
      })
      .send(query.detail ? buildDetailCsv(payroll) : buildSummaryCsv(payroll));
  }

  /** GET /api/v1/attendance/me/payroll — 본인 이번 기간 예상 기본급만 (docs/specs/payroll/README.md §4) */
  @Get('api/v1/attendance/me/payroll')
  async myPayroll(@UserId() userId: string, @ZodQuery(MyPayrollQuery) query: z.infer<typeof MyPayrollQuery>) {
    const { period, summary } = await getMyAttendances(this.db, {
      userId,
      storeId: query.storeId,
      periodStart: query.periodStart,
      now: new Date(),
    });
    return { period, ...summary };
  }
}
