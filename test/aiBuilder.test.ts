// AI 봇 만들기 대화 창(lib/aiBuilder.ts) — 진행 줄 붙이기 · 계획 카드 단추 자리 · 수 한 줄.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { countsLine, isLivePlan, mergeEvents, mergeRun, type AbEvent, type AbRun } from '@/lib/aiBuilder';

const ev = (seq: number, type: 'assistant' | 'plan' = 'assistant'): AbEvent => (type === 'plan'
  ? { seq, at: '', type, plan: { summary: '', items: [], counts: {} } }
  : { seq, at: '', type, text: `말 ${seq}` });
const run = (over: Partial<AbRun>): AbRun => ({
  id: 'r1', botId: 'b', mode: 'mock', status: 'running', phase: 'planning', waitingFor: null, plan: null,
  usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 }, limits: { maxTokensPerCall: 1, maxToolRounds: 1, maxTotalTokens: 1 },
  events: [], lastSeq: 0, stop: null, report: null, ...over,
});

test('진행 줄은 이미 받은 seq 를 버리고 차례대로 붙인다', () => {
  const have = [ev(1), ev(2)];
  assert.deepEqual(mergeEvents(have, [ev(4), ev(2), ev(3)]).map((e) => e.seq), [1, 2, 3, 4]);
  assert.equal(mergeEvents(have, [ev(1)]), have, '새 줄이 없으면 그대로');
});

test('after 로 받은 실행은 앞 줄을 지우지 않고, 다른 실행이면 통째로 바꾼다', () => {
  const prev = run({ events: [ev(1), ev(2)], lastSeq: 2 });
  assert.deepEqual(mergeRun(prev, run({ events: [ev(3)], lastSeq: 3, status: 'waiting' })).events.map((e) => e.seq), [1, 2, 3]);
  assert.deepEqual(mergeRun(prev, run({ id: 'r2', events: [ev(1)] })).events.map((e) => e.seq), [1]);
});

test('[이대로 만들기]는 확인을 기다리는 마지막 계획 카드에만', () => {
  const r = run({ status: 'waiting', waitingFor: 'confirm', events: [ev(1, 'plan'), ev(2), ev(3, 'plan')] });
  assert.equal(isLivePlan(r, 3), true);
  assert.equal(isLivePlan(r, 1), false, '고쳐 달라기 전의 옛 계획');
  assert.equal(isLivePlan({ ...r, waitingFor: 'reply' }, 3), false);
  assert.equal(isLivePlan({ ...r, status: 'running', waitingFor: null }, 3), false);
});

test('계획 수 한 줄은 0 인 것을 빼고 정해진 차례로', () => {
  assert.equal(countsLine({ summary: '', items: [], counts: { eval: 3, intent: 2, doc: 0, scenario: 1 } }), '인텐트 2 · 시나리오 1 · 평가 문장 3');
  assert.equal(countsLine({ summary: '', items: [], counts: {} }), '만들 것 없음');
});
