import type { NextConfig } from "next";

// 브라우저는 Next(3200) 하나만 부른다. /api/* 는 도커 안에서 nginx(web) → Laravel 로 넘긴다.
const apiOrigin = process.env.API_INTERNAL_URL ?? "http://localhost:8200";
// 이미지 대신 받기(목록 · 웹 콘텐츠의 이미지)와 테스트 탭의 흉내 본인인증 창만 대화 실행 서비스로 넘긴다 — 관리자 화면이 실행 서비스에 직접 닿는 길은 이 둘뿐이다.
// 실행 서비스가 서명한 주소만 받으므로(/v1/media?u=…&s=…), 이 길로 다른 것을 부를 수 없다. 운영 구성에도 RUNTIME_INTERNAL_URL 을 준다
const runtimeOrigin = process.env.RUNTIME_INTERNAL_URL ?? "http://localhost:8300";

// 보안 헤더 — 이 앱이 내는 화면 응답에 붙인다. 뒤의 서비스로 넘겨받은 API 응답에는 붙지 않으므로, 그 서비스가 직접 붙인다(nosniff · 저장 금지).
//   X-Frame-Options · frame-ancestors  다른 사이트가 이 화면을 틀(iframe) 안에 넣어 누르게 하지 못한다
//   X-Content-Type-Options            브라우저가 내용 종류를 짐작해 바꿔 읽지 않는다
//   Referrer-Policy                   다른 사이트로 나갈 때 주소의 경로를 넘기지 않는다
//   Permissions-Policy                카메라 · 마이크 · 위치를 쓰지 않는다고 밝힌다
//   Content-Security-Policy           스크립트 · 글꼴 · 그림 · 요청을 이 사이트의 것만 허용한다(운영 빌드에서만 — 개발 서버는 고친 코드를 바로 넣느라 eval 과 웹소켓을 쓴다).
//                                     인라인 스크립트는 허용한다('unsafe-inline') — Next 가 화면을 채우는 데 쓰고, 요청마다 nonce 를 붙이는 방식은 아직 넣지 않았다
const contentSecurityPolicy = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  // 웹 콘텐츠의 유튜브 영상 — 섬네일을 누른 뒤에만 쿠키 없는 재생기(youtube-nocookie)를 띄운다
  "frame-src https://www.youtube-nocookie.com",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  ...(process.env.NODE_ENV === "production" ? [{ key: "Content-Security-Policy", value: contentSecurityPolicy }] : []),
];

const nextConfig: NextConfig = {
  // 운영 이미지에는 실행에 쓰는 파일만 모은 묶음(.next/standalone)을 담는다 — node_modules 전체를 싣지 않아 이미지가 작다.
  // 이 설정 파일(넘길 곳 · 보안 헤더)도 빌드할 때 그 묶음 안에 굳는다
  output: "standalone",
  cacheComponents: true,
  partialPrefetching: true,
  // 어떤 프레임워크로 만들었는지 응답으로 알리지 않는다
  poweredByHeader: false,
  async headers() {
    return [{ source: "/(.*)", headers: securityHeaders }];
  },
  async rewrites() {
    return [
      { source: "/api/:path*", destination: `${apiOrigin}/api/:path*` },
      { source: "/runtime/v1/media", destination: `${runtimeOrigin}/v1/media` },
      // 테스트 탭의 흉내 본인인증 창 — 실행 서비스의 흉내 페이지를 이 앱과 같은 origin 으로 연다(창이 끝 신호를 같은 origin 으로만 보낸다).
      // 거래 id 와 토큰이 맞아야 열리는 페이지 하나뿐이고, 실행 서비스가 흉내(IDV_PROVIDER=mock)가 아니면 404 다
      { source: "/runtime/v1/idv/mock/:tx", destination: `${runtimeOrigin}/v1/idv/mock/:tx` },
    ];
  },
};

export default nextConfig;
