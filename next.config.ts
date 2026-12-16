import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // 사내 서버에서 Nginx 뒤에 두고 실행합니다.
  poweredByHeader: false,
};

export default nextConfig;
