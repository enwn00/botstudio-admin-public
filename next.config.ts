import type { NextConfig } from "next";

// 브라우저는 Next(3200) 하나만 부른다. /api/* 는 도커 안에서 nginx(web) → Laravel 로 넘긴다.
const apiOrigin = process.env.API_INTERNAL_URL ?? "http://localhost:8200";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${apiOrigin}/api/:path*` }];
  },
};

export default nextConfig;
