import type { Response } from 'express';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { clearDeviceCookie, setDeviceCookie } from './device-cookie';

const capture = (run: (res: Response) => void): string => {
  const append = vi.fn();
  run({ append } as unknown as Response);
  expect(append).toHaveBeenCalledTimes(1);
  expect(append.mock.calls[0]?.[0]).toBe('Set-Cookie');
  return append.mock.calls[0]?.[1] as string;
};

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('device-cookie', () => {
  it('심기는 HttpOnly; Path=/; SameSite=Lax; Max-Age=34560000, Expires 없음', () => {
    vi.stubEnv('NODE_ENV', 'test');
    const header = capture((res) => setDeviceCookie(res, 'tok'));
    const [pair, ...attributes] = header.split('; ');
    expect(pair).toBe('ck_device=tok');
    expect([...attributes].sort()).toEqual(['HttpOnly', 'Max-Age=34560000', 'Path=/', 'SameSite=Lax']);
  });

  it('production 이면 Secure', () => {
    vi.stubEnv('NODE_ENV', 'production');
    expect(capture((res) => setDeviceCookie(res, 'tok')).split('; ')).toContain('Secure');
  });

  it('지우기는 Max-Age=0; Path=/; HttpOnly', () => {
    const [pair, ...attributes] = capture((res) => clearDeviceCookie(res)).split('; ');
    expect(pair).toBe('ck_device=');
    expect([...attributes].sort()).toEqual(['HttpOnly', 'Max-Age=0', 'Path=/']);
  });
});
