// 봇 테스트(4-F B) 입력 검사 · 턴 기록.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inputErrors, noteTurn, parseStartVars } from '@/lib/botTest';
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
