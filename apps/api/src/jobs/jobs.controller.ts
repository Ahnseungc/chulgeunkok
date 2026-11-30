import type { PrismaClient } from '@chulgeunkok/db';
import { Controller, Get, HttpCode, Inject, Param, Post, UseGuards } from '@nestjs/common';

import { runMissingClockOutJob } from '@/features/attendance/server/missing-clock-out-job';
import { runShiftReminderJob } from '@/features/attendance/server/shift-reminder-job';
import { runDailyReviewJob } from '@/features/labor/server/work-record-review-service';
import { runPayslipDraftJob } from '@/features/payslip/server/payslip-sync-service';
import { DB } from '@/server/db.provider';
import { ApiError } from '@/server/http/api-error';
import { CronGuard } from '@/server/http/cron.guard';
import { Public } from '@/server/http/public.decorator';

/**
 * 내부 배치. 외부 스케줄러가 api(3021 또는 배포 주소)를 직접 부른다 (README "배치").
 * web 의 /api 프록시(Next rewrites)는 기본 타임아웃 30초라 오래 걸리는 배치가 끊길 수 있어 거치지 않는다.
 * - missing-clock-out: 10분마다 — 퇴근 누락 자동 전환 (docs/specs/attendance §5.1)
 * - daily-reviews: 매일 06:00 — 결근 의심 + 최근 근무 재평가 (docs/specs/labor §5)
 * - payslip-drafts: 매일 06:10 — 끝난 최근 3기간 임금명세서 초안·정정본 (docs/specs/payslip §4.3)
 * - shift-reminders: 5분마다 — 출근·퇴근 10분 전·정시 푸시 (docs/specs/notifications)
 */
const JOBS = {
  'missing-clock-out': runMissingClockOutJob,
  'daily-reviews': runDailyReviewJob,
  'payslip-drafts': runPayslipDraftJob,
  'shift-reminders': runShiftReminderJob,
} as const satisfies Record<string, (database: PrismaClient, now: Date) => Promise<object>>;

@Public()
@UseGuards(CronGuard)
@Controller('api/internal/jobs')
export class JobsController {
  constructor(@Inject(DB) private readonly db: PrismaClient) {}

  // GET 을 남긴 이유: GET 만 보내는 스케줄러(Vercel Cron 등)도 쓸 수 있게. 수동 실행은 POST
  @Get(':job')
  get(@Param('job') job: string) {
    return this.run(job);
  }

  @Post(':job')
  @HttpCode(200)
  post(@Param('job') job: string) {
    return this.run(job);
  }

  private async run(job: string) {
    if (!Object.hasOwn(JOBS, job)) throw new ApiError('NOT_FOUND');
    const startedAt = Date.now();
    const result = await JOBS[job as keyof typeof JOBS](this.db, new Date());
    console.info(`[jobs] ${job}`, result, `${Date.now() - startedAt}ms`);
    return { job, ...result };
  }
}
