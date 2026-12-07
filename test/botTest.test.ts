// 봇 테스트(4-F B) 입력 검사 · 턴 기록과 흐름 지도(4-F A2) 자리 계산.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inputErrors, noteTurn, parseStartVars } from '@/lib/botTest';
import type { FlowLinks } from '@/lib/flowLinks';
import { MAP, flowMap } from '@/lib/flowMap';
import type { TestTurn } from '@/lib/preview';

test('시작 변수: 이름=값 줄을 읽고 sys_ · 틀린 이름 · 긴 값을 막는다', () => {
  const r = parseStartVars('plan = gold\n\nsys_channel=web\n1bad=x\nmemo=' + 'a'.repeat(501) + '\nempty');
  assert.deepEqual(r.vars, { plan: 'gold', empty: '' });
  assert.equal(r.errors.length, 3);
  assert.match(r.errors[0], /sys_/);
  const many = parseStartVars(Array.from({ length: 31 }, (_, i) => `v${i}=1`).join('\n'));
  assert.match(many.errors.at(-1) ?? '', /30개/);
});

test('입력값 검사: 길이 · sys_ 값을 막고, 맞으면 오류 없음', () => {
  assert.deepEqual(inputErrors({ caller: '01012345678', customerId: 'c-1', startCode: 'promo', vars: 'a=1' }), []);
  const errs = inputErrors({ caller: '9'.repeat(101), customerId: 'sys_x', startCode: '', vars: '' });
  assert.equal(errs.length, 2);
});

test('턴 기록: 지나간 흐름은 처음 지난 차례대로 한 번씩, 컨텍스트는 최신으로', () => {
  const b = { turns: [] as TestTurn[], flowsSeen: [] as string[], context: null };
  const turn = (flows: string[]): TestTurn => ({ input: null, nlu: null, path: [], flows, trace: [] });
  noteTurn(b, { turn: turn(['f1', 'f2']), context: { saved: [], system: [], note: '' } as never });
  noteTurn(b, { turn: turn(['f2', 'f3']) });
  assert.equal(b.turns.length, 2);
  assert.deepEqual(b.flowsSeen, ['f1', 'f2', 'f3']);
  assert.ok(b.context);
});

const link = (id: string, kind: FlowLinks['kind'], more: Partial<FlowLinks> = {}): FlowLinks => ({ id, name: id, kind, active: true, archived: false, entry: null, calls: [], calledBy: [], jumpsTo: [], jumpedFrom: [], handoffs: 0, broken: [], ...more });

test('흐름 지도: 입구 · 흐름 · 모듈 세 열, 보관 흐름은 빠지고 화살표는 있는 상자끼리만', () => {
  const links = [
    link('start', '시작'),
    link('order', '일반', { calls: [{ flow: 'auth', via: '인증', results: [] }], jumpsTo: [{ flow: 'gone', via: '이동' }, { flow: 'faq', via: '이동' }] }),
    link('faq', '일반'),
    link('auth', '모듈'),
    link('old', '일반', { archived: true }),
  ];
  const m = flowMap(links, [{ label: '주문', flowId: 'order' }, { label: '주문2', flowId: 'order' }, { label: '없음', flowId: 'old' }]);
  const col = Object.fromEntries(m.boxes.map((b) => [b.id, b.col]));
  assert.deepEqual(col, { '@intro': 0, '@greet': 0, start: 1, order: 1, faq: 1, auth: 2 });
  assert.deepEqual(m.edges.map((e) => `${e.from}>${e.to}:${e.kind}`), ['@intro>order:entry', '@greet>start:entry', 'order>auth:call', 'order>faq:jump']);
  // 마지막 줄 상자 밑으로 내려가는 되돌아가는 선(줄 간격 최대 12 + 24)과 선 굵기까지 그림 안에 든다
  const lastBottom = MAP.pad + 3 * (MAP.h + MAP.gapY) - MAP.gapY;
  assert.ok(m.height >= lastBottom + 12 + 24 + 3, `height ${m.height}`);
  // 오른쪽 열 상자에서 오른쪽으로 나가는 되돌아가는 선(20)도 그림 안에 든다
  assert.ok(m.boxes.every((b) => b.x + MAP.w + 20 + 3 <= m.width));
  assert.ok(m.boxes.every((b) => b.x + MAP.w <= m.width));
});

/* 고칠 목록 AIB 화면 G — 「테스트 대화 시작」 창도 고객 화면처럼 대화가 끝난 뒤에도 입력을 연다 */
import { ENDED_LINE, canType } from '@/lib/botTest';

test('G. 끝 노드를 지난 테스트 대화도 입력란이 열려 있다', () => {
  assert.equal(canType({ id: 's1', view: { ended: true } }), true, '시작 인사가 start → end 인 봇도 이어 말할 수 있다');
  assert.equal(canType({ id: 's1', view: { ended: false } }), true);
  assert.equal(canType({ id: '', view: null }), false, '세션을 여는 중에는 닫힘');
  assert.equal(canType(null), false);
  assert.match(ENDED_LINE, /이어서 말하면/);
  assert.match(ENDED_LINE, /↻/);
});
