// AI 봇 만들기 대화 창(lib/aiBuilder.ts) — 진행 줄 붙이기 · 계획 카드 단추 자리 · 수 한 줄.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { countsLine, isLivePlan, mergeEvents, mergeRun, reportTitle, stopLine, type AbEvent, type AbRun } from '@/lib/aiBuilder';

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

/* ── 고칠 목록 AIB 화면(2026-12-07) A · B · C ── */
import { evalLine, infoLine, isDone, reportFlowLink } from '@/lib/aiBuilder';

test('A. 평가 비율은 서버가 준 % 그대로 — 1/3 이면 33%(3300% 아님)', () => {
  assert.deepEqual(evalLine({ total: 3, correct: 1, rate: 33 }), { text: '1 / 3 맞음 · 33%', tone: 'err' });
  assert.equal(evalLine({ total: 3, correct: 3, rate: 100 }).tone, 'ok');
  assert.equal(evalLine({ total: 10, correct: 8, rate: 80 }).tone, 'warn');
  assert.deepEqual(evalLine({ total: 0, correct: 0, rate: null }), { text: '0 / 0 맞음', tone: '' });
});

test('B. 공개한 판이 있으면 판 비교 링크, 공개 전이면 편집기 링크와 맞는 문구', () => {
  assert.deepEqual(reportFlowLink({ link: '/b/x/flows/ai_a?versions=1', liveVersion: 2 }), { href: '/b/x/flows/ai_a?versions=1', note: '누르면 판 비교 창이 열립니다' });
  assert.equal(reportFlowLink({ link: '/b/x/flows/ai_a?versions=1', liveVersion: null }).href, '/b/x/flows/ai_a');
});

test('C. 끝 보고를 낸 실행 · 끝난 실행은 「끝남」 — 새 요청은 새 실행, [멈추기] 숨김', () => {
  const report = { flows: [], docs: [], intents: { added: [], extended: [] }, entities: [], evals: null, unresolved: [], summary: '', usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } };
  assert.equal(isDone(null), true);
  assert.equal(isDone(run({ status: 'ended' })), true);
  assert.equal(isDone(run({ status: 'waiting', waitingFor: 'reply', report })), true);
  assert.equal(isDone(run({ status: 'waiting', waitingFor: 'reply' })), false, '만드는 중 질문은 답을 기다린다');
  assert.equal(isDone(run({ status: 'waiting', waitingFor: 'confirm' })), false);
  assert.equal(isDone(run({ status: 'running' })), false);
});

test('D. 창을 열자마자 모드, 서버가 주면 토큰 상한까지 한 줄로', () => {
  assert.equal(infoLine({ label: '흉내(mock)' }), '지금 모드 · 흉내(mock)');
  assert.equal(infoLine({ label: 'Claude', limits: { maxTokensPerCall: 8000, maxToolRounds: 30, maxTotalTokens: 200000 } }), '지금 모드 · Claude · 토큰 상한 200,000(한 번에 8,000) · 도구 30번');
});

test('끝 보고 머리 — 멈춘 실행은 「다 만들었습니다」가 아니다', () => {
  assert.equal(reportTitle({ stop: { reason: 'done', message: '' } }), '다 만들었습니다');
  assert.equal(reportTitle({ stop: null }), '다 만들었습니다');
  assert.equal(reportTitle({ stop: { reason: 'cancelled', message: '' } }), '멈췄습니다');
  assert.equal(reportTitle({ stop: { reason: 'token_limit', message: '' } }), '중간에 멈췄습니다');
});

test('멈춤 줄 — 저장한 것이 없으면 「이미 저장한 초안」 뒷말을 붙이지 않는다(AIB L)', () => {
  const stop = { reason: 'cancelled', message: '멈췄습니다.' };
  assert.equal(stopLine({ stop, saved: false }), '멈췄습니다.');
  assert.equal(stopLine({ stop, saved: true }), '멈췄습니다. — 이미 저장한 초안은 남아 있습니다.');
  assert.equal(stopLine({ stop }), '멈췄습니다. — 이미 저장한 초안은 남아 있습니다.');
  assert.equal(stopLine({ stop: { reason: 'limit', message: '' }, saved: true }), '멈췄습니다');
});
