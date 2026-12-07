// 차트 노드(4-12) — 편집기가 쓰는 규칙: 노드 목록 · 출구, 문제 탭(원본 · 가로축 · 계열, 원본이 목록 변수인가), 저장 검사 문장(실행 서비스와 같은 사본).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PALETTE, TYPES, defaultCfg, listColumnsOf, portsOf } from '@/lib/catalog';
import { chartCfgErrors, chartNumber } from '@/lib/chart';
import { GB } from '@/lib/graph';
import { problems } from '@/lib/rules';
import type { Bot, Flow, Graph } from '@/lib/types';

const flowOf = (graph: Graph): Flow => ({ id: 'f1', name: '주문 보기', kind: '일반', active: true, graph, saved: graph, savedName: '주문 보기', live: null, updated: '', dirty: false });
const botOf = (flows: Flow[]): Bot => ({ id: 'b', name: '봇', desc: '', channels: [], intents: [{ name: '주문 보기', desc: '', examples: [], slots: [], answer: '' }], entities: [], contexts: [], flows, history: [], evals: [], tools: [], nlu: { ok: 0.6, ask: 0.4 } } as unknown as Bot);

/** 시작 → 예시 도구(일별 주문 수) → 차트 → 종료 */
function chartFlow(cfg: Record<string, unknown>) {
  const b = GB();
  const start = b.n('start', '시작', { intent: '주문 보기' }, 0, 0);
  const tool = b.n('tool', '주문 수', { part: 'sample_daily_orders', inputs: {} }, 300, 0);
  const chart = b.n('chart', '주문 차트', cfg, 600, 0);
  const end = b.n('end', '종료', null, 900, 0);
  b.e(start, '다음', tool); b.e(tool, '성공', chart); b.e(tool, '대상 없음', chart); b.e(tool, '시스템 오류', end);
  b.e(chart, '다음', end); b.e(chart, '0건', end); b.e(chart, '불러오지 못함', end);
  return flowOf(b.g);
}
const chartProblems = (cfg: Record<string, unknown>) => { const f = chartFlow(cfg); return problems(f, botOf([f])).filter((p) => p.text.includes('「주문 차트」')).map((p) => `${p.level}:${p.text}`); };

test('노드 목록 · 출구 · 기본 설정 · 예시 도구의 칸', () => {
  assert.equal(TYPES.chart.label, '차트');
  assert.ok(PALETTE[0][1].includes('chart'));
  assert.deepEqual(portsOf({ id: 'c', type: 'chart', title: '', cfg: defaultCfg('chart'), x: 0, y: 0 }), ['다음', '0건', '불러오지 못함']);
  assert.deepEqual(listColumnsOf('daily_orders').map(([k]) => k), ['day', 'orders', 'cancels'], '예시 API 도구의 목록 칸도 고를 수 있다');
});

test('문제 탭 — 다 고르면 없음, 원본 · 가로축 · 계열이 없으면 오류, 원본이 목록 변수가 아니면 오류', () => {
  const ok = { source: 'daily_orders', kind: 'bar', x: 'day', series: [{ field: 'orders', label: '주문 수' }] };
  assert.deepEqual(chartProblems(ok), []);
  assert.deepEqual(chartProblems(defaultCfg('chart')), [
    'err:「주문 차트」: 원본 목록 변수를 골라 주세요', 'err:「주문 차트」: 가로축 칸을 골라 주세요', 'err:「주문 차트」: 계열(세로축 숫자 칸)을 하나 이상 넣어 주세요',
  ]);
  assert.deepEqual(chartProblems({ ...ok, source: 'member_name' }), ['err:「주문 차트」의 원본 「member_name」는 목록 변수가 아닙니다', 'warn:「주문 차트」 차트 원본: 변수 「member_name」가 이 흐름에 없습니다']);
});

test('저장 검사 문장 · 숫자 읽기 — 실행 서비스와 같다', () => {
  assert.deepEqual(chartCfgErrors({ series: [{ field: 'orders', label: '주문 수가 아주 많은 날을 세는 계열입니다' }], title: '가'.repeat(61) }, '「차트」'), ['「차트」의 1번째 계열: 표시명은 20자까지입니다', '「차트」: 제목은 60자까지입니다']);
  assert.deepEqual(['1,234', '12.5', '집계 중'].map(chartNumber), [1234, 12.5, null]);
});
