// 다른 프로젝트의 주소. 관리자 페이지는 챗봇 페이지(botstudio-chat)를 부르지 않고 주소만 안다.
export const CHAT_URL = process.env.NEXT_PUBLIC_CHAT_URL ?? 'http://localhost:3300';
export const chatUrl = (botId: string) => `${CHAT_URL}/${encodeURIComponent(botId)}`;
