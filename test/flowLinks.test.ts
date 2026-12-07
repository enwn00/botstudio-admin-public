// 흐름 사이의 관계(흐름 지도 · 목록의 부르는 것 · 부르는 곳 · 넘어가는 곳)
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { flowLinks } from '@/lib/flowLinks';
import type { Bot, Flow, GNode } from '@/lib/types';

const node = (id: string, type: string, cfg: Record<string, unknown>): GNode => ({ id, type, title: id, cfg, x: 0, y: 0 } as GNode);
const flowOf = (id: string, kind: Flow['kind'], nodes: GNode[], edges: { from: string; port: string; to: string }[] = [], over: Partial<Flow> = {}): Flow => {
  const graph = { nodes, edges: edges.map((e, i) => ({ id: `e${i}`, ...e })) };
  return { id, name: id, kind, active: true, graph, saved: graph, savedName: id, live: null, updated: '', dirty: false, ...over };
};
const botOf = (flows: Flow[]) => ({ flows } as unknown as Bot);

test('부름 · 넘어감 · 입구 · 상담사 노드를 흐름마다 모은다', () => {
  const welcome = flowOf('w', '시작', [node('ws', 'start', { event: '대화방이 열릴 때' }), node('wj', 'jump', { flow: 'c' })]);
  const change = flowOf('c', '일반', [node('cs', 'start', { intent: '예약 변경' }), node('cm', 'module', { module: 'v' }), node('cj', 'jump', { flow: 'h' }), node('ce', 'end', {})],
    [{ from: 'cm', port: '확인됨', to: 'ce' }, { from: 'cm', port: '확인 실패', to: 'cj' }]);
  const verify = flowOf('v', '모듈', [node('vs', 'start', {}), node('ve', 'end', { result: '확인됨' })]);
  const desk = flowOf('h', '상담사', [node('hs', 'start', { event: '상담사 요청' }), node('hh', 'handoff', {}), node('hx', 'jump', { flow: 'gone' })]);
  const old = flowOf('o', '일반', [node('os', 'start', { intent: '예약 변경' })], [], { active: false, archived: true });

  const links = Object.fromEntries(flowLinks(botOf([welcome, change, verify, desk, old])).map((l) => [l.id, l]));
  assert.deepEqual(links.w.entry, { event: '대화방이 열릴 때' });
  assert.deepEqual(links.c.entry, { intent: '예약 변경' });
  assert.deepEqual(links.w.jumpsTo, [{ flow: 'c', via: 'wj' }]);
  assert.deepEqual(links.c.jumpedFrom, [{ flow: 'w', via: 'wj' }]);
  assert.deepEqual(links.c.calls, [{ flow: 'v', via: 'cm', results: ['확인됨', '확인 실패'] }]);
  assert.deepEqual(links.v.calledBy, [{ flow: 'c', via: 'cm', results: ['확인됨', '확인 실패'] }]);
  assert.deepEqual(links.h.jumpedFrom, [{ flow: 'c', via: 'cj' }]);
  assert.equal(links.h.handoffs, 1);
  assert.deepEqual(links.h.broken, ['gone']);
  assert.equal(links.o.archived, true);
});

test('운영 버전으로 보면 공개 전 흐름은 관계가 없다', () => {
  const draftOnly = flowOf('d', '일반', [node('ds', 'start', { intent: 'x' }), node('dj', 'jump', { flow: 'e' })]);
  const target = flowOf('e', '일반', [node('es', 'start', { intent: 'y' })], [], { live: { ver: 1, at: '', graph: { nodes: [node('es', 'start', { intent: 'y' })], edges: [] } } });
  const links = Object.fromEntries(flowLinks(botOf([draftOnly, target]), { live: true }).map((l) => [l.id, l]));
  assert.equal(links.d.entry, null);
  assert.deepEqual(links.e.jumpedFrom, []);
  assert.deepEqual(links.e.entry, { intent: 'y' });
});
