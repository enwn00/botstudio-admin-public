// 편집기 자동 정렬(ELK layered) 테스트 — 겹침 없음 · 되돌아가는 선 · 닿지 않는 노드 · 출구 순서.
// 「상품 찾기」 그래프는 실제 시나리오에서 노드 자리 · 출구 이름만 남긴 것이다(조건 분기 · 값 설정 노드가 겹치던 화면).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { portsOf } from '@/lib/catalog';
import { edgePath, isBackEdge } from '@/lib/edgePath';
import { GB, NODE_W, inPoint, nodeHeight, outPoint } from '@/lib/graph';
import { elkLayout, overlaps, reachable } from '@/lib/layout';
import type { Graph } from '@/lib/types';

const goods = (): Graph => JSON.parse(readFileSync(path.join(import.meta.dirname, 'fixtures', 'layout-goods.json'), 'utf8'));
const ports = (n: Parameters<typeof portsOf>[0]) => portsOf(n, []);

/** id 로 노드 찾기(GB 의 n() 은 id 를 돌려준다) */
const at = (g: Graph) => (id: string) => g.nodes.find((n) => n.id === id)!;

async function laidOut(g: Graph): Promise<Graph> {
  const pos = await elkLayout(g, ports);
  g.nodes.forEach((n) => Object.assign(n, pos[n.id]));
  return g;
}

test('상품 찾기: 정렬 전에는 겹치고, 정렬 뒤에는 겹침이 0 이다(사이 20px 까지 봄)', async () => {
  const g = goods();
  assert.ok(overlaps(g).length > 0, '고치기 전 그래프는 겹쳐 있어야 시험이 뜻이 있다');
  await laidOut(g);
  assert.deepEqual(overlaps(g, 20), []);
  assert.ok(g.nodes.every((n) => n.x >= 40 && n.y >= 40), '왼쪽 위 여백 40 안으로 들어가지 않는다');
});

test('상품 찾기: 선은 출구에서 오른쪽으로 나가 받는 노드 입구로 들어간다 — 되돌아가는 선 말고는 앞으로 간다', async () => {
  const g = await laidOut(goods());
  const byId = Object.fromEntries(g.nodes.map((n) => [n.id, n]));
  const back = g.edges.filter((e) => isBackEdge(outPoint(byId[e.from], 0), inPoint(byId[e.to])));
  assert.deepEqual(back, [], '되돌아가는 고리가 없는 그래프는 모두 앞으로 간다');
  const start = byId.p1;
  assert.ok(g.nodes.every((n) => n.x >= start.x), '시작 노드가 맨 왼쪽 층');
});

test('되돌아가는 선: 고리가 있어도 겹치지 않게 놓고, 그 선은 두 노드 아래로 돌려 그린다', async () => {
  const b = GB();
  const s = b.n('start', '시작', { intent: '' }, 0, 0);
  const ask = b.n('message', '정보 안내', { text: '' }, 0, 0);
  const check = b.n('condition', '맞나', { branches: [{ name: '맞음' }] }, 0, 0);
  const end = b.n('end', '끝', { text: '' }, 0, 0);
  b.e(s, '다음', ask); b.e(ask, '다음', check); b.e(check, '맞음', end); b.e(check, '그 외', ask);
  const g = await laidOut(b.g);
  const N = at(g);
  assert.deepEqual(overlaps(g, 20), []);
  assert.ok(N(ask).x < N(check).x && N(check).x < N(end).x, '고리 안에서도 앞으로 가는 차례(안내 → 조건 → 끝)는 지킨다');
  const from = outPoint(N(check), 1), to = inPoint(N(ask));
  assert.ok(isBackEdge(from, to));
  const bottom = Math.max(N(check).y + nodeHeight(N(check)), N(ask).y + nodeHeight(N(ask)));
  const d = edgePath(from, to, bottom);
  const ys = [...d.matchAll(/V(-?[\d.]+)/g)].map((m) => Number(m[1]));
  assert.ok(Math.max(...ys) > bottom, '두 노드 아래 끝보다 더 아래로 지나간다');
  assert.match(edgePath(outPoint(N(s), 0), inPoint(N(ask)), 0), /^M[\d.,]+ C/, '앞으로 가는 선은 그대로 곡선');
});

test('닿지 않는 노드: 시작에서 닿는 노드 묶음 아래쪽에 따로 둔다', async () => {
  const b = GB();
  const s = b.n('start', '시작', { intent: '' }, 0, 0);
  const m = b.n('message', '안내', { text: '' }, 0, 0);
  const lone1 = b.n('message', '떨어진 안내', { text: '' }, 0, 0);
  const lone2 = b.n('end', '떨어진 끝', { text: '' }, 0, 0);
  b.e(s, '다음', m); b.e(lone1, '다음', lone2);
  assert.deepEqual([...reachable(b.g)].sort(), [m, s].sort());
  const g = await laidOut(b.g);
  const N = at(g);
  const mainBottom = Math.max(N(s).y + nodeHeight(N(s)), N(m).y + nodeHeight(N(m)));
  assert.ok(N(lone1).y > mainBottom && N(lone2).y > mainBottom, '닿는 묶음 아래');
  assert.ok(N(lone1).x < N(lone2).x, '떨어진 묶음 안에서도 선 차례대로');
  assert.equal(Math.min(N(lone1).x, N(lone2).x), 40, '왼쪽 여백에 맞춘다');
  assert.deepEqual(overlaps(g, 20), []);
});

test('출구 순서: 분기 출구 차례대로 받는 노드가 위에서 아래로 놓인다', async () => {
  const b = GB();
  const s = b.n('start', '시작', { intent: '' }, 0, 0);
  const c = b.n('condition', '어느 쪽', { branches: [{ name: '가' }, { name: '나' }, { name: '다' }] }, 0, 0);
  const [m3, m1, m2, m4] = ['다 안내', '가 안내', '나 안내', '그 외 안내'].map((t) => b.n('message', t, { text: '' }, 0, 0));
  b.e(s, '다음', c);
  // 선을 출구 차례와 다르게 만들어도 출구 차례를 따른다
  b.e(c, '다', m3); b.e(c, '그 외', m4); b.e(c, '가', m1); b.e(c, '나', m2);
  const N = at(await laidOut(b.g));
  const ys = [m1, m2, m3, m4].map((id) => N(id).y);
  assert.deepEqual(ys, [...ys].sort((a, z) => a - z), `출구 가 · 나 · 다 · 그 외 차례: ${ys.join(', ')}`);
  assert.ok([m1, m2, m3, m4].every((id) => N(id).x >= N(c).x + NODE_W), '모두 조건 노드 오른쪽 층');
});

test('빈 그래프 · 시작 없는 그래프도 멈추지 않는다', async () => {
  assert.deepEqual(await elkLayout({ nodes: [], edges: [] }, ports), {});
  const b = GB();
  const a = b.n('message', '가', { text: '' }, 0, 0), z = b.n('end', '끝', { text: '' }, 0, 0);
  b.e(a, '다음', z);
  const g = await laidOut(b.g);
  assert.ok(at(g)(a).x < at(g)(z).x);
  assert.deepEqual(overlaps(g, 20), []);
});
