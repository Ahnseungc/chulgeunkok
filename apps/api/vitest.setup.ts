import 'reflect-metadata';

// 셸 env 에 테스트가 흔들리지 않게 기본값을 고정한다. 각 테스트는 vi.stubEnv 로 덮어쓴다
delete process.env.APP_ORIGIN;
delete process.env.DEV_AUTH;
delete process.env.CRON_SECRET;
process.env.NODE_ENV = 'test';
