// 공개 판 비교 — 노드는 id 로 짝짓고 설정 칸마다 전후를, 연결은 (어디서 · 출구 · 어디로)로 견준다. 자리만 옮긴 것은 바뀐 것이 아니다
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { diffGraphs } from '@/lib/graphDiff';
import type { GNode, Graph } from '@/lib/types';

const n = (id: string, type: string, title: string, cfg: Record<string, unknown> = {}, x = 0): GNode => ({ id, type, title, cfg, x, y: 0 } as GNode);
const before: Graph = {
  nodes: [n('s', 'start', '시작', { intent: '환불' }), n('m', 'message', '안내', { text: '환불은 7일 안에' }), n('e', 'end', '끝')],
  edges: [{ id: 'e1', from: 's', port: '다음', to: 'm' }, { id: 'e2', from: 'm', port: '다음', to: 'e' }],
};

test('같은 그래프 — 자리만 옮겨도 차이가 없다', () => {
  const moved: Graph = { ...before, nodes: before.nodes.map((x) => ({ ...x, x: x.x + 50 })) };
  assert.equal(diffGraphs(before, moved).same, true);
});

test('노드 더함 · 뺌 · 바뀜(칸별 전후)과 연결 더함 · 뺌', () => {
  const after: Graph = {
    nodes: [n('s', 'start', '시작', { intent: '환불' }), n('m', 'message', '안내 문구', { text: '환불은 14일 안에' }), n('h', 'handoff', '상담사')],
    // 지웠다 다시 이은 연결(id 만 다름)은 그대로로 본다
    edges: [{ id: 'z1', from: 's', port: '다음', to: 'm' }, { id: 'e3', from: 'm', port: '다음', to: 'h' }],
  };
  const d = diffGraphs(before, after);
  assert.deepEqual(d.added.map((x) => x.title), ['상담사']);
  assert.deepEqual(d.removed.map((x) => x.title), ['끝']);
  assert.deepEqual(d.changed.map((x) => x.fields.map((f) => [f.key, f.before, f.after])), [[['이름', '안내', '안내 문구'], ['text', '환불은 7일 안에', '환불은 14일 안에']]]);
  assert.deepEqual(d.edgesAdded.map((e) => e.text), ['안내 문구 —[다음]→ 상담사']);
  assert.deepEqual(d.edgesRemoved.map((e) => e.text), ['안내 문구 —[다음]→ 끝']);
  assert.equal(d.same, false);
});
