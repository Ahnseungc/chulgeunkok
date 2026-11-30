import type { PrismaClient } from '@chulgeunkok/db';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createTestApp, type TestApp } from '@/testing/create-test-app';

import { StoreModule } from './store.module';

const APP_ORIGIN = 'https://kok.test';
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(8)]);
const PNG_URL = `data:image/png;base64,${PNG.toString('base64')}`;
const LOGO_MAX_BYTES = 200 * 1024;
const CREATE_BODY = {
  name: '골목카페',
  address: '서울 마포구 망원로 1',
  latitude: 37.5556,
  longitude: 126.9019,
  payPeriodStartDay: 1,
  headcountBand: 'UNDER_5',
};

let t: TestApp;
let db: PrismaClient;
let ownerCookie: string;

beforeEach(async () => {
  vi.stubEnv('APP_ORIGIN', APP_ORIGIN);
  t = await createTestApp({ imports: [StoreModule] });
  db = t.db;
  await db.user.createMany({
    data: [
      { id: 'owner', name: '김사장', phone: '+821000000001' },
      { id: 'other', name: '이사장', phone: '+821000000002' },
    ],
  });
  ownerCookie = await t.cookieFor('owner');
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await t.close();
});

const createStore = async (): Promise<{ storeId: string; qrUrl: string }> => {
  const res = await t.request().post('/api/v1/stores').set('Cookie', ownerCookie).send(CREATE_BODY);
  expect(res.status).toBe(200);
  return { storeId: res.body.store.id, qrUrl: res.body.qr.url };
};

describe('매장 생성·QR 링크', () => {
  it('POST stores 의 QR 링크는 APP_ORIGIN 으로 시작한다', async () => {
    const { qrUrl } = await createStore();
    expect(qrUrl.startsWith(`${APP_ORIGIN}/`)).toBe(true);
    expect(qrUrl).not.toContain('localhost:3021');
  });

  it('QR 조회 링크는 APP_ORIGIN 으로 시작한다', async () => {
    const { storeId } = await createStore();
    await t.request().post(`/api/v1/stores/${storeId}/qr/rotate`).set('Cookie', ownerCookie);
    const res = await t.request().get(`/api/v1/stores/${storeId}/qr`).set('Cookie', ownerCookie);
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(JSON.stringify(res.body)).toContain(`${APP_ORIGIN}/`);
    expect(JSON.stringify(res.body)).not.toContain('localhost:3021');
  });

  it('qr/rotate 링크도 APP_ORIGIN 으로 시작한다', async () => {
    const { storeId } = await createStore();
    const res = await t.request().post(`/api/v1/stores/${storeId}/qr/rotate`).set('Cookie', ownerCookie);
    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).toContain(`${APP_ORIGIN}/`);
    expect(JSON.stringify(res.body)).not.toContain('localhost:3021');
  });

  it('구성원이 아닌 사용자는 404 NOT_FOUND 바디', async () => {
    const { storeId } = await createStore();
    const cookie = await t.cookieFor('other');
    const res = await t.request().get(`/api/v1/stores/${storeId}/settings`).set('Cookie', cookie);
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('GET stores 는 501 NOT_IMPLEMENTED', async () => {
    const res = await t.request().get('/api/v1/stores').set('Cookie', ownerCookie);
    expect(res.status).toBe(501);
    expect(res.body.error.code).toBe('NOT_IMPLEMENTED');
  });
});

describe('매장 조회·설정', () => {
  it('요약·설정·신고 이력·대시보드를 돌려준다', async () => {
    const { storeId } = await createStore();
    const get = (path: string) => t.request().get(`/api/v1/stores/${storeId}${path}`).set('Cookie', ownerCookie);
    expect((await get('')).status).toBe(200);
    expect((await get('/settings')).status).toBe(200);
    const history = await get('/headcount-declarations');
    expect(history.status).toBe(200);
    expect(Array.isArray(history.body.history)).toBe(true);
    expect((await get('/dashboard')).status).toBe(200);
  });

  it('PATCH 는 정산 시작일을 바꾸고 headcount 신고를 받는다', async () => {
    const { storeId } = await createStore();
    const patch = await t.request().patch(`/api/v1/stores/${storeId}`).set('Cookie', ownerCookie).send({ payPeriodStartDay: 21 });
    expect(patch.status).toBe(200);
    const declare = await t
      .request()
      .post(`/api/v1/stores/${storeId}/headcount-declarations`)
      .set('Cookie', ownerCookie)
      .send({ band: 'FIVE_OR_MORE', effectiveFrom: new Date().toISOString().slice(0, 10) });
    expect(declare.status).toBe(200);
  });

  it('사장님이 아닌 구성원은 403 FORBIDDEN 바디', async () => {
    const { storeId } = await createStore();
    await db.membership.create({ data: { storeId, userId: 'other', role: 'EMPLOYEE', status: 'ACTIVE' } });
    const cookie = await t.cookieFor('other');
    const res = await t.request().get(`/api/v1/stores/${storeId}/qr-design`).set('Cookie', cookie);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });
});

describe('외부 연동 라우트', () => {
  it('places/search 는 개발 대체 결과를 돌려준다', async () => {
    const res = await t.request().get('/api/v1/places/search').query({ query: '카페' }).set('Cookie', ownerCookie);
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.places)).toBe(true);
  });

  it('business-registrations/verify 는 체크섬이 틀리면 에러 바디', async () => {
    const res = await t
      .request()
      .post('/api/v1/business-registrations/verify')
      .set('Cookie', ownerCookie)
      .send({ businessNumber: '1234567890' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('BUSINESS_NUMBER_INVALID');
  });
});

describe('QR 디자인', () => {
  it('디자인을 저장하고 읽는다', async () => {
    const { storeId } = await createStore();
    const body = { layout: 'STICKER', color: 'blue', title: '내 카페', message: '' };
    const put = await t.request().put(`/api/v1/stores/${storeId}/qr-design`).set('Cookie', ownerCookie).send(body);
    expect(put.status).toBe(200);
    const get = await t.request().get(`/api/v1/stores/${storeId}/qr-design`).set('Cookie', ownerCookie);
    expect(get.body).toMatchObject({ ...body, saved: true });
  });

  it('로고 PUT 은 280KB data URL 을 받는다', async () => {
    const { storeId } = await createStore();
    const bigUrl = `data:image/png;base64,${Buffer.concat([PNG, Buffer.alloc(LOGO_MAX_BYTES - PNG.length)]).toString('base64')}`;
    expect(bigUrl.length).toBeGreaterThan(250 * 1024);
    const res = await t.request().put(`/api/v1/stores/${storeId}/qr-design/logo`).set('Cookie', ownerCookie).send({ dataUrl: bigUrl });
    expect(res.status).toBe(200);
    expect(res.body.hasLogo).toBe(true);
  });

  it('로고 GET 은 바이트·content-type·cache-control: no-store', async () => {
    const { storeId } = await createStore();
    await t.request().put(`/api/v1/stores/${storeId}/qr-design/logo`).set('Cookie', ownerCookie).send({ dataUrl: PNG_URL });
    const res = await t
      .request()
      .get(`/api/v1/stores/${storeId}/qr-design/logo`)
      .set('Cookie', ownerCookie)
      .buffer(true)
      .parse((r, cb) => {
        const chunks: Buffer[] = [];
        r.on('data', (c: Buffer) => chunks.push(c));
        r.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('image/png');
    expect(res.headers['cache-control']).toBe('no-store');
    expect((res.body as Buffer).equals(PNG)).toBe(true);
  });

  it('로고가 없으면 404, 삭제 후에도 404', async () => {
    const { storeId } = await createStore();
    const url = `/api/v1/stores/${storeId}/qr-design/logo`;
    expect((await t.request().get(url).set('Cookie', ownerCookie)).status).toBe(404);
    await t.request().put(url).set('Cookie', ownerCookie).send({ dataUrl: PNG_URL });
    const del = await t.request().delete(url).set('Cookie', ownerCookie);
    expect(del.status).toBe(200);
    expect(del.body.hasLogo).toBe(false);
    expect((await t.request().get(url).set('Cookie', ownerCookie)).status).toBe(404);
  });
});
