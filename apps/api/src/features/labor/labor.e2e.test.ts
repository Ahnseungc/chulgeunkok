import type { PrismaClient } from '@chulgeunkok/db';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createTestApp, type TestApp } from '@/testing/create-test-app';

import { LaborModule } from './labor.module';

let t: TestApp;
let db: PrismaClient;

beforeEach(async () => {
  t = await createTestApp({ imports: [LaborModule] });
  db = t.db;
  await db.user.createMany({
    data: [
      { id: 'owner', name: '김사장' },
      { id: 'staff', name: '이알바' },
    ],
  });
  await db.store.create({ data: { id: 'store', name: '골목카페' } });
  await db.membership.createMany({
    data: [
      { id: 'm-owner', storeId: 'store', userId: 'owner', role: 'OWNER' },
      { id: 'm-staff', storeId: 'store', userId: 'staff', role: 'EMPLOYEE' },
    ],
  });
});

afterEach(async () => {
  await t.close();
});

describe('노무 안내 API', () => {
  it('labor-rules/current 는 현재 규칙 (마이그레이션 시드 2026.1)', async () => {
    const cookie = await t.cookieFor('staff');

    const res = await t.request().get('/api/v1/labor-rules/current?date=2026-11-04').set('Cookie', cookie);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ version: '2026.1', minimumHourlyWage: 10320 });
  });

  it('labor-rules/current 는 date 가 없으면 400', async () => {
    const res = await t.request().get('/api/v1/labor-rules/current').set('Cookie', await t.cookieFor('staff'));
    expect(res.status).toBe(400);
  });

  it('로그인 없이는 401', async () => {
    const res = await t.request().get('/api/v1/labor-rules/current?date=2026-11-04');
    expect(res.status).toBe(401);
  });

  it('매장·직원별 안내 목록은 { reviews } 로 돌려준다', async () => {
    const cookie = await t.cookieFor('owner');

    const storeRes = await t.request().get('/api/v1/stores/store/labor-reviews?status=OPEN').set('Cookie', cookie);
    const memberRes = await t.request().get('/api/v1/stores/store/members/m-staff/labor-reviews').set('Cookie', cookie);

    expect([storeRes.status, storeRes.body]).toEqual([200, { reviews: [] }]);
    expect([memberRes.status, memberRes.body]).toEqual([200, { reviews: [] }]);
  });

  it('없는 안내를 PATCH 하면 404 에러 바디', async () => {
    const res = await t
      .request()
      .patch('/api/v1/labor-reviews/none')
      .set('Cookie', await t.cookieFor('owner'))
      .send({ seen: true });

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});
