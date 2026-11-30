import type { PrismaClient } from '@chulgeunkok/db';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { hashToken } from '@/server/crypto/hash-token';
import { createTestApp, type TestApp } from '@/testing/create-test-app';

import { AttendanceModule } from './attendance.module';

const QR_TOKEN = 'a'.repeat(43);
const KEY_A = '00000000-0000-4000-8000-000000000001';
const KEY_B = '00000000-0000-4000-8000-000000000002';
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const KST_OFFSET_HOURS = 9;
const BREAK_MINUTES = 30;
const SECONDS_PER_MINUTE = 60;

let t: TestApp;
let db: PrismaClient;
let ownerCookie: string;
let staffCookie: string;

// 지난주 근무 — 미래·35일 기한에 걸리지 않게 오늘 기준으로 잡는다
const lastWeek = (hour: number, minute = 0): Date => {
  const at = new Date(Date.now() - WEEK_MS);
  at.setUTCHours(hour - KST_OFFSET_HOURS, minute, 0, 0);
  return at;
};

beforeEach(async () => {
  t = await createTestApp({ imports: [AttendanceModule] });
  db = t.db;
  await db.user.createMany({
    data: [
      { id: 'owner', name: '김사장', phone: '+821000000001' },
      { id: 'staff', name: '이알바', phone: '+821000000002' },
    ],
  });
  await db.store.create({ data: { id: 'store', name: '골목카페', latitude: 37.5665, longitude: 126.978 } });
  await db.membership.createMany({
    data: [
      { id: 'm-owner', storeId: 'store', userId: 'owner', role: 'OWNER' },
      { id: 'm-staff', storeId: 'store', userId: 'staff', role: 'EMPLOYEE' },
    ],
  });
  await db.storeQrToken.create({ data: { storeId: 'store', tokenHash: hashToken(QR_TOKEN) } });
  await db.employmentTerms.create({
    data: {
      id: 'terms',
      membershipId: 'm-staff',
      version: 1,
      effectiveFrom: new Date('2026-01-01T00:00:00+09:00'),
      hourlyWage: 10320,
      contractStartDate: new Date('2026-01-01'),
      createdById: 'owner',
    },
  });
  ownerCookie = await t.cookieFor('owner');
  staffCookie = await t.cookieFor('staff');
});

afterEach(async () => {
  await t.close();
});

const seedAttendance = () =>
  db.attendance.create({
    data: {
      id: 'a1',
      storeId: 'store',
      membershipId: 'm-staff',
      termsId: 'terms',
      clockInAt: lastWeek(10),
      clockOutAt: lastWeek(15),
      status: 'CLOSED',
    },
  });

const punchBody = { qrToken: QR_TOKEN, expectedAction: 'CLOCK_IN', location: null };

describe('POST /api/v1/attendance/punch', () => {
  it('punch 에 Idempotency-Key 가 없으면 400, message "Idempotency-Key 헤더가 필요해요."', async () => {
    const res = await t.request().post('/api/v1/attendance/punch').set('Cookie', staffCookie).send(punchBody);
    expect(res.status).toBe(400);
    expect(res.body.error).toMatchObject({ code: 'VALIDATION_FAILED', message: 'Idempotency-Key 헤더가 필요해요.' });
  });

  it('같은 키로 다시 punch 하면 같은 응답, 다른 body 면 IDEMPOTENCY_KEY_REUSED', async () => {
    const send = (body: object, key: string) =>
      t.request().post('/api/v1/attendance/punch').set('Cookie', staffCookie).set('Idempotency-Key', key).send(body);

    const first = await send(punchBody, KEY_A);
    expect(first.status).toBe(200);
    const again = await send(punchBody, KEY_A);
    expect([again.status, again.body]).toEqual([200, first.body]);

    const reused = await send({ ...punchBody, expectedAction: 'CLOCK_OUT' }, KEY_A);
    expect(reused.body.error.code).toBe('IDEMPOTENCY_KEY_REUSED');
    expect(await db.attendance.count()).toBe(1);
  });

  it('다른 키로 출근을 또 하면 서비스 에러를 그대로 돌려준다', async () => {
    await t.request().post('/api/v1/attendance/punch').set('Cookie', staffCookie).set('Idempotency-Key', KEY_A).send(punchBody);
    const res = await t
      .request()
      .post('/api/v1/attendance/punch')
      .set('Cookie', staffCookie)
      .set('Idempotency-Key', KEY_B)
      .send(punchBody);
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.body.error.code).toBeTruthy();
  });
});

describe('출퇴근 조회·휴게', () => {
  it('punch-preview 는 출근을 제안한다', async () => {
    const res = await t
      .request()
      .get('/api/v1/attendance/punch-preview')
      .query({ qrToken: QR_TOKEN })
      .set('Cookie', staffCookie);
    expect(res.body).toMatchObject({ store: { name: '골목카페' }, nextAction: 'CLOCK_IN' });
  });

  it('current 는 근무 중이 아니면 attendance null', async () => {
    const res = await t.request().get('/api/v1/attendance/current').query({ storeId: 'store' }).set('Cookie', staffCookie);
    expect([res.status, res.body]).toEqual([200, { attendance: null }]);
  });

  it('출근 뒤 휴게 시작·종료가 된다', async () => {
    await t.request().post('/api/v1/attendance/punch').set('Cookie', staffCookie).set('Idempotency-Key', KEY_A).send(punchBody);
    const start = await t.request().post('/api/v1/attendance/break/start').set('Cookie', staffCookie).send({ storeId: 'store' });
    expect(start.status).toBe(200);
    const end = await t.request().post('/api/v1/attendance/break/end').set('Cookie', staffCookie).send({ storeId: 'store' });
    expect(end.status).toBe(200);
  });

  it('attendance/me 는 본인 기록을 돌려준다', async () => {
    const res = await t.request().get('/api/v1/attendance/me').query({ storeId: 'store' }).set('Cookie', staffCookie);
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('period');
    expect(res.body).toHaveProperty('summary');
  });
});

describe('PUT /api/v1/attendances/:attendanceId/breaks', () => {
  beforeEach(seedAttendance);
  const put = (body: unknown, cookie = ownerCookie) =>
    t.request().put('/api/v1/attendances/a1/breaks').set('Cookie', cookie).send(body as object);

  it('관리자가 휴게를 바꾸면 상세를 돌려준다', async () => {
    const res = await put({
      breaks: [{ startAt: lastWeek(12).toISOString(), endAt: lastWeek(12, BREAK_MINUTES).toISOString() }],
      reason: '휴게를 잘못 눌렀어요',
    });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      id: 'a1',
      breakSeconds: BREAK_MINUTES * SECONDS_PER_MINUTE,
      revisions: [{ after: { breaks: [{}] } }],
    });
  });

  it('사유가 없으면 400 VALIDATION_FAILED', async () => {
    const res = await put({ breaks: [], reason: '' });
    expect([res.status, res.body.error.code]).toEqual([400, 'VALIDATION_FAILED']);
  });

  it('직원이 부르면 403', async () => {
    const res = await put({ breaks: [], reason: '셀프' }, staffCookie);
    expect(res.status).toBe(403);
  });
});

describe('POST /api/v1/stores/:storeId/attendances', () => {
  const post = (body: unknown, cookie = ownerCookie) =>
    t.request().post('/api/v1/stores/store/attendances').set('Cookie', cookie).send(body as object);
  const validBody = (reason = 'QR을 못 찍음') => ({
    memberId: 'm-staff',
    clockInAt: lastWeek(10).toISOString(),
    clockOutAt: lastWeek(13).toISOString(),
    reason,
  });

  it('관리자가 근무를 추가하면 상세를 돌려준다', async () => {
    const res = await post(validBody());
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ memberId: 'm-staff', status: 'CLOSED', revisions: [{ before: null }] });
  });

  it('사유가 없으면 400 VALIDATION_FAILED', async () => {
    const res = await post(validBody(''));
    expect([res.status, res.body.error.code]).toEqual([400, 'VALIDATION_FAILED']);
  });

  it('직원이 부르면 403', async () => {
    const res = await post(validBody('셀프'), staffCookie);
    expect(res.status).toBe(403);
  });

  it('GET 은 매장 근태 목록을 돌려준다', async () => {
    await seedAttendance();
    const res = await t.request().get('/api/v1/stores/store/attendances').set('Cookie', ownerCookie);
    expect(res.status).toBe(200);
  });
});

describe('근태 상세·정정 요청', () => {
  beforeEach(seedAttendance);

  it('GET 상세와 PATCH 직접 수정이 된다', async () => {
    const detail = await t.request().get('/api/v1/attendances/a1').set('Cookie', ownerCookie);
    expect(detail.body).toMatchObject({ id: 'a1' });
    const patch = await t
      .request()
      .patch('/api/v1/attendances/a1')
      .set('Cookie', ownerCookie)
      .send({ clockOutAt: lastWeek(16).toISOString(), reason: '퇴근이 늦었어요' });
    expect(patch.status).toBe(200);
  });

  it('직원이 정정 요청을 만들고 취소하고, 관리자가 목록을 본다', async () => {
    const created = await t
      .request()
      .post('/api/v1/attendances/a1/correction-requests')
      .set('Cookie', staffCookie)
      .send({ type: 'TIME', proposedClockOutAt: lastWeek(16).toISOString(), reason: '퇴근을 못 찍었어요' });
    expect(created.status).toBe(200);
    const list = await t.request().get('/api/v1/stores/store/correction-requests').set('Cookie', ownerCookie);
    expect(list.body.requests).toHaveLength(1);
    const cancel = await t
      .request()
      .post(`/api/v1/correction-requests/${list.body.requests[0].id}/cancel`)
      .set('Cookie', staffCookie);
    expect(cancel.status).toBe(200);
  });

  it('반려 사유가 없으면 400, approve 는 본문 없이 json 만 보내도 된다', async () => {
    const created = await t
      .request()
      .post('/api/v1/attendances/a1/correction-requests')
      .set('Cookie', staffCookie)
      .send({ type: 'TIME', proposedClockOutAt: lastWeek(16).toISOString(), reason: '퇴근을 못 찍었어요' });
    const id = created.body.id;
    const reject = await t.request().post(`/api/v1/correction-requests/${id}/reject`).set('Cookie', ownerCookie).send({});
    expect(reject.status).toBe(400);
    const approve = await t.request().post(`/api/v1/correction-requests/${id}/approve`).set('Cookie', ownerCookie).send({});
    expect(approve.status).toBe(200);
  });

  it('revisions 는 501', async () => {
    const res = await t.request().get('/api/v1/attendances/a1/revisions').set('Cookie', ownerCookie);
    expect(res.status).toBe(501);
  });
});
