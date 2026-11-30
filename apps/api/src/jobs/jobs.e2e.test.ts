import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createTestApp, type TestApp } from '@/testing/create-test-app';

import { JobsModule } from './jobs.module';

const CRON_SECRET = 'cron-secret';
const JOB_RESULT_KEYS: Record<string, string[]> = {
  'missing-clock-out': ['checked', 'transitioned'],
  'daily-reviews': ['absences', 'reevaluated'],
  'payslip-drafts': ['stores', 'created', 'updated', 'failed'],
  'shift-reminders': ['due', 'sent', 'skipped', 'failed'],
};

let t: TestApp;

beforeEach(async () => {
  vi.spyOn(console, 'info').mockImplementation(() => undefined);
  vi.stubEnv('CRON_SECRET', CRON_SECRET);
  t = await createTestApp({ imports: [JobsModule] });
});

afterEach(async () => {
  await t.close();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('내부 배치 /api/internal/jobs/:job', () => {
  it('CRON_SECRET 이 없으면 401', async () => {
    vi.stubEnv('CRON_SECRET', '');
    const res = await t.request().get('/api/internal/jobs/missing-clock-out').set('authorization', 'Bearer ');
    expect([res.status, res.body.error.code]).toEqual([401, 'UNAUTHENTICATED']);
  });

  it('틀린 Bearer 는 401', async () => {
    const res = await t.request().get('/api/internal/jobs/missing-clock-out').set('authorization', 'Bearer wrong');
    expect([res.status, res.body.error.code]).toEqual([401, 'UNAUTHENTICATED']);
  });

  it.each(Object.keys(JOB_RESULT_KEYS))('%s 는 { job, ...결과 } 200, GET·POST 둘 다', async (job) => {
    for (const method of ['get', 'post'] as const) {
      const res = await t.request()[method](`/api/internal/jobs/${job}`).set('authorization', `Bearer ${CRON_SECRET}`);
      expect(res.status).toBe(200);
      expect(res.body.job).toBe(job);
      expect(Object.keys(res.body)).toEqual(expect.arrayContaining(JOB_RESULT_KEYS[job] ?? []));
    }
  });

  it('모르는 job 은 404 NOT_FOUND', async () => {
    const res = await t.request().get('/api/internal/jobs/nope').set('authorization', `Bearer ${CRON_SECRET}`);
    expect([res.status, res.body.error.code]).toEqual([404, 'NOT_FOUND']);
  });
});
