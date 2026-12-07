// 봇 스튜디오가 기억하는 자리.
/** 마지막으로 연 봇 — 봇 목록의 「지금 봇」 표시와 주소에 봇이 없을 때 쓴다 */
const LAST_BOT = 'botstudio-admin-last-bot';
export function rememberBot(id: string) { try { localStorage.setItem(LAST_BOT, id); } catch { /* 이번 화면에서만 기억 */ } }
export function lastBot(): string | null { try { return localStorage.getItem(LAST_BOT); } catch { return null; } }
