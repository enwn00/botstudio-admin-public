// 화면 ↔ 주소 — 새로 고침 · 뒤로 가기 · 링크 공유가 그 화면으로 오게 한다.
//   /                       봇 목록
//   /refs                   규칙 · 참고(봇과 상관없는 화면)
//   /b/<봇>                 봇 홈
//   /b/<봇>/<메뉴>          봇 안쪽 화면(skin · flows · knowledge …)
//   /b/<봇>/flows/<흐름>    편집기
import type { Route } from './store';

const BOT_ROUTES: Route[] = ['home', 'skin', 'flows', 'editor', 'intents', 'entities', 'contexts', 'parts', 'knowledge', 'release', 'stats', 'logs', 'flowmap'];
const enc = encodeURIComponent;

export interface Place { route: Route; botId?: string; flowId?: string }

export function pathOf({ route, botId, flowId }: Place): string {
  if (route === 'bots' || !botId) return route === 'refs' ? '/refs' : '/';
  if (route === 'refs') return '/refs';
  if (route === 'home') return `/b/${enc(botId)}`;
  if (route === 'editor') return flowId ? `/b/${enc(botId)}/flows/${enc(flowId)}` : `/b/${enc(botId)}/flows`;
  return `/b/${enc(botId)}/${route}`;
}

/** 모르는 주소면 null — 부르는 쪽이 봇 목록으로 보낸다 */
export function parsePath(path: string): Place | null {
  const parts = path.split('/').filter(Boolean).map((p) => { try { return decodeURIComponent(p); } catch { return p; } });
  if (parts.length === 0) return { route: 'bots' };
  if (parts.length === 1 && parts[0] === 'refs') return { route: 'refs' };
  if (parts[0] !== 'b' || !parts[1]) return null;
  const botId = parts[1];
  if (parts.length === 2) return { route: 'home', botId };
  const route = parts[2] as Route;
  if (parts.length === 4 && route === 'flows') return { route: 'editor', botId, flowId: parts[3] };
  if (parts.length === 3 && BOT_ROUTES.includes(route) && route !== 'editor' && route !== 'home') return { route, botId };
  return null;
}

/** 마지막으로 연 봇 — 봇 목록의 「지금 봇」 표시와 주소에 봇이 없을 때 쓴다 */
const LAST_BOT = 'botstudio-admin-last-bot';
export function rememberBot(id: string) { try { localStorage.setItem(LAST_BOT, id); } catch { /* 이번 화면에서만 기억 */ } }
export function lastBot(): string | null { try { return localStorage.getItem(LAST_BOT); } catch { return null; } }
