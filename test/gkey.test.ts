// 고칠 목록 AIB 화면 H — 공개 직후 고친 것이 없는데 「운영 중 v1 · 초안 v2」로 나오던 것
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gkey, sameAsLive, versionLabel } from '@/lib/graph';
import type { Flow, Graph } from '@/lib/types';

// 화면에서 만든 그래프(키 순서: id, type, title, cfg …)
const local: Graph = { nodes: [{ id: 'n1', type: 'start', title: '환불 접수', x: 40, y: 60, cfg: { intent: '환불 요청', startCode: '' } }, { id: 'n2', type: 'end', title: '끝', x: 300, y: 60, cfg: {} }], edges: [{ id: 'e1', from: 'n1', to: 'n2', label: '다음' }] } as unknown as Graph;
// 서버가 돌려준 공개본 — MySQL JSON 칸은 키를 길이 · 글자 순으로 다시 늘어놓는다
const fromServer = JSON.parse('{"edges":[{"id":"e1","to":"n2","from":"n1","label":"다음"}],"nodes":[{"x":40,"y":60,"id":"n1","cfg":{"intent":"환불 요청","startCode":""},"type":"start","title":"환불 접수"},{"x":300,"y":60,"id":"n2","cfg":{},"type":"end","title":"끝"}]}') as Graph;

test('H. 키 순서만 다른 그래프는 같다고 본다', () => {
  assert.notEqual(JSON.stringify(local), JSON.stringify(fromServer), '시험 전제: 그냥 문자열로는 다르다');
  assert.equal(gkey(local), gkey(fromServer));
});

test('H. 공개 직후(화면 그래프 · 서버 공개본) 머리는 「운영 중 v1」', () => {
  const f = { graph: local, live: { ver: 1, graph: fromServer, at: '' } } as unknown as Flow;
  assert.deepEqual(versionLabel(f), { text: '운영 중 v1', tone: 'ok' });
});

test('H. 값이 다르거나 배열 순서가 다르면 여전히 초안 v2', () => {
  const changed = JSON.parse(JSON.stringify(fromServer)) as Graph;
  (changed.nodes[1].cfg as Record<string, unknown>).text = '안녕히 가세요';
  assert.equal(versionLabel({ graph: changed, live: { ver: 1, graph: fromServer, at: '' } } as unknown as Flow).text, '운영 중 v1 · 초안 v2');
  const swapped = { ...fromServer, nodes: [...fromServer.nodes].reverse() } as Graph;
  assert.notEqual(gkey(swapped), gkey(fromServer));
});

test('고객용 이름만 바꾼 초안도 공개할 것이 있다(운영 판 값을 받았을 때만)', () => {
  const live = { ver: 1, graph: fromServer, at: '', customerName: null };
  const f = { graph: local, customerName: '환불 신청', live } as unknown as Flow;
  assert.equal(sameAsLive(f), false);
  assert.equal(versionLabel(f).text, '운영 중 v1 · 초안 v2');
  assert.equal(sameAsLive({ ...f, customerName: '  ' } as Flow), true, '빈칸만 넣은 것은 비운 것과 같다');
  assert.equal(sameAsLive({ ...f, live: { ...live, customerName: '환불 신청' } } as Flow), true);
  assert.equal(sameAsLive({ ...f, live: { ver: 1, graph: fromServer, at: '' } } as unknown as Flow), true, '옛 응답(값 없음)은 그래프만 본다');
  assert.equal(sameAsLive({ ...f, live: null } as Flow), false);
});
