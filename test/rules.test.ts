// 편집기가 쓰는 규칙 — 조건 분기 판정, 그래프에서 닿는 곳, 버전 표시, 「문제」 탭이 알려 주는 것.
// 서버(설계 서비스)는 공개할 때 같은 것을 다시 검사한다. 여기서는 화면이 고치는 사람에게 미리 알려 주는 쪽을 본다.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GB, edgeFrom, reachable, setEdge, startIntent, versionLabel } from '@/lib/graph';
import { branchTrue, errCount, evalRow, problems, tokensOf, warnCount } from '@/lib/rules';
import type { Bot, Flow, Graph } from '@/lib/types';

const flowOf = (graph: Graph, over: Partial<Flow> = {}): Flow => ({ id: 'f1', name: '시험 흐름', kind: '일반', active: true, graph, saved: graph, savedName: '시험 흐름', live: null, updated: '', dirty: false, ...over });
const botOf = (flows: Flow[]): Bot => ({ id: 'b', name: '봇', desc: '', channels: [], intents: [{ name: '예약 변경', desc: '', examples: [], slots: [], answer: '' }], entities: [], contexts: [], flows, history: [], evals: [], nlu: { ok: 0.6, ask: 0.4 } } as unknown as Bot);

/** 시작 → 메시지 → 종료 로 이어진, 문제없는 그래프 */
function straight() {
  const b = GB();
  const start = b.n('start', '시작', { intent: '예약 변경' }, 0, 0);
  const hello = b.n('message', '안내', { text: '{member_name}님, 안녕하세요.' }, 300, 0);
  const end = b.n('end', '종료', null, 600, 0);
  b.e(start, '다음', hello);
  b.e(hello, '다음', end);
  return { graph: b.g, start, hello, end };
}

test('조건: 값의 종류에 맞게 견준다 — 목록은 건수로, 없는 값은 빈 값으로', () => {
  const vars = { count: 3, name: '홍길동', items: [1, 2], empty: [], none: null };

  assert.equal(evalRow({ target: 'count', op: 'gte', value: '3' }, vars), true);
  assert.equal(evalRow({ target: 'count', op: 'gt', value: '3' }, vars), false);
  assert.equal(evalRow({ target: 'name', op: 'contains', value: '길동' }, vars), true);
  assert.equal(evalRow({ target: 'items', op: 'eq', value: '2' }, vars), true, '목록은 건수로 견준다');
  assert.equal(evalRow({ target: 'empty', op: 'empty', value: '' }, vars), true, '빈 목록은 빈 값이다');
  assert.equal(evalRow({ target: 'none', op: 'not_empty', value: '' }, vars), false);
  assert.equal(evalRow({ target: 'missing', op: 'gte', value: '0' }, vars), false, '없는 값은 숫자 비교에서 거짓이다(0 으로 치지 않는다)');
});

test('조건: 분기는 「모두」 · 「하나라도」로 묶고, 조건이 없는 분기는 거짓이다', () => {
  const vars = { member_type: '개인', count: 0 };
  const rows = [{ target: 'member_type', op: 'eq', value: '개인' }, { target: 'count', op: 'gt', value: '0' }];

  assert.equal(branchTrue({ name: 'a', match: 'all', rows }, vars), false);
  assert.equal(branchTrue({ name: 'a', match: 'any', rows }, vars), true);
  assert.equal(branchTrue({ name: 'a', match: 'all', rows: [] }, vars), false);
});

test('문장 속의 변수 자리({이름})를 찾는다', () => {
  assert.deepEqual(tokensOf('{member_name}님, 새 일시는 {new_time} 입니다. {Not} {1x}'), ['member_name', 'new_time']);
});

test('그래프: 시작에서 선을 따라 닿는 노드만 닿는 곳이다', () => {
  const { graph, start, hello, end } = straight();
  // 선이 닿지 않는 노드를 하나 둔다
  graph.nodes.push({ id: 'n_lonely', type: 'message', title: '외딴 안내', cfg: { text: '' }, x: 0, y: 200 });

  assert.deepEqual([...reachable(graph)].sort(), [start, hello, end].sort());
  assert.equal(edgeFrom(graph, start, '다음')?.to, hello);
  setEdge(graph, start, '다음', end);
  assert.equal(edgeFrom(graph, start, '다음')?.to, end, '같은 출구의 선은 하나만 남는다');
  setEdge(graph, start, '다음', null);
  assert.equal(edgeFrom(graph, start, '다음'), undefined);
});

test('버전 표시: 공개 전 · 운영 중 · 운영 중인데 초안이 달라짐', () => {
  const { graph } = straight();
  const edited = structuredClone(graph);
  edited.nodes[1].title = '바뀐 안내';

  assert.deepEqual(versionLabel(flowOf(graph)), { text: '초안 v1 · 공개 전', tone: 'warn' });
  assert.deepEqual(versionLabel(flowOf(graph, { live: { ver: 2, graph: structuredClone(graph), at: '' } })), { text: '운영 중 v2', tone: 'ok' });
  assert.deepEqual(versionLabel(flowOf(edited, { live: { ver: 2, graph, at: '' } })), { text: '운영 중 v2 · 초안 v3', tone: 'brand' });
  assert.equal(startIntent(flowOf(graph)), '예약 변경');
});

test('문제 탭: 이어진 그래프에는 오류가 없다', () => {
  const flow = flowOf(straight().graph);

  assert.equal(errCount(flow, botOf([flow])), 0);
});

test('문제 탭: 시작 노드가 없거나 둘이면 오류다', () => {
  const none = flowOf({ nodes: [], edges: [] });
  const { graph } = straight();
  graph.nodes.push({ id: 'n_second', type: 'start', title: '또 시작', cfg: { intent: '예약 변경' }, x: 0, y: 300 });
  const twice = flowOf(graph);

  assert.ok(problems(none, botOf([none])).some((p) => p.level === 'err' && p.text === '시작 노드가 없습니다'));
  assert.ok(problems(twice, botOf([twice])).some((p) => p.level === 'err' && p.text === '시작 노드는 하나만 둘 수 있습니다'));
});

test('문제 탭: 들어오는 길이 없는 노드와 비어 있는 출구는 확인할 것으로 알려 준다', () => {
  const { graph, hello } = straight();
  graph.nodes.push({ id: 'n_lonely', type: 'message', title: '외딴 안내', cfg: { text: '안내' }, x: 0, y: 200 });
  setEdge(graph, hello, '다음', null);
  const flow = flowOf(graph);

  const found = problems(flow, botOf([flow]));

  assert.ok(found.some((p) => p.level === 'warn' && p.node === 'n_lonely' && p.text === '「외딴 안내」에 들어오는 길이 없습니다'), found.map((p) => p.text).join(' / '));
  assert.ok(found.some((p) => p.level === 'warn' && p.node === hello && p.port === '다음'), '끊긴 출구');
  assert.ok(warnCount(flow, botOf([flow])) >= 2);
});

test('문제 탭: 모듈에는 종료 노드가 있어야 한다', () => {
  const b = GB();
  const start = b.n('start', '시작', {}, 0, 0);
  const hello = b.n('message', '안내', { text: '확인합니다' }, 300, 0);
  b.e(start, '다음', hello);
  const verify = flowOf(b.g, { kind: '모듈' });

  assert.ok(problems(verify, botOf([verify])).some((p) => p.level === 'err' && p.text.startsWith('모듈에는 종료 노드가 하나 이상 있어야')));
});

test('문제 탭: 도구를 고르지 않은 도구 노드는 오류다', () => {
  const { graph, hello } = straight();
  const tool = { id: 'n_tool', type: 'tool' as const, title: '회원 찾기', cfg: { part: '', inputs: {} }, x: 450, y: 0 };
  graph.nodes.push(tool);
  setEdge(graph, hello, '다음', tool.id);
  const flow = flowOf(graph);

  assert.ok(problems(flow, botOf([flow])).some((p) => p.level === 'err' && p.node === 'n_tool'));
  assert.ok(errCount(flow, botOf([flow])) >= 1);
});
