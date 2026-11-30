import type { Request } from 'express';

/**
 * 세션 판정(`getSessionUserId`) 단위 테스트용 Express 요청. 헤더 이름은 Node 처럼 소문자,
 * `cookie` 헤더는 cookie-parser 처럼 `req.cookies` 로 푼다
 */
export function fakeRequest(headers: Record<string, string>): Request {
  const lowered = Object.fromEntries(Object.entries(headers).map(([name, value]) => [name.toLowerCase(), value]));
  const cookies = Object.fromEntries(
    (lowered.cookie ?? '')
      .split(';')
      .map((pair) => pair.trim())
      .filter(Boolean)
      .map((pair) => [pair.slice(0, pair.indexOf('=')), decodeURIComponent(pair.slice(pair.indexOf('=') + 1))]),
  );
  return { headers: lowered, cookies } as unknown as Request;
}
