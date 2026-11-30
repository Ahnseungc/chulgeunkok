import type { NextConfig } from 'next';

// 서버 로직은 apps/api(Nest)가 맡는다. web 은 같은 출처로 받아 /api·/auth/restore 만 넘긴다 (쿠키가 web 출처로 저장된다)
const API_ORIGIN = process.env.API_ORIGIN ?? 'http://localhost:3021';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  typedRoutes: true,
  // 앱(WebView)에서 개발 표시(N 버튼)가 하단 CTA를 가린다. 화면 이동은 우상단 DEV 버튼(/dev)으로 한다
  devIndicators: false,
  // 워크스페이스 TS 패키지는 빌드 없이 소스를 그대로 쓴다
  transpilePackages: ['@chulgeunkok/domain', '@chulgeunkok/app-bridge'],
  rewrites: async () => [
    { source: '/api/:path*', destination: `${API_ORIGIN}/api/:path*` },
    { source: '/auth/restore', destination: `${API_ORIGIN}/auth/restore` },
  ],
};

export default nextConfig;
