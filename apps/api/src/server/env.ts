const DEV_APP_ORIGIN = 'http://localhost:3020';

/**
 * 화면(web) 출처. QR·초대 링크·`/auth/restore` 리다이렉트를 이 기준으로 만든다.
 * Nest 는 프록시 뒤라 요청 Host 를 믿지 않는다. production 에서 없으면 기동하지 않는다
 */
export function getAppOrigin(): string {
  const origin = process.env.APP_ORIGIN;
  if (origin) return origin;
  if (process.env.NODE_ENV === 'production') throw new Error('APP_ORIGIN 환경 변수가 필요해요.');
  return DEV_APP_ORIGIN;
}
