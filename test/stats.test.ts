// 통계(4-ST) — 기간 규칙(서버 422 와 같음) · 주소 · 막대 묶기 · 시나리오 · 이탈 노드 이름 · 불러오기(계약 모양의 가짜 응답).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { api } from '@/lib/api';
import {
  STATS, barsOf, botStats, flowRows, loadStats, nodeRows, pct, presetOf, presetRange, rangeError, rangeFromSearch, rangeSearch, seoulToday, sortFlows, spanDays,
  type BotStats, type StatsDay,
} from '@/lib/stats';
import { parsePath, pathOf } from '@/lib/url';
import type { Bot } from '@/lib/types';

const contract = JSON.parse(readFileSync(new URL('./fixtures/stats-contract.json', import.meta.url), 'utf8')) as BotStats;
const T = '2026-12-08';

test('한국 시간 오늘 — UTC 15시가 다음 날 0시', () => {
  assert.equal(seoulToday(Date.parse('2026-12-07T14:59:00Z')), '2026-12-07');
  assert.equal(seoulToday(Date.parse('2026-12-07T15:00:00Z')), '2026-12-08');
});

test('기간 단추 — 「최근 7일」은 오늘을 넣은 7일, 같은 기간이면 그 단추', () => {
  assert.deepEqual(presetRange('today', T), { from: T, to: T });
  assert.deepEqual(presetRange('7', T), { from: '2026-12-02', to: T });
  assert.equal(spanDays(presetRange('90', T)), 90);
  assert.equal(presetOf({ from: '2026-11-09', to: T }, T), '30');
  assert.equal(presetOf({ from: '2026-12-01', to: '2026-12-03' }, T), 'custom');
});

test('직접 고르기 — 1~90일, 미래 · 거꾸로 · 빈 날짜는 막는다', () => {
  assert.equal(rangeError({ from: '2026-09-10', to: T }, T), '');
  assert.match(rangeError({ from: '2026-09-09', to: T }, T), /90일까지.*91일/);
  assert.match(rangeError({ from: T, to: '2026-12-09' }, T), /오늘보다 뒤/);
  assert.match(rangeError({ from: '2026-12-05', to: '2026-12-04' }, T), /뒤에 있어요/);
  assert.match(rangeError({ from: '', to: T }, T), /골라/);
  assert.match(rangeError({ from: '2026-02-30', to: T }, T), /골라/);
});

test('주소 — stats 경로와 ?from&to, 틀리면 최근 7일', () => {
  assert.deepEqual(parsePath('/b/b1/stats'), { route: 'stats', botId: 'b1' });
  assert.equal(pathOf({ route: 'stats', botId: 'b1' }) + rangeSearch({ from: '2026-12-01', to: T }), '/b/b1/stats?from=2026-12-01&to=2026-12-08');
  assert.deepEqual(rangeFromSearch('?from=2026-12-01&to=2026-12-08', T), { from: '2026-12-01', to: T });
  assert.deepEqual(rangeFromSearch('?from=2026-12-01&to=2027-01-01', T), presetRange('7', T));
  assert.deepEqual(rangeFromSearch('', T), presetRange('7', T));
});

const days = (n: number): StatsDay[] => Array.from({ length: n }, (_, i) => ({ date: new Date(Date.UTC(2026, 8, 10 + i)).toISOString().slice(0, 10), sessions: 3, solved: 1, handoff: 1, dropped: 0, missed: 1, other: 0 }));
test('막대 — 31일까지는 하루씩, 넘으면 7일씩 묶고 합친다', () => {
  assert.equal(barsOf(days(31)).length, 31);
  assert.equal(barsOf(days(31))[0].label, '9/10');
  const w = barsOf(days(90));
  assert.equal(w.length, 13);
  assert.deepEqual([w[0].label, w[0].sessions, w[0].solved], ['9/10~9/16', 21, 7]);
  assert.deepEqual([w[12].from, w[12].to, w[12].sessions], ['2026-12-03', '2026-12-08', 18], '마지막 묶음은 남은 날만');
});

const node = (id: string, type: string, title: string) => ({ id, type, title, cfg: {}, x: 0, y: 0 });
const bot = { flows: [
  { id: 'f3', name: '회의실 예약', graph: { nodes: [node('n7', 'form', '예약 정보'), node('n8', 'call', '본인 확인 부르기')], edges: [] } },
  { id: 'm1', name: '본인 확인', graph: { nodes: [node('k2', 'form', '회원 확인')], edges: [] } },
] } as unknown as Pick<Bot, 'flows'>;

test('시나리오별 — 지금 이름 · 완료율, 지운 시나리오, 줄 세우기', () => {
  const s = { ...contract, flows: [...contract.flows, { flowId: 'gone', entered: 40, done: 10, handoff: 0, dropped: 1, stops: 0, nodes: [] }, { flowId: 'm1', entered: 0, done: 0, handoff: 0, dropped: 0, stops: 0, nodes: [] }] };
  const rows = flowRows(s, bot);
  assert.deepEqual(rows.map((r) => [r.name, r.gone, r.doneRate]), [['회의실 예약', false, 20 / 30], ['(지운 시나리오)', true, 0.25], ['본인 확인', false, null]]);
  assert.deepEqual(sortFlows(rows, 'entered').map((r) => r.flowId), ['gone', 'f3', 'm1']);
  assert.deepEqual(sortFlows(rows, 'done').map((r) => r.flowId), ['f3', 'gone', 'm1'], '완료는 완료율 순, 없음(null)은 끝');
  assert.deepEqual(sortFlows(rows, 'name', true).map((r) => r.name), ['(지운 시나리오)', '본인 확인', '회의실 예약']);
});

test('이탈 노드 — 이름 · 진입 대비, 모듈 안은 「부른 흐름 › 모듈 › 노드」, 지운 노드는 누를 수 없음', () => {
  const f = { ...contract.flows[0], nodes: [...contract.flows[0].nodes, { nodeId: 'k2', moduleId: 'm1', dropped: 2, stops: 0 }, { nodeId: 'x9', moduleId: null, dropped: 0, stops: 1 }, { nodeId: 'k2', moduleId: 'gone', dropped: 1, stops: 0 }] };
  assert.deepEqual(nodeRows(f, bot).map((n) => [n.path.join(' › '), n.type, n.at, n.rate]), [
    ['회의실 예약 › 예약 정보', 'form', { flowId: 'f3', nodeId: 'n7' }, 5 / 30],
    ['회의실 예약 › 본인 확인 › 회원 확인', 'form', { flowId: 'm1', nodeId: 'k2' }, 2 / 30],
    ['회의실 예약 › (지운 노드)', null, null, 1 / 30],
    ['회의실 예약 › (지운 모듈) › (지운 노드)', null, null, 1 / 30],
  ]);
  assert.deepEqual([pct(0.68), pct(1 / 3), pct(null)], ['68%', '33.3%', '—']);
});

test('불러오기 — 계약 모양 응답은 봇 · 기간마다 두고, 403 은 가림 문장 · 503 은 오류 문장', async () => {
  const orig = api.botStats;
  const r = { from: '2026-12-02', to: T };
  try {
    const asked: string[] = [];
    api.botStats = async (b, from, to) => { asked.push(`${b}:${from}~${to}`); return contract; };
    await loadStats('b1', r);
    assert.deepEqual([asked, STATS.error, STATS.hidden, botStats('b1', r)?.totals.sessions], [['b1:2026-12-02~2026-12-08'], '', '', 120]);
    api.botStats = async () => { throw Object.assign(new Error('읽기 전용 데모에서는 대화 기록을 볼 수 없습니다.'), { status: 403 }); };
    await loadStats('b2', r);
    assert.deepEqual([STATS.hidden, STATS.error], ['읽기 전용 데모에서는 대화 기록을 볼 수 없습니다.', '']);
    api.botStats = async () => { throw Object.assign(new Error('대화 실행 서비스가 꺼져 있습니다.'), { status: 503 }); };
    await loadStats('b3', r);
    assert.deepEqual([STATS.hidden, STATS.error], ['', '대화 실행 서비스가 꺼져 있습니다.']);
  } finally { api.botStats = orig; STATS.error = ''; STATS.hidden = ''; }
});
