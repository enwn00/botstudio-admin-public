import type { Metadata } from "next";
// 글꼴은 npm 꾸러미(@fontsource-variable/noto-sans-kr, OFL)에서 가져와 화면과 함께 묶는다.
// next/font/google 은 빌드할 때 Google 글꼴 서버에서 받아 오는데, 그 요청이 끊기면 빌드가 실패한다(맥이 바쁠 때 실제로 실패했다).
import "@fontsource-variable/noto-sans-kr";
// 챗봇 미리보기(.cs, chatskin.css)는 챗봇 화면과 같은 Pretendard 로 보인다. 관리자 화면 자체 글꼴은 그대로.
import "@fontsource-variable/pretendard";
import "./globals.css";
import "./editor.css";

export const metadata: Metadata = {
  title: "봇 스튜디오 · 관리자",
  description: "시나리오와 문서 검색을 함께 쓰는 상담 봇 관리자 페이지",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
