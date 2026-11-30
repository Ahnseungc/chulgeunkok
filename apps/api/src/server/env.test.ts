import { afterEach, describe, expect, it, vi } from 'vitest';

import { getAppOrigin } from './env';

describe('getAppOrigin', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('production 에서 APP_ORIGIN 이 없으면 throw', () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('APP_ORIGIN', '');
    expect(() => getAppOrigin()).toThrow('APP_ORIGIN');
  });

  it('개발 기본값은 http://localhost:3020', () => {
    vi.stubEnv('APP_ORIGIN', '');
    expect(getAppOrigin()).toBe('http://localhost:3020');
  });

  it('APP_ORIGIN 이 있으면 그 값을 쓴다', () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('APP_ORIGIN', 'https://chulgeunkok.app');
    expect(getAppOrigin()).toBe('https://chulgeunkok.app');
  });

  it('끝 슬래시를 떼어 origin 으로 정규화한다', () => {
    vi.stubEnv('APP_ORIGIN', 'https://chulgeunkok.app/');
    expect(getAppOrigin()).toBe('https://chulgeunkok.app');
  });

  it('URL 이 아닌 APP_ORIGIN 이면 throw', () => {
    vi.stubEnv('APP_ORIGIN', 'chulgeunkok.app');
    expect(() => getAppOrigin()).toThrow('APP_ORIGIN');
  });

  it.each(['localhost:3020', 'chulgeunkok.app:443', 'mailto:a@b'])('http(s) 가 아닌 APP_ORIGIN(%s)이면 throw', (value) => {
    vi.stubEnv('APP_ORIGIN', value);
    expect(() => getAppOrigin()).toThrow('APP_ORIGIN');
  });
});
