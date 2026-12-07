// ⌘K 찾기 · 이동 — 이미 불러온 봇 자료(메뉴 · 시나리오 · 노드)에서만 찾는다. 서버에 새로 묻지 않는다.
import type { Bot } from './types';
import type { Route } from './store';

export type CmdItem =
  | { kind: 'menu'; label: string; group: string; route: Route }
  | { kind: 'flow'; label: string; group: string; flowId: string }
  | { kind: 'node'; label: string; group: string; flowId: string; nodeId: string };

/** 견줄 때 띄어쓰기 · 대소문자를 보지 않는다 */
const norm = (s: string) => s.replace(/\s+/g, '').toLowerCase();

/** 왼쪽 메뉴 정의 — [묶음 이름, [화면, 이름, 아이콘][]] */
export type CmdItemMenus = [string, [Route, string, string][]][];

/** 찾을 수 있는 것 전부 — 메뉴, 이 봇의 시나리오, 시나리오 안 노드(시작 노드는 시나리오로 대신) */
export function cmdItems(menus: CmdItemMenus, bot: Bot | undefined): CmdItem[] {
  const out: CmdItem[] = menus.flatMap(([group, items]) => items.map(([route, label]) => ({ kind: 'menu' as const, label, group: group || '메뉴', route })));
  out.push({ kind: 'menu', label: '규칙 · 참고', group: '메뉴', route: 'refs' });
  if (!bot) return out;
  bot.flows.forEach((f) => out.push({ kind: 'flow', label: f.name, group: f.kind === '일반' ? '시나리오' : f.kind, flowId: f.id }));
  bot.flows.forEach((f) => f.graph.nodes.filter((n) => n.type !== 'start').forEach((n) => out.push({ kind: 'node', label: n.title, group: f.name, flowId: f.id, nodeId: n.id })));
  return out;
}

/** 찾는 말에 맞는 것 — 이름이 그 말로 시작하는 것 먼저, 그다음 이름 · 묶음에 든 것. 최대 limit 개 */
export function cmdSearch(items: CmdItem[], q: string, limit = 30): CmdItem[] {
  const w = norm(q);
  if (!w) return items.filter((i) => i.kind !== 'node').slice(0, limit);
  const score = (i: CmdItem) => (norm(i.label).startsWith(w) ? 0 : norm(i.label).includes(w) ? 1 : norm(i.group).includes(w) ? 2 : -1);
  return items.map((i) => [i, score(i)] as const).filter(([, s]) => s >= 0).sort((a, b) => a[1] - b[1]).slice(0, limit).map(([i]) => i);
}
