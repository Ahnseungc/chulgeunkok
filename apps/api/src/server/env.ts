const DEV_APP_ORIGIN = 'http://localhost:3020';

/**
 * 화면(web) 출처. QR·초대 링크·`/auth/restore` 리다이렉트를 이 기준으로 만든다.
 * Nest 는 프록시 뒤라 요청 Host 를 믿지 않는다. production 에서 없으면 기동하지 않는다
 */
export function getAppOrigin(): string {
  const origin = process.env.APP_ORIGIN;
  if (origin) return parseOrigin(origin);
  if (process.env.NODE_ENV === 'production') throw new Error('APP_ORIGIN 환경 변수가 필요해요.');
  return DEV_APP_ORIGIN;
}

/** 끝 슬래시·경로를 떼어 origin 으로 정규화한다. URL 이 아니면 기동을 멈춘다 */
function parseOrigin(value: string): string {
  try {
    return new URL(value).origin;
  } catch {
    throw new Error(`APP_ORIGIN 이 올바른 URL 이 아니에요: ${value}`);
  }
}
