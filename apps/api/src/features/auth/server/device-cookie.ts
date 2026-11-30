import { DEVICE_COOKIE } from '@chulgeunkok/app-bridge';
import { serialize } from 'cookie';
import type { Response } from 'express';

const DEVICE_COOKIE_MAX_AGE_SECONDS = 400 * 24 * 60 * 60; // 브라우저 상한

/** web `setDeviceCookie`(Next ResponseCookies)와 같은 속성으로 심는다 */
export function setDeviceCookie(res: Response, token: string): void {
  res.append(
    'Set-Cookie',
    serialize(DEVICE_COOKIE, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      // QR·NFC로 열리는 첫 요청에도 실려야 한다
      sameSite: 'lax',
      maxAge: DEVICE_COOKIE_MAX_AGE_SECONDS,
      path: '/',
    }),
  );
}

export function clearDeviceCookie(res: Response): void {
  res.append('Set-Cookie', serialize(DEVICE_COOKIE, '', { httpOnly: true, maxAge: 0, path: '/' }));
}
