import type { PrismaClient } from '@chulgeunkok/db';
import { CreateTermsBody } from '@chulgeunkok/domain/labor/schema';
import { MemberListQuery, UpdateMemberBody } from '@chulgeunkok/domain/staff/schema';
import { Controller, Get, HttpCode, Inject, Param, Patch, Post } from '@nestjs/common';
import type { z } from 'zod';

import { createEmploymentTerms, listTermsHistory } from '@/features/labor/server/terms-service';
import { DB } from '@/server/db.provider';
import { UserId } from '@/server/http/user-id.decorator';
import { ZodBody, ZodQuery } from '@/server/http/zod-params';

import { getMember, listMembers, updateMember } from './server/member-service';
import { listMembershipEvents } from './server/membership-events';

@Controller()
export class StaffController {
  constructor(@Inject(DB) private readonly db: PrismaClient) {}

  /** GET /api/v1/stores/:storeId/members — docs/specs/staff/README.md §5.1 */
  @Get('api/v1/stores/:storeId/members')
  async list(
    @UserId() userId: string,
    @Param('storeId') storeId: string,
    @ZodQuery(MemberListQuery) query: z.infer<typeof MemberListQuery>,
  ) {
    return { members: await listMembers(this.db, { storeId, actorUserId: userId, status: query.status }) };
  }

  /** GET /api/v1/stores/:storeId/members/:memberId — docs/specs/staff/README.md §5.2 */
  @Get('api/v1/stores/:storeId/members/:memberId')
  detail(@UserId() userId: string, @Param('storeId') storeId: string, @Param('memberId') memberId: string) {
    return getMember(this.db, { storeId, memberId, actorUserId: userId });
  }

  /** PATCH /api/v1/stores/:storeId/members/:memberId — docs/specs/staff/README.md §4 */
  @Patch('api/v1/stores/:storeId/members/:memberId')
  update(
    @UserId() userId: string,
    @Param('storeId') storeId: string,
    @Param('memberId') memberId: string,
    @ZodBody(UpdateMemberBody) body: z.infer<typeof UpdateMemberBody>,
  ) {
    return updateMember(this.db, { storeId, memberId, actorUserId: userId, change: body, now: new Date() });
  }

  /** GET /api/v1/stores/:storeId/members/:memberId/events — 역할·권한·상태 변경 이력, 사장님만 (docs/specs/staff/README.md §4.3) */
  @Get('api/v1/stores/:storeId/members/:memberId/events')
  async events(@UserId() userId: string, @Param('storeId') storeId: string, @Param('memberId') memberId: string) {
    return { events: await listMembershipEvents(this.db, { storeId, memberId, actorUserId: userId }) };
  }

  /** POST /api/v1/stores/:storeId/members/:memberId/employment-terms — docs/specs/labor/README.md §3.2 */
  @Post('api/v1/stores/:storeId/members/:memberId/employment-terms')
  @HttpCode(200)
  createTerms(
    @UserId() userId: string,
    @Param('storeId') storeId: string,
    @Param('memberId') memberId: string,
    @ZodBody(CreateTermsBody) body: z.infer<typeof CreateTermsBody>,
  ) {
    return createEmploymentTerms(this.db, { storeId, memberId, actorUserId: userId, body, now: new Date() });
  }

  /** GET /api/v1/stores/:storeId/members/:memberId/employment-terms — docs/specs/labor/README.md §8 */
  @Get('api/v1/stores/:storeId/members/:memberId/employment-terms')
  async termsHistory(@UserId() userId: string, @Param('storeId') storeId: string, @Param('memberId') memberId: string) {
    return { history: await listTermsHistory(this.db, { storeId, memberId, actorUserId: userId }) };
  }
}
