import { DeclareHeadcountBody, CreateStoreBody, PlaceSearchQuery, UpdateStoreBody, VerifyBusinessBody } from '@chulgeunkok/domain/store/schema';
import type { PrismaClient } from '@chulgeunkok/db';
import { Controller, Get, HttpCode, Inject, Param, Patch, Post, Res } from '@nestjs/common';
import type { Response } from 'express';
import type { z } from 'zod';

import { getDashboard } from '@/features/dashboard/server/dashboard-service';
import { DB } from '@/server/db.provider';
import { getAppOrigin } from '@/server/env';
import { notImplemented } from '@/server/http/api-error';
import { UserId } from '@/server/http/user-id.decorator';
import { ZodBody, ZodQuery } from '@/server/http/zod-params';
import { searchPlaces } from '@/server/integrations/kakao-local';

import { createStore, getStoreSummary, verifyBusinessNumber } from './server/store-service';
import { declareHeadcount, getStoreSettings, rotateStoreQr, updateStore } from './server/store-settings-service';
import { getStoreQrUrl } from './server/qr-token';

@Controller()
export class StoreController {
  constructor(@Inject(DB) private readonly db: PrismaClient) {}

  /** GET /api/v1/places/search — 카카오 키를 클라이언트에 두지 않으려고 서버가 대신 검색. docs/specs/store/README.md §3.1 */
  @Get('api/v1/places/search')
  async searchPlaces(@ZodQuery(PlaceSearchQuery) query: z.infer<typeof PlaceSearchQuery>) {
    return { places: await searchPlaces(query.query) };
  }

  /** POST /api/v1/business-registrations/verify — docs/specs/store/README.md §3.2 */
  @Post('api/v1/business-registrations/verify')
  @HttpCode(200)
  verifyBusiness(@ZodBody(VerifyBusinessBody) body: z.infer<typeof VerifyBusinessBody>) {
    return verifyBusinessNumber(body.businessNumber);
  }

  /** POST /api/v1/stores — docs/specs/store/README.md §3.3 */
  @Post('api/v1/stores')
  @HttpCode(200)
  create(@UserId() userId: string, @ZodBody(CreateStoreBody) body: z.infer<typeof CreateStoreBody>) {
    return createStore(this.db, { ownerUserId: userId, body, origin: getAppOrigin(), now: new Date() });
  }

  /** GET /api/v1/stores — docs/specs/store/README.md §8 */
  @Get('api/v1/stores')
  list() {
    return notImplemented();
  }

  /** GET /api/v1/stores/:storeId — docs/specs/store/README.md §8 */
  @Get('api/v1/stores/:storeId')
  summary(@UserId() userId: string, @Param('storeId') storeId: string) {
    return getStoreSummary(this.db, { storeId, actorUserId: userId });
  }

  /** PATCH /api/v1/stores/:storeId — 이름·주소·정산 시작일 (docs/specs/store/README.md §4) */
  @Patch('api/v1/stores/:storeId')
  update(
    @UserId() userId: string,
    @Param('storeId') storeId: string,
    @ZodBody(UpdateStoreBody) body: z.infer<typeof UpdateStoreBody>,
  ) {
    return updateStore(this.db, { storeId, actorUserId: userId, body, now: new Date() });
  }

  /** GET /api/v1/stores/:storeId/settings — 사장님 매장 설정 (docs/specs/store/README.md §7) */
  @Get('api/v1/stores/:storeId/settings')
  settings(@UserId() userId: string, @Param('storeId') storeId: string) {
    return getStoreSettings(this.db, { storeId, actorUserId: userId, now: new Date() });
  }

  /** POST /api/v1/stores/:storeId/headcount-declarations — docs/specs/store/README.md §6 */
  @Post('api/v1/stores/:storeId/headcount-declarations')
  @HttpCode(200)
  declare(
    @UserId() userId: string,
    @Param('storeId') storeId: string,
    @ZodBody(DeclareHeadcountBody) body: z.infer<typeof DeclareHeadcountBody>,
  ) {
    return declareHeadcount(this.db, { storeId, actorUserId: userId, body, now: new Date() });
  }

  /** GET /api/v1/stores/:storeId/headcount-declarations — 신고 이력 */
  @Get('api/v1/stores/:storeId/headcount-declarations')
  async headcountHistory(@UserId() userId: string, @Param('storeId') storeId: string) {
    const settings = await getStoreSettings(this.db, { storeId, actorUserId: userId, now: new Date() });
    return { history: settings.headcount.history };
  }

  /** GET /api/v1/stores/:storeId/dashboard — docs/specs/dashboard/README.md §5 (서비스가 dashboard 폴더라 매장 컨트롤러에 둔다) */
  @Get('api/v1/stores/:storeId/dashboard')
  dashboard(@UserId() userId: string, @Param('storeId') storeId: string) {
    return getDashboard(this.db, { storeId, actorUserId: userId, now: new Date() });
  }

  /** GET /api/v1/stores/:storeId/qr — Owner만, 캐시 금지 (docs/specs/qr-card §3.2) */
  @Get('api/v1/stores/:storeId/qr')
  async qr(@UserId() userId: string, @Param('storeId') storeId: string, @Res({ passthrough: true }) res: Response) {
    const qr = await getStoreQrUrl(this.db, { storeId, actorUserId: userId, origin: getAppOrigin() });
    res.set('Cache-Control', 'no-store');
    return qr;
  }

  /** POST /api/v1/stores/:storeId/qr/rotate — docs/specs/store/README.md §5.2 */
  @Post('api/v1/stores/:storeId/qr/rotate')
  @HttpCode(200)
  rotateQr(@UserId() userId: string, @Param('storeId') storeId: string) {
    return rotateStoreQr(this.db, { storeId, actorUserId: userId, origin: getAppOrigin(), now: new Date() });
  }
}
