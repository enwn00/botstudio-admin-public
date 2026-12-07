// 다른 프로젝트의 주소. 관리자 페이지는 챗봇 페이지(botstudio-chat)를 부르지 않고 주소만 안다.
export const CHAT_URL = process.env.NEXT_PUBLIC_CHAT_URL ?? 'http://localhost:3300';
export const chatUrl = (botId: string) => `${CHAT_URL}/${encodeURIComponent(botId)}`;

/** 지금 실제로 붙는 채널 — 웹 채팅(챗봇 페이지)뿐이다. 나머지는 봇에 적어 둘 수만 있고 연동은 아직 없다(기능 명세서 6장) */
export const LIVE_CHANNELS = ['웹 채팅'];
/** 채널 이름 옆에 붙일 말 — 연동이 없는 채널은 「연동 예정」 */
export const channelLabel = (c: string) => (LIVE_CHANNELS.includes(c) ? c : `${c} · 연동 예정`);
