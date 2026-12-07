// 판 비교 창의 같음 판정 — 그래프와 고객용 이름을 함께 본다(E-D2 뒤 총괄 확인). 판의 이름이 null 인 옛 판은 되돌려도 이름이 그대로라 그래프만 본다.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { S } from '@/lib/store';
import { VS, currentSame } from '@/lib/versions';
import type { Bot, Flow, Graph } from '@/lib/types';

const g: Graph = { nodes: [{ id: 'n1', type: 'start', title: '시작', x: 0, y: 0, cfg: { intent: '환불 요청' } }], edges: [] } as unknown as Graph;
const flow = (customerName: string | null) => ({ id: 'f1', name: '환불 접수', customerName, graph: g, live: { ver: 2, graph: g, at: '', customerName: '환불 신청' } }) as unknown as Flow;

function withFlow(f: Flow, names: Record<number, string | null>, ver: number, run: () => void) {
  const saved = { bots: S.bots, botId: S.botId, vs: { ...VS } };
  S.bots = [{ id: 'b1', flows: [f] } as unknown as Bot]; S.botId = 'b1';
  Object.assign(VS, { flowId: 'f1', ver, graphs: { [ver]: g }, names });
  try { run(); } finally { S.bots = saved.bots; S.botId = saved.botId; Object.assign(VS, saved.vs); }
}

test('그래프가 같아도 고객용 이름이 다르면 같지 않다(되돌리기 열림)', () => {
  withFlow(flow('환불 신청하기'), { 2: '환불 신청' }, 2, () => assert.equal(currentSame(), false));
});
test('그래프 · 고객용 이름이 모두 같으면 같다', () => {
  withFlow(flow('환불 신청'), { 2: '환불 신청' }, 2, () => assert.equal(currentSame(), true));
});
test('판의 이름이 null 인 옛 판은 그래프만 본다', () => {
  withFlow(flow('환불 신청'), { 1: null }, 1, () => assert.equal(currentSame(), true));
});
