import type { PrismaClient } from '@chulgeunkok/db';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createTestApp, type TestApp } from '@/testing/create-test-app';

import { createHandoffCode } from './server/handoff-service';
import { sendOtp } from './server/otp-service';
import { AuthModule } from './auth.module';

const PHONE = '+821012345678';
const LOCAL_PHONE = '01012345678';
const APP_ORIGIN = 'http://localhost:3020';

let t: TestApp;
let db: PrismaClient;

beforeEach(async () => {
  vi.stubEnv('APP_ORIGIN', APP_ORIGIN);
  t = await createTestApp({ imports: [AuthModule] });
  db = t.db;
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await t.close();
});

const setCookies = (res: { headers: Record<string, unknown> }): string[] =>
  (res.headers['set-cookie'] as string[] | undefined) ?? [];

const createUser = (id = 'u1', name = '홍길동') =>
  db.user.create({ data: { id, name, phone: id === 'u1' ? PHONE : `+82100000${id.length}` } });

/** 실제 문자 발송 없이 검증용 코드를 얻는다 */
const issueOtpCode = async (phone = PHONE): Promise<string> => {
  const result = await sendOtp(db, { phone, now: new Date(), sender: { isDev: true, async send() {} } });
  return result.devCode ?? '';
};

describe('POST /api/v1/auth/otp', () => {
  it('otp/send 는 200 으로 응답한다', async () => {
    const res = await t.request().post('/api/v1/auth/otp/send').send({ phone: LOCAL_PHONE });
    expect(res.status).toBe(200);
  });

  it('otp/verify 성공은 { needsName } 과 ck_device 쿠키', async () => {
    await createUser();
    const code = await issueOtpCode();
    const res = await t.request().post('/api/v1/auth/otp/verify').send({ phone: LOCAL_PHONE, code });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ needsName: false });
    expect(setCookies(res).some((c) => c.startsWith('ck_device=') && c.includes('HttpOnly'))).toBe(true);
  });

  it('otp/verify 코드가 틀리면 쿠키 없이 에러 바디', async () => {
    await createUser();
    await issueOtpCode();
    const res = await t.request().post('/api/v1/auth/otp/verify').send({ phone: LOCAL_PHONE, code: '000000' });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.body.error.code).toBeTypeOf('string');
    expect(setCookies(res)).toEqual([]);
  });
});

describe('POST /api/v1/auth/logout', () => {
  it('logout 은 기기를 폐기하고 쿠키를 지운다', async () => {
    await createUser();
    const cookie = await t.cookieFor('u1');
    const res = await t.request().post('/api/v1/auth/logout').set('Cookie', cookie);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
    expect(setCookies(res).some((c) => c.startsWith('ck_device=;') && c.includes('Max-Age=0'))).toBe(true);
    const device = await db.deviceCredential.findFirstOrThrow({ where: { userId: 'u1' } });
    expect(device.revokedAt).not.toBeNull();
  });

  it('쿠키가 없어도 200 으로 쿠키만 지운다', async () => {
    const res = await t.request().post('/api/v1/auth/logout');
    expect(res.status).toBe(200);
    expect(setCookies(res)).toHaveLength(1);
  });
});

describe('handoff', () => {
  it('handoff 로 만든 코드를 redeem 하면 새 기기 토큰을 본문으로 돌려준다', async () => {
    await createUser();
    const cookie = await t.cookieFor('u1');
    const issued = await t.request().post('/api/v1/auth/handoff').set('Cookie', cookie);
    expect(issued.status).toBe(200);
    const redeemed = await t.request().post('/api/v1/auth/handoff/redeem').send({ code: issued.body.code });
    expect(redeemed.status).toBe(200);
    expect(redeemed.body.deviceToken).toBeTypeOf('string');
  });

  it('handoff 는 세션이 없으면 401', async () => {
    const res = await t.request().post('/api/v1/auth/handoff');
    expect(res.status).toBe(401);
  });
});

describe('GET /auth/restore', () => {
  it('auth/restore 는 307 로 APP_ORIGIN + next 로 보내고 쿠키를 심는다', async () => {
    await createUser();
    const { code } = await createHandoffCode(db, { userId: 'u1', now: new Date() });
    const res = await t.request().get('/auth/restore').query({ code, next: '/owner' });
    expect(res.status).toBe(307);
    expect(res.headers.location).toBe(`${APP_ORIGIN}/owner`);
    expect(setCookies(res).some((c) => c.startsWith('ck_device='))).toBe(true);
  });

  it('코드가 틀려도 307, 쿠키 없음', async () => {
    const res = await t.request().get('/auth/restore').query({ code: 'ZZZZZZZZ', next: '/owner' });
    expect(res.status).toBe(307);
    expect(res.headers.location).toBe(`${APP_ORIGIN}/owner`);
    expect(setCookies(res)).toEqual([]);
  });

  it('next 가 외부 주소면 safeRestorePath 기본 경로로', async () => {
    const res = await t.request().get('/auth/restore').query({ next: '//evil.com' });
    expect(res.status).toBe(307);
    expect(res.headers.location?.startsWith(`${APP_ORIGIN}/`)).toBe(true);
    expect(res.headers.location ?? '').not.toContain('evil.com');
  });
});

describe('POST /api/dev/login', () => {
  it('production 에서는 빈 바디 404', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    const res = await t.request().post('/api/dev/login');
    expect(res.status).toBe(404);
    expect(res.text).toBe('');
  });

  it('DEV_AUTH≠1 이면 409 DEV_AUTH_DISABLED', async () => {
    vi.stubEnv('DEV_AUTH', '');
    const res = await t.request().post('/api/dev/login');
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('DEV_AUTH_DISABLED');
  });

  it('as 가 있으면 204 + dev_user_id 쿠키, 기기 쿠키는 지운다', async () => {
    vi.stubEnv('DEV_AUTH', '1');
    const res = await t.request().post('/api/dev/login').query({ as: 'owner' });
    expect(res.status).toBe(204);
    const cookies = setCookies(res);
    expect(cookies.some((c) => c.startsWith('dev_user_id=owner') && c.includes('Path=/'))).toBe(true);
    expect(cookies.some((c) => c.startsWith('ck_device=;') && c.includes('Expires=Thu, 01 Jan 1970'))).toBe(true);
  });

  it('as 가 없으면 dev_user_id 도 지운다', async () => {
    vi.stubEnv('DEV_AUTH', '1');
    const res = await t.request().post('/api/dev/login');
    expect(res.status).toBe(204);
    expect(setCookies(res).some((c) => c.startsWith('dev_user_id=;') && c.includes('Expires=Thu, 01 Jan 1970'))).toBe(true);
  });
});

describe('POST /api/v1/push-tokens', () => {
  it('push-tokens 는 Bearer 기기 토큰이 없으면 web 과 같은 에러', async () => {
    const res = await t.request().post('/api/v1/push-tokens').send({ token: 'abc', platform: 'ios' });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHENTICATED');
  });
});

describe('/api/v1/me', () => {
  it('me GET 은 세션 사용자', async () => {
    await createUser();
    const cookie = await t.cookieFor('u1');
    const res = await t.request().get('/api/v1/me').set('Cookie', cookie);
    expect(res.status).toBe(200);
    expect(res.body.user.name).toBe('홍길동');
  });

  it('me PATCH 는 이름을 바꾼다', async () => {
    await createUser();
    const cookie = await t.cookieFor('u1');
    const res = await t.request().patch('/api/v1/me').set('Cookie', cookie).send({ name: '김철수' });
    expect(res.status).toBe(200);
    expect((await db.user.findUniqueOrThrow({ where: { id: 'u1' } })).name).toBe('김철수');
  });

  it('me 는 세션이 없으면 401', async () => {
    expect((await t.request().get('/api/v1/me')).status).toBe(401);
  });
});
