import type { ExecutionContext } from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CronGuard } from './cron.guard';

const contextWith = (authorization?: string) =>
  ({
    switchToHttp: () => ({ getRequest: () => ({ headers: authorization ? { authorization } : {} }) }),
  }) as unknown as ExecutionContext;

const guard = new CronGuard();

describe('CronGuard', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('비밀값이 설정되지 않았으면 맞는 모양이어도 UNAUTHENTICATED', () => {
    vi.stubEnv('CRON_SECRET', '');
    expect(() => guard.canActivate(contextWith('Bearer '))).toThrow(expect.objectContaining({ code: 'UNAUTHENTICATED' }));
  });

  it('비밀값이 틀리거나 헤더가 없으면 UNAUTHENTICATED', () => {
    vi.stubEnv('CRON_SECRET', 's3cret');
    const unauthenticated = expect.objectContaining({ code: 'UNAUTHENTICATED' });
    expect(() => guard.canActivate(contextWith('Bearer s3crex'))).toThrow(unauthenticated);
    expect(() => guard.canActivate(contextWith())).toThrow(unauthenticated);
  });

  it('비밀값이 맞으면 통과', () => {
    vi.stubEnv('CRON_SECRET', 's3cret');
    expect(guard.canActivate(contextWith('Bearer s3cret'))).toBe(true);
  });
});
