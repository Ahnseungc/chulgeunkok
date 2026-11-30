import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/main.ts'],
  format: 'esm',
  platform: 'node',
  clean: true,
  // 워크스페이스 패키지는 번들에 넣고, 네이티브·WASM 성격의 DB 패키지는 런타임 node_modules 를 쓴다
  noExternal: [/^@chulgeunkok\//],
  external: ['@prisma/client', '@electric-sql/pglite', 'pglite-prisma-adapter'],
});
