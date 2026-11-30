import { ERROR_CODES } from '@chulgeunkok/domain/error-codes';
import { Body, Controller, Delete, ForbiddenException, Get, HttpCode, Post } from '@nestjs/common';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { createTestApp, type TestApp } from '@/testing/create-test-app';

import { ApiError } from './api-error';
import { Public } from './public.decorator';
import { UserId } from './user-id.decorator';
import { ZodBody, ZodQuery } from './zod-params';

const NameBody = z.object({ name: z.string() });
const RepeatedQuery = z.object({ a: z.string() });
const INVALID_JSON_MESSAGE = '요청 본문이 올바른 JSON이 아니에요.';
const OVER_ONE_MB = 1024 * 1024 + 1;

/** 공통 HTTP 계약 고정용. AppModule 에는 넣지 않는다 */
@Controller('api/v1/__test')
class TestController {
  @Get('me')
  me(@UserId() userId: string) {
    return { userId };
  }

  @Public()
  @Get('public')
  open() {
    return { ok: true };
  }

  @Public()
  @Post('echo')
  @HttpCode(200)
  echo(@ZodBody(NameBody) body: z.infer<typeof NameBody>) {
    return body;
  }

  @Public()
  @Post('created')
  @HttpCode(200)
  created(@Body() _body: unknown) {
    return { created: true };
  }

  @Public()
  @Get('query')
  query(@ZodQuery(RepeatedQuery) query: z.infer<typeof RepeatedQuery>) {
    return query;
  }

  @Public()
  @Get('api-error')
  apiError() {
    throw new ApiError('PUNCH_TOO_SOON');
  }

  @Public()
  @Get('boom')
  boom() {
    throw new Error('db password=secret');
  }

  @Public()
  @Get('forbidden')
  forbidden() {
    throw new ForbiddenException();
  }

  @Public()
  @Get('thirdparty-status')
  thirdPartyStatus() {
    throw Object.assign(new Error('x'), { status: 404 });
  }

  @Public()
  @Delete('only-delete')
  onlyDelete() {
    return { ok: true };
  }
}

let t: TestApp;

beforeAll(async () => {
  t = await createTestApp({ controllers: [TestController] });
  await t.db.user.create({ data: { id: 'staff', name: '이알바' } });
});

afterAll(async () => {
  await t.close();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

const postJson = (path: string, body: string) =>
  t.request().post(path).set('content-type', 'application/json').send(body);

describe('HTTP 공통 계약', () => {
  it('응답에 ETag 를 붙이지 않는다', async () => {
    const res = await t.request().get('/api/v1/__test/public');
    expect([res.status, res.headers.etag]).toEqual([200, undefined]);
  });

  it('세션이 없으면 401 UNAUTHENTICATED', async () => {
    const res = await t.request().get('/api/v1/__test/me');
    expect([res.status, res.body.error.code]).toEqual([401, 'UNAUTHENTICATED']);
  });

  it('ck_device 쿠키면 userId 를 넘긴다', async () => {
    const res = await t.request().get('/api/v1/__test/me').set('cookie', await t.cookieFor('staff'));
    expect([res.status, res.body]).toEqual([200, { userId: 'staff' }]);
  });

  it('Authorization Bearer 기기 토큰도 받는다', async () => {
    const token = (await t.cookieFor('staff')).split('=')[1];
    const res = await t.request().get('/api/v1/__test/me').set('authorization', `Bearer ${token}`);
    expect([res.status, res.body]).toEqual([200, { userId: 'staff' }]);
  });

  it('DEV_AUTH=1이면 x-dev-user-id 를 사용자로 쓴다', async () => {
    vi.stubEnv('DEV_AUTH', '1');
    const res = await t.request().get('/api/v1/__test/me').set('x-dev-user-id', 'u1');
    expect([res.status, res.body]).toEqual([200, { userId: 'u1' }]);
  });

  it('DEV_AUTH=1이면 dev_user_id 쿠키도 사용자로 쓴다', async () => {
    vi.stubEnv('DEV_AUTH', '1');
    const res = await t.request().get('/api/v1/__test/me').set('cookie', 'dev_user_id=u2');
    expect([res.status, res.body]).toEqual([200, { userId: 'u2' }]);
  });

  it('production 에서는 DEV_AUTH=1이어도 x-dev-user-id·dev_user_id 를 무시한다', async () => {
    vi.stubEnv('DEV_AUTH', '1');
    vi.stubEnv('NODE_ENV', 'production');
    const res = await t
      .request()
      .get('/api/v1/__test/me')
      .set('x-dev-user-id', 'u1')
      .set('cookie', 'dev_user_id=u2');
    expect([res.status, res.body.error.code]).toEqual([401, 'UNAUTHENTICATED']);
  });

  it('DEV_AUTH 가 꺼져 있으면 x-dev-user-id 를 무시한다', async () => {
    vi.stubEnv('DEV_AUTH', '0');
    const res = await t.request().get('/api/v1/__test/me').set('x-dev-user-id', 'u1');
    expect(res.status).toBe(401);
  });

  it('body 검증 실패는 400 VALIDATION_FAILED, details 는 flatten 결과', async () => {
    const res = await postJson('/api/v1/__test/echo', '{"name":1}');
    const expected = NameBody.safeParse({ name: 1 }).error?.flatten();
    expect([res.status, res.body]).toEqual([
      400,
      { error: { code: 'VALIDATION_FAILED', message: ERROR_CODES.VALIDATION_FAILED.message, details: expected } },
    ]);
  });

  it('JSON 아닌 본문은 400, message 는 "요청 본문이 올바른 JSON이 아니에요."', async () => {
    const res = await postJson('/api/v1/__test/echo', 'not-json');
    expect([res.status, res.body.error.code, res.body.error.message]).toEqual([
      400,
      'VALIDATION_FAILED',
      INVALID_JSON_MESSAGE,
    ]);
  });

  it('본문 없이 보내도 400 VALIDATION_FAILED', async () => {
    const res = await t.request().post('/api/v1/__test/echo');
    expect([res.status, res.body.error.code, res.body.error.message]).toEqual([
      400,
      'VALIDATION_FAILED',
      INVALID_JSON_MESSAGE,
    ]);
  });

  it('지원하지 않는 charset 본문은 500 이 아니라 400 VALIDATION_FAILED', async () => {
    const res = await t
      .request()
      .post('/api/v1/__test/echo')
      .set('content-type', 'application/json; charset=koi8-r')
      .send('{"name":"a"}');
    expect([res.status, res.body.error.code, res.body.error.message]).toEqual([
      400,
      'VALIDATION_FAILED',
      INVALID_JSON_MESSAGE,
    ]);
  });

  it('지원하지 않는 content-encoding 본문은 500 이 아니라 400 VALIDATION_FAILED', async () => {
    const res = await t
      .request()
      .post('/api/v1/__test/echo')
      .set('content-type', 'application/json')
      .set('content-encoding', 'koi8')
      .send('{"name":"a"}');
    expect([res.status, res.body.error.code]).toEqual([400, 'VALIDATION_FAILED']);
  });

  it('압축 해제에 실패하는 content-encoding: br 본문도 400 VALIDATION_FAILED', async () => {
    const res = await t
      .request()
      .post('/api/v1/__test/echo')
      .set('content-type', 'application/json')
      .set('content-encoding', 'br')
      .send('{"name":"a"}');
    expect([res.status, res.body.error.code]).toEqual([400, 'VALIDATION_FAILED']);
  });

  it('x-powered-by 헤더를 내보내지 않는다', async () => {
    const res = await t.request().get('/api/v1/__test/public');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('?a=1&a=2 는 a=2 로 검증된다', async () => {
    const res = await t.request().get('/api/v1/__test/query?a=1&a=2');
    expect([res.status, res.body]).toEqual([200, { a: '2' }]);
  });

  it('ApiError 는 ERROR_CODES 의 상태·문구로 응답', async () => {
    const res = await t.request().get('/api/v1/__test/api-error');
    expect([res.status, res.body.error]).toEqual([
      ERROR_CODES.PUNCH_TOO_SOON.status,
      { code: 'PUNCH_TOO_SOON', message: ERROR_CODES.PUNCH_TOO_SOON.message },
    ]);
  });

  it('알 수 없는 예외는 500 INTERNAL', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await t.request().get('/api/v1/__test/boom');
    consoleError.mockRestore();
    expect([res.status, res.body.error.code, JSON.stringify(res.body).includes('secret')]).toEqual([
      500,
      'INTERNAL',
      false,
    ]);
  });

  it('Nest 4xx 예외는 JSON 문구가 아닌 VALIDATION_FAILED', async () => {
    const res = await t.request().get('/api/v1/__test/forbidden');
    expect([res.status, res.body]).toEqual([
      400,
      { error: { code: 'VALIDATION_FAILED', message: ERROR_CODES.VALIDATION_FAILED.message } },
    ]);
  });

  it('status 를 가진 일반 Error 는 500 INTERNAL', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await t.request().get('/api/v1/__test/thirdparty-status');
    const logged = consoleError.mock.calls.length;
    consoleError.mockRestore();
    expect([res.status, res.body.error.code, logged]).toEqual([500, 'INTERNAL', 1]);
  });

  it('POST 성공은 201 이 아니라 200', async () => {
    const res = await postJson('/api/v1/__test/created', '{}');
    expect([res.status, res.body]).toEqual([200, { created: true }]);
  });

  it('없는 경로는 404 NOT_FOUND JSON', async () => {
    const res = await t.request().get('/api/v1/__nothing');
    expect([res.status, res.body]).toEqual([
      404,
      { error: { code: 'NOT_FOUND', message: ERROR_CODES.NOT_FOUND.message } },
    ]);
  });

  it('틀린 메서드도 404 NOT_FOUND JSON', async () => {
    const res = await t.request().get('/api/v1/__test/only-delete');
    expect([res.status, res.body.error.code]).toEqual([404, 'NOT_FOUND']);
  });

  it('1MB 넘는 본문은 400 VALIDATION_FAILED', async () => {
    const res = await postJson('/api/v1/__test/echo', JSON.stringify({ name: 'x'.repeat(OVER_ONE_MB) }));
    expect([res.status, res.body.error.code]).toEqual([400, 'VALIDATION_FAILED']);
  });

  it('@Public() 라우트는 세션 없이 200', async () => {
    const res = await t.request().get('/api/v1/__test/public');
    expect([res.status, res.body]).toEqual([200, { ok: true }]);
  });
});
