import type { PrismaClient } from '@chulgeunkok/db';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createTestApp, type TestApp } from '@/testing/create-test-app';

import { PayslipModule } from './payslip.module';

const kst = (local: string) => new Date(`${local}+09:00`);
const WAGE = 10320;
const OCTOBER = '2026-10-01';
const OCTOBER_MONDAYS = ['05', '12', '19', '26'];

let t: TestApp;
let db: PrismaClient;
let ownerCookie: string;
let staffCookie: string;

beforeEach(async () => {
  t = await createTestApp({ imports: [PayslipModule] });
  db = t.db;
  await db.user.createMany({
    data: [
      { id: 'owner', name: '김사장' },
      { id: 'staff', name: '이알바' },
    ],
  });
  await db.store.create({ data: { id: 'store', name: '골목카페', payDay: 10 } });
  await db.membership.createMany({
    data: [
      { id: 'm-owner', storeId: 'store', userId: 'owner', role: 'OWNER', joinedAt: kst('2026-06-01T00:00:00') },
      { id: 'm-staff', storeId: 'store', userId: 'staff', role: 'EMPLOYEE', joinedAt: kst('2026-06-02T00:00:00') },
    ],
  });
  await db.employmentTerms.create({
    data: {
      id: 't-staff',
      membershipId: 'm-staff',
      version: 1,
      effectiveFrom: kst('2026-06-01T00:00:00'),
      hourlyWage: WAGE,
      contractStartDate: new Date('2026-06-01'),
      createdById: 'owner',
      schedules: { create: [{ weekday: 1, startMinute: 18 * 60, workMinutes: 5 * 60 }] },
    },
  });
  await db.attendance.createMany({
    data: OCTOBER_MONDAYS.map((day) => ({
      storeId: 'store',
      membershipId: 'm-staff',
      termsId: 't-staff',
      clockInAt: kst(`2026-10-${day}T18:00:00`),
      clockOutAt: kst(`2026-10-${day}T23:00:00`),
      status: 'CLOSED' as const,
    })),
  });
  ownerCookie = await t.cookieFor('owner');
  staffCookie = await t.cookieFor('staff');
});

afterEach(async () => {
  await t.close();
});

/** 매장 목록을 열어 10월 직원 DRAFT 를 만들고 id 를 돌려준다 */
const openDraftId = async (): Promise<string> => {
  const res = await t.request().get(`/api/v1/stores/store/payslips?periodStart=${OCTOBER}`).set('Cookie', ownerCookie);
  expect(res.status).toBe(200);
  return res.body.items[0].payslipId;
};

describe('임금명세서 API', () => {
  it('매장 목록은 끝난 기간 DRAFT 를 만든다', async () => {
    const res = await t.request().get(`/api/v1/stores/store/payslips?periodStart=${OCTOBER}`).set('Cookie', ownerCookie);

    expect(res.body.counts).toEqual({ draft: 1, sent: 0, correction: 0 });
  });

  it('상세 → 줄 추가·수정·삭제 → 지급일 PATCH', async () => {
    const id = await openDraftId();

    const added = await t
      .request()
      .post(`/api/v1/payslips/${id}/lines`)
      .set('Cookie', ownerCookie)
      .send({ kind: 'EARNING', label: '식대', amount: 50000 });
    expect(added.status).toBe(200);
    const custom = added.body.lines.find((l: { label: string }) => l.label === '식대');

    const updated = await t
      .request()
      .put(`/api/v1/payslips/${id}/lines/${custom.id}`)
      .set('Cookie', ownerCookie)
      .send({ amount: 60000 });
    expect(updated.status).toBe(200);

    const removed = await t.request().delete(`/api/v1/payslips/${id}/lines/${custom.id}`).set('Cookie', ownerCookie);
    expect(removed.status).toBe(200);

    const patched = await t
      .request()
      .patch(`/api/v1/payslips/${id}`)
      .set('Cookie', ownerCookie)
      .send({ payDate: '2026-11-12' });
    expect(patched.status).toBe(200);
    expect(patched.body.payDate).toBe('2026-11-12');
  });

  it('보내기 전 직원은 볼 수 없고(404), 보낸 뒤에는 보고 열람 기록도 남긴다', async () => {
    const id = await openDraftId();
    expect((await t.request().get(`/api/v1/payslips/${id}`).set('Cookie', staffCookie)).status).toBe(404);

    const sent = await t.request().post(`/api/v1/payslips/${id}/send`).set('Cookie', ownerCookie);
    expect([sent.status, sent.body]).toEqual([200, { sent: 1 }]);

    expect((await t.request().get(`/api/v1/payslips/${id}`).set('Cookie', staffCookie)).status).toBe(200);
    const viewed = await t.request().post(`/api/v1/payslips/${id}/view`).set('Cookie', staffCookie);
    expect([viewed.status, viewed.body]).toEqual([200, { ok: true }]);

    const mine = await t.request().get('/api/v1/attendance/me/payslips?storeId=store').set('Cookie', staffCookie);
    expect(mine.status).toBe(200);
    expect(mine.body.items).toHaveLength(1);
  });

  it('명세서 보내기 후 PATCH 는 web 과 같은 상태 충돌 에러', async () => {
    const id = await openDraftId();
    await t.request().post(`/api/v1/payslips/${id}/send`).set('Cookie', ownerCookie);

    const res = await t
      .request()
      .patch(`/api/v1/payslips/${id}`)
      .set('Cookie', ownerCookie)
      .send({ payDate: '2026-11-12' });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('PAYSLIP_NOT_EDITABLE');
  });

  it('일괄 보내기', async () => {
    const id = await openDraftId();

    const res = await t
      .request()
      .post('/api/v1/stores/store/payslips/send')
      .set('Cookie', ownerCookie)
      .send({ payslipIds: [id] });

    expect([res.status, res.body]).toEqual([200, { sent: 1 }]);
  });
});
