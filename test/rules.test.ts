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

test('문제 탭: 목록 — 옛 설정은 지금까지의 규칙, 새 설정은 설계 서비스와 같은 저장 규칙(틀 · CSS)을 오류로 알려 준다', () => {
  const graphWith = (cfg: Record<string, unknown>) => {
    const b = GB();
    const start = b.n('start', '시작', { intent: '예약 변경' }, 0, 0);
    const list = b.n('list', '고르기', cfg, 300, 0);
    b.e(start, '다음', list);
    return b.g;
  };
  const manual = { from: 'manual', fields: [{ key: 'name', label: '이름', type: 'text' }], rows: [{ name: '강남점' }], html: '<b>{name}</b>', css: '', pick: 'none' };
  const errs = (cfg: Record<string, unknown>) => problems(flowOf(graphWith(cfg)), botOf([])).filter((p) => p.level === 'err').map((p) => p.text);

  assert.deepEqual(errs(manual), []);
  assert.ok(errs({ ...manual, css: '@import url(https://e.test/a.css);' }).some((t) => t.includes('@규칙')), '관리자 CSS 의 @import 는 오류');
  assert.ok(errs({ ...manual, html: '<img src="x" onerror="alert(1)">' }).some((t) => t.includes('이벤트 속성')));
  assert.ok(errs({ ...manual, html: '' }).some((t) => t.includes('항목 HTML 이 비어')), '틀이 비면 [기본 틀 넣기]를 알려 준다');
  assert.ok(errs({ source: 'reservations', columns: [], saveTo: 'x' }).some((t) => t.includes('보여 줄 칸이 없습니다')), '옛 설정은 지금까지의 규칙');
});

test('목록: 누른 값 변수({접두어}_{칸})가 이 흐름의 변수로 잡힌다 — 다음 노드의 문구에서 쓰면 확인이 뜨지 않는다', () => {
  const b = GB();
  const start = b.n('start', '시작', { intent: '예약 변경' }, 0, 0);
  const list = b.n('list', '고르기', { from: 'manual', fields: [{ key: 'name', label: '이름', type: 'text' }, { key: 'price', label: '가격', type: 'number' }], rows: [{ name: '강남점', price: '1000' }], html: '<b>{name}</b>', css: '', pick: 'next', as: 'picked', maps: [{ field: 'price', how: 'amount', codes: [], missing: 'keep', emptyLabel: '', suffix: '원' }] }, 300, 0);
  const said = b.n('message', '안내', { text: '{picked_name} · {picked_price_label} · {picked_no}' }, 600, 0);
  b.e(start, '다음', list);
  b.e(list, '고름', said);
  const found = problems(flowOf(b.g), botOf([])).filter((p) => p.text.includes('변수 「picked'));
  assert.deepEqual(found, [], '누른 값 변수는 이 흐름에 있는 변수다');
});

test('문제 탭: 웹 콘텐츠 — 주소 · 선택자 규칙은 설계 서비스와 같은 저장 규칙으로 오류, 주소에 쓴 변수가 없으면 확인', () => {
  const graphWith = (cfg: Record<string, unknown>) => {
    const b = GB();
    const start = b.n('start', '시작', { intent: '예약 변경' }, 0, 0);
    const web = b.n('web', '상세', cfg, 300, 0);
    b.e(start, '다음', web);
    return b.g;
  };
  const all = (cfg: Record<string, unknown>) => problems(flowOf(graphWith(cfg)), botOf([]));
  const errs = (cfg: Record<string, unknown>) => all(cfg).filter((p) => p.level === 'err').map((p) => p.text);
  assert.deepEqual(errs({ from: 'url', url: 'https://example.test/branch/1', selector: 'main#product' }), []);
  assert.ok(errs({ from: 'url', url: 'https://{host}/b' }).some((t) => t.includes('호스트')), '호스트에는 변수를 못 넣는다');
  assert.ok(errs({ from: 'url', url: '' }).some((t) => t.includes('주소를 넣어')));
  assert.ok(errs({ from: 'url', url: 'https://example.test/', selector: 'a:hover' }).some((t) => t.includes('보여 줄 부분')));
  assert.ok(errs({ from: 'html', html: ' ' }).some((t) => t.includes('비어')));
  assert.ok(all({ from: 'url', url: 'https://example.test/b/{no_such_var}' }).some((p) => p.text.includes('no_such_var')), '주소에 쓴 변수도 「쓰는 곳」으로 잡힌다');
});

test('다른 봇 검사 — 봇 목록의 「오류 N건」은 지금 고른 봇이 아니라 그 봇의 등록 도구로 센다', async () => {
  const { S } = await import('@/lib/store');
  const { partById, portsOf } = await import('@/lib/catalog');
  const { varsProduced } = await import('@/lib/rules');
  const tool = (id: string) => ({ id, name: `${id} 도구`, desc: '', method: 'GET' as const, url: 'https://api.example.test/x', inputs: [], outputs: [{ key: `${id}_out`, label: '받은 값', type: 'text' as const, path: 'v' }] });
  const b = GB();
  const start = b.n('start', '시작', { intent: '예약 변경' }, 0, 0);
  const node = b.n('tool', '조회', { part: 'other_lookup', inputs: {} }, 300, 0);
  b.e(start, '다음', node);
  const flow = flowOf(b.g);
  const here = { ...botOf([flow]), id: 'b1', tools: [tool('mine')] } as Bot, other = { ...botOf([flow]), id: 'b2', tools: [tool('other_lookup')] } as Bot;
  const saved = { bots: S.bots, botId: S.botId };
  S.bots = [here, other]; S.botId = 'b1';
  try {
    const n = flow.graph.nodes.find((x) => x.type === 'tool')!;
    assert.equal(partById('other_lookup'), undefined, '인자 없이 부르면 지금 고른 봇 기준');
    assert.ok(!problems(flow, other).some((p) => p.text.includes('도구')), '그 봇의 등록 도구면 오류가 아니다');
    assert.ok(problems(flow, here).some((p) => p.text.includes('도구')), '지금 봇에는 없는 도구');
    assert.deepEqual(portsOf(n, other.flows, other.tools), ['성공', '대상 없음', '시스템 오류']);
    assert.deepEqual(varsProduced(n, other).map((v) => v.key), ['other_lookup_out']);
  } finally { S.bots = saved.bots; S.botId = saved.botId; }
});

test('모듈 바깥 변수 — 부르는 자리 앞에서 만든 변수는 오류가 아니고, 일부 부르는 곳만 만들면 경고', () => {
  const mb = GB();
  const ms = mb.n('start', '시작', {}, 0, 0);
  const mc = mb.n('condition', '회원 확인', { branches: [{ name: '회원', rows: [{ target: 'member_no', op: 'not_empty', value: '' }] }] }, 300, 0);
  const me = mb.n('end', '종료', { result: '완료' }, 600, 0);
  mb.e(ms, '다음', mc); mb.e(mc, '회원', me); mb.e(mc, '그 외', me);
  const mod = flowOf(mb.g, { id: 'm', name: '회원 모듈', kind: '모듈' });
  const caller = (id: string, makes: boolean) => {
    const b = GB();
    const s = b.n('start', '시작', { intent: '예약 변경' }, 0, 0);
    const call = b.n('module', '모듈', { module: 'm' }, 600, 0);
    if (makes) { const set = b.n('set', '저장', { key: 'member_no', value: '1' }, 300, 0); b.e(s, '다음', set); b.e(set, '다음', call); } else b.e(s, '다음', call);
    return flowOf(b.g, { id, name: id });
  };
  const errs = (bot: Bot) => problems(mod, bot).filter((p) => p.text.includes('member_no'));
  assert.deepEqual(errs(botOf([mod, caller('A', true)])), []);
  const some = errs(botOf([mod, caller('A', true), caller('B', false)]));
  assert.ok(some.length > 0 && some.every((p) => p.level === 'warn' && p.text.includes('「B」에서 부르면 없습니다')));
  assert.ok(errs(botOf([mod])).some((p) => p.level === 'err' && p.text.includes('이 모듈을 부르는 시나리오가 없습니다')));
});
