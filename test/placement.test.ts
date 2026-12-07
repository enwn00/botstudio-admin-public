// 캔버스 자리 — 새 노드는 다른 노드를 가리지 않고, 되돌아가는 선은 줄을 나눠 겹치지 않는다.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { backLanes, isBackEdge } from '@/lib/edgePath';
import { NODE_W, nodeHeight } from '@/lib/graph';
import { freeSpot } from '@/lib/placement';
import type { GNode } from '@/lib/types';

const msg = (x: number, y: number) => ({ id: 'm' + x + y, type: 'message', title: '', cfg: { text: '' }, x, y }) as GNode;

test('새 노드는 겹치는 노드 아래로 비켜 놓는다', () => {
  const a = msg(100, 100), b = msg(100, 100 + nodeHeight(a) + 24);
  const p = freeSpot([a, b], 120, 110);
  assert.equal(p.x, 120);
  assert.ok(p.y >= b.y + nodeHeight(b), '두 노드를 모두 지나 아래에 놓임');
  assert.deepEqual(freeSpot([a], 100 + NODE_W + 40, 100), { x: 100 + NODE_W + 40, y: 100 }, '빈자리면 그대로');
});

test('같은 높이를 지나는 되돌아가는 선은 줄 번호가 다르다', () => {
  const from = { x: 500, y: 100 }, to = { x: 100, y: 100 };
  assert.ok(isBackEdge(from, to));
  const lanes = backLanes([['e1', from, to, 300], ['e2', { x: 480, y: 140 }, { x: 120, y: 140 }, 300], ['e3', { x: 100, y: 0 }, { x: 400, y: 0 }, 300]]);
  assert.deepEqual(lanes, { e1: 0, e2: 1 });
});
