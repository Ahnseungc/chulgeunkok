import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/main.ts'],
  format: 'esm',
  platform: 'node',
  clean: true,
  // 빌드 산출물은 항상 production (next build 와 같다). 실행 시 NODE_ENV 가 비어도 보호 장치가 꺼지지 않는다
  env: { NODE_ENV: 'production' },
  // 워크스페이스 패키지는 번들에 넣고, 네이티브·WASM 성격의 DB 패키지는 런타임 node_modules 를 쓴다
  noExternal: [/^@chulgeunkok\//],
  external: ['@prisma/client', '@electric-sql/pglite', 'pglite-prisma-adapter'],
});
