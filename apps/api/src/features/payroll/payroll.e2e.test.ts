import type { PrismaClient } from '@chulgeunkok/db';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createTestApp, type TestApp } from '@/testing/create-test-app';

import { PayrollModule } from './payroll.module';

const kst = (local: string) => new Date(`${local}+09:00`);
const WAGE = 10320;
const OCTOBER = '2026-10-01';
const OCTOBER_MONDAYS = ['05', '12', '19', '26'];

let t: TestApp;
let db: PrismaClient;

beforeEach(async () => {
  t = await createTestApp({ imports: [PayrollModule] });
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
});

afterEach(async () => {
  await t.close();
});

describe('정산 API', () => {
  it('미리보기는 기간을 돌려준다', async () => {
    const res = await t
      .request()
      .get(`/api/v1/stores/store/payroll/preview?periodStart=${OCTOBER}`)
      .set('Cookie', await t.cookieFor('owner'));

    expect(res.status).toBe(200);
    expect(res.body.period.start).toBe(OCTOBER);
  });

  it('정산 export 는 web 과 같은 content-type·content-disposition 의 CSV', async () => {
    const res = await t
      .request()
      .get(`/api/v1/stores/store/payroll/export?periodStart=${OCTOBER}`)
      .set('Cookie', await t.cookieFor('owner'))
      .buffer(true)
      .parse((r, cb) => {
        const chunks: Buffer[] = [];
        r.on('data', (c: Buffer) => chunks.push(c));
        r.on('end', () => cb(null, Buffer.concat(chunks).toString('utf8')));
      });

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('text/csv; charset=utf-8');
    expect(res.headers['content-disposition']).toMatch(/^attachment; filename="payroll\.csv"; filename\*=UTF-8''.+/);
    expect(res.headers['content-disposition']).toContain(encodeURIComponent('골목카페'));
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body).toContain('이알바');
  });

  it('detail=1 이면 상세 CSV (파일명·본문이 요약과 다르다)', async () => {
    const cookie = await t.cookieFor('owner');
    const csv = (query: string) =>
      t
        .request()
        .get(`/api/v1/stores/store/payroll/export?periodStart=${OCTOBER}${query}`)
        .set('Cookie', cookie)
        .buffer(true)
        .parse((r, cb) => {
          const chunks: Buffer[] = [];
          r.on('data', (c: Buffer) => chunks.push(c));
          r.on('end', () => cb(null, Buffer.concat(chunks).toString('utf8')));
        });

    const [summary, detail] = await Promise.all([csv(''), csv('&detail=1')]);

    expect(detail.status).toBe(200);
    expect(detail.body).not.toBe(summary.body);
    expect(detail.headers['content-disposition']).not.toBe(summary.headers['content-disposition']);
  });

  it('직원은 export 할 수 없다 (403)', async () => {
    const res = await t
      .request()
      .get(`/api/v1/stores/store/payroll/export?periodStart=${OCTOBER}`)
      .set('Cookie', await t.cookieFor('staff'));

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('본인 정산은 period 와 요약을 펼쳐서 돌려준다', async () => {
    const res = await t
      .request()
      .get(`/api/v1/attendance/me/payroll?storeId=store&periodStart=${OCTOBER}`)
      .set('Cookie', await t.cookieFor('staff'));

    expect(res.status).toBe(200);
    expect(res.body.period.start).toBe(OCTOBER);
  });

  it('본인 정산에 storeId 가 없으면 400', async () => {
    const res = await t.request().get('/api/v1/attendance/me/payroll').set('Cookie', await t.cookieFor('staff'));
    expect(res.status).toBe(400);
  });
});
