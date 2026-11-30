import type { PrismaClient } from '@chulgeunkok/db';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createTestApp, type TestApp } from '@/testing/create-test-app';

import { StaffModule } from './staff.module';

const APP_ORIGIN = 'https://kok.test';
const DEVICE_COOKIE_PATTERN = /^ck_device=[^;]+; Max-Age=34560000; Path=\/; HttpOnly; SameSite=Lax/;
const TERMS_BODY = {
  effectiveFrom: '2026-11-04',
  hourlyWage: 10320,
  schedules: [1, 3, 5].map((weekday) => ({ weekday, startTime: '18:00', endTime: '23:00', breakMinutes: 30 })),
  scheduleVaries: false,
  averageWeeklyMinutesOverride: null,
  weeklyHolidayWeekday: 0,
  contractStartDate: '2026-11-01',
  contractEndDate: null,
  confirmBelowMinimumWage: false,
  deductionType: 'NONE',
};

let t: TestApp;
let db: PrismaClient;
let ownerCookie: string;

beforeEach(async () => {
  vi.stubEnv('APP_ORIGIN', APP_ORIGIN);
  t = await createTestApp({ imports: [StaffModule] });
  db = t.db;
  await db.user.createMany({
    data: [
      { id: 'owner', name: '김사장', phone: '+821000000001' },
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
  await db.storeHeadcountDeclaration.create({
    data: { storeId: 'store', band: 'UNDER_5', effectiveFrom: new Date('2026-01-01'), declaredById: 'owner' },
  });
  ownerCookie = await t.cookieFor('owner');
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await t.close();
});

const createInvitationUrl = async (): Promise<string> => {
  const res = await t
    .request()
    .post('/api/v1/stores/store/invitations')
    .set('Cookie', ownerCookie)
    .send({ kind: 'JOIN', role: 'EMPLOYEE', delivery: 'LINK' });
  expect(res.status).toBe(200);
  return res.body.url as string;
};

const tokenOf = (url: string): string => url.split('/invite/')[1] ?? '';

describe('초대', () => {
  it('초대 생성 링크는 APP_ORIGIN 기준', async () => {
    const url = await createInvitationUrl();
    expect(url.startsWith(`${APP_ORIGIN}/`)).toBe(true);
    expect(url).not.toContain('localhost:3021');
  });

  it('GET invitations 와 DELETE invitations/:id 는 501', async () => {
    const list = await t.request().get('/api/v1/stores/store/invitations').set('Cookie', ownerCookie);
    const del = await t.request().delete('/api/v1/stores/store/invitations/x').set('Cookie', ownerCookie);
    expect([list.status, del.status]).toEqual([501, 501]);
  });

  it('공개 조회는 세션 없이 초대 정보를 돌려주고 형식이 틀린 토큰은 거절한다', async () => {
    const token = tokenOf(await createInvitationUrl());
    const ok = await t.request().get(`/api/v1/invitations/${token}`);
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ kind: 'JOIN', storeName: '골목카페', needsName: true });
    const bad = await t.request().get('/api/v1/invitations/short');
    expect(bad.body.error.code).toBe('INVITATION_INVALID');
  });

  it('초대 수락은 새 사용자에게 ck_device 쿠키를 심는다', async () => {
    const token = tokenOf(await createInvitationUrl());
    const res = await t.request().post(`/api/v1/invitations/${token}/accept`).send({ name: '박신입' });
    expect(res.status).toBe(200);
    expect(res.body.deviceToken).toBeUndefined();
    const cookies = (res.headers['set-cookie'] as unknown as string[] | undefined) ?? [];
    expect(cookies.some((cookie) => DEVICE_COOKIE_PATTERN.test(cookie))).toBe(true);
  });

  it('이미 세션이 있으면 쿠키를 새로 심지 않는다', async () => {
    const token = tokenOf(await createInvitationUrl());
    await db.user.create({ data: { id: 'newbie', name: '박신입' } });
    const cookie = await t.cookieFor('newbie');
    const other = await t.request().post(`/api/v1/invitations/${token}/accept`).set('Cookie', cookie).send({});
    expect(other.status).toBe(200);
    expect(other.headers['set-cookie']).toBeUndefined();
  });
});

describe('직원', () => {
  it('목록·상세·이력 조회', async () => {
    const list = await t.request().get('/api/v1/stores/store/members').set('Cookie', ownerCookie);
    expect(list.body.members.map((member: { name: string }) => member.name).sort()).toEqual(['김사장', '이알바']);
    const one = await t.request().get('/api/v1/stores/store/members/m-staff').set('Cookie', ownerCookie);
    expect(one.status).toBe(200);
    const events = await t.request().get('/api/v1/stores/store/members/m-staff/events').set('Cookie', ownerCookie);
    expect(Array.isArray(events.body.events)).toBe(true);
  });

  it('직원 비활성화 시 근무 중이면 409 MEMBER_HAS_OPEN_ATTENDANCE', async () => {
    await db.employmentTerms.create({
      data: {
        id: 'terms',
        membershipId: 'm-staff',
        version: 1,
        effectiveFrom: new Date('2026-11-01T00:00:00+09:00'),
        hourlyWage: 10320,
        contractStartDate: new Date('2026-11-01'),
        createdById: 'owner',
      },
    });
    await db.attendance.create({
      data: { id: 'working', storeId: 'store', membershipId: 'm-staff', termsId: 'terms', clockInAt: new Date() },
    });
    const res = await t
      .request()
      .patch('/api/v1/stores/store/members/m-staff')
      .set('Cookie', ownerCookie)
      .send({ status: 'INACTIVE' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('MEMBER_HAS_OPEN_ATTENDANCE');
  });
});

describe('근로조건', () => {
  it('근로조건 POST 최저임금 미달은 409 MINIMUM_WAGE_CONFIRM_REQUIRED', async () => {
    const res = await t
      .request()
      .post('/api/v1/stores/store/members/m-staff/employment-terms')
      .set('Cookie', ownerCookie)
      .send({ ...TERMS_BODY, hourlyWage: 5000 });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('MINIMUM_WAGE_CONFIRM_REQUIRED');
  });

  it('POST 후 GET 이력에 버전 1 이 보인다', async () => {
    const created = await t
      .request()
      .post('/api/v1/stores/store/members/m-staff/employment-terms')
      .set('Cookie', ownerCookie)
      .send(TERMS_BODY);
    expect(created.status).toBe(200);
    const history = await t
      .request()
      .get('/api/v1/stores/store/members/m-staff/employment-terms')
      .set('Cookie', ownerCookie);
    expect(history.body.history).toHaveLength(1);
  });
});
