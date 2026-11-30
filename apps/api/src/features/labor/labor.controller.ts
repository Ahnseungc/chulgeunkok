import type { PrismaClient } from '@chulgeunkok/db';
import { LaborReviewListQuery, LaborRuleQuery, UpdateLaborReviewBody } from '@chulgeunkok/domain/labor/schema';
import { Controller, Get, Inject, Param, Patch } from '@nestjs/common';
import type { z } from 'zod';

import { DB } from '@/server/db.provider';
import { UserId } from '@/server/http/user-id.decorator';
import { ZodBody, ZodQuery } from '@/server/http/zod-params';

import { findRuleSet } from './server/labor-context';
import { listStoreReviews, updateReview } from './server/review-service';

@Controller()
export class LaborController {
  constructor(@Inject(DB) private readonly db: PrismaClient) {}

  /** PATCH /api/v1/labor-reviews/:reviewId — docs/specs/labor/README.md §6.1 */
  @Patch('api/v1/labor-reviews/:reviewId')
  update(
    @UserId() userId: string,
    @Param('reviewId') reviewId: string,
    @ZodBody(UpdateLaborReviewBody) body: z.infer<typeof UpdateLaborReviewBody>,
  ) {
    return updateReview(this.db, { reviewId, actorUserId: userId, change: body, now: new Date() });
  }

  /** GET /api/v1/labor-rules/current?date= — 근로조건 폼의 최저임금 안내용 (docs/specs/labor/README.md §8) */
  @Get('api/v1/labor-rules/current')
  async currentRule(@ZodQuery(LaborRuleQuery) query: z.infer<typeof LaborRuleQuery>) {
    const rule = await findRuleSet(this.db, query.date);
    return { version: rule.version, minimumHourlyWage: rule.minimumHourlyWage };
  }

  /** GET /api/v1/stores/:storeId/labor-reviews — docs/specs/labor/README.md §8 */
  @Get('api/v1/stores/:storeId/labor-reviews')
  async storeReviews(
    @UserId() userId: string,
    @Param('storeId') storeId: string,
    @ZodQuery(LaborReviewListQuery) query: z.infer<typeof LaborReviewListQuery>,
  ) {
    return { reviews: await listStoreReviews(this.db, { storeId, actorUserId: userId, status: query.status, now: new Date() }) };
  }

  /** GET /api/v1/stores/:storeId/members/:memberId/labor-reviews — 처리할 안내만 (docs/specs/labor/README.md §8) */
  @Get('api/v1/stores/:storeId/members/:memberId/labor-reviews')
  async memberReviews(@UserId() userId: string, @Param('storeId') storeId: string, @Param('memberId') memberId: string) {
    return { reviews: await listStoreReviews(this.db, { storeId, memberId, actorUserId: userId, now: new Date() }) };
  }
}
