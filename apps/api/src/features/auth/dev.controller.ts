import { DEV_USERS, type DevUserId } from '@chulgeunkok/domain/dev/model/dev-screens';
import { Controller, HttpCode, Post, Query, Res } from '@nestjs/common';
import { serialize } from 'cookie';
import type { Response } from 'express';

import { Public } from '@/server/http/public.decorator';

import { DEVICE_COOKIE } from './server/device';

const DEV_USER_COOKIE = 'dev_user_id';
const EXPIRED = new Date(0);

const isDevUserId = (value: unknown): value is DevUserId =>
  typeof value === 'string' && Object.hasOwn(DEV_USERS, value);

/** Next `cookies.delete` 와 같은 결과: 빈 값 + 1970 Expires + Path=/ */
const deleteCookie = (res: Response, name: string) =>
  res.append('Set-Cookie', serialize(name, '', { expires: EXPIRED, path: '/' }));

@Controller()
export class DevController {
  /**
   * 개발 전용 로그인 전환 (/dev 화면 목록용). `as` 사용자로 `dev_user_id` 쿠키를 심는다. `as` 가 없으면 로그아웃.
   * 기기 세션 쿠키는 dev 쿠키보다 우선이라 함께 지운다.
   * ponytail: 리다이렉트(307)로 화면까지 보내면 앱 WebView 가 이동을 놓쳐서, 쿠키만 심고 이동은 호출한 쪽이 한다.
   * production 에서는 404, DEV_AUTH=1 이 아니면 dev 쿠키가 무시되므로 409 (server/auth/session.ts)
   */
  @Public()
  @Post('api/dev/login')
  @HttpCode(204)
  login(@Query('as') as: unknown, @Res() res: Response): void {
    if (process.env.NODE_ENV === 'production') {
      res.status(404).end();
      return;
    }
    if (process.env.DEV_AUTH !== '1') {
      res.status(409).json({
        error: { code: 'DEV_AUTH_DISABLED', message: 'apps/web/.env 에 DEV_AUTH="1" 을 넣고 dev 서버를 다시 켜 주세요.' },
      });
      return;
    }

    deleteCookie(res, DEVICE_COOKIE);
    if (isDevUserId(as)) res.append('Set-Cookie', serialize(DEV_USER_COOKIE, as, { path: '/', sameSite: 'lax' }));
    else deleteCookie(res, DEV_USER_COOKIE);
    res.status(204).end();
  }
}
