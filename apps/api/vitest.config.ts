import tsconfigPaths from 'vite-tsconfig-paths';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
    // Nest 데코레이터가 Reflect.getMetadata 를 쓴다
    setupFiles: ['./vitest.setup.ts'],
  },
});
