// ⌘K 찾기 — 이미 불러온 메뉴 · 시나리오 · 노드에서 찾는다.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cmdItems, cmdSearch, type CmdItemMenus } from '@/lib/cmdk';
import type { Bot } from '@/lib/types';

const menus: CmdItemMenus = [['', [['home', '홈', 'home']]], ['만들기', [['flows', '시나리오', 'flow']]]];
const bot = { flows: [
  { id: 'f1', name: '회의실 예약', kind: '일반', graph: { nodes: [{ id: 's', type: 'start', title: '시작' }, { id: 'n1', type: 'choice', title: '지점 고르기' }], edges: [] } },
] } as unknown as Bot;

test('메뉴 · 시나리오 · 노드를 모두 찾고, 시작 노드는 뺀다', () => {
  const items = cmdItems(menus, bot);
  assert.deepEqual(items.map((i) => i.kind + ':' + i.label), ['menu:홈', 'menu:시나리오', 'menu:규칙 · 참고', 'flow:회의실 예약', 'node:지점 고르기']);
});

test('이름이 그 말로 시작하는 것 먼저, 띄어쓰기 무시, 빈 말이면 노드는 빼고 보인다', () => {
  const items = cmdItems(menus, bot);
  assert.deepEqual(cmdSearch(items, '회의 실').map((i) => i.label), ['회의실 예약', '지점 고르기']);
  assert.ok(!cmdSearch(items, '').some((i) => i.kind === 'node'));
  assert.deepEqual(cmdSearch(items, '없는말'), []);
});
