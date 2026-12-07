// 4-FM 프론트 3 — 문제 탭: 폼의 목록 항목이 고른 API 도구가 없으면 「목록 API 도구」(선택지 항목과 구분)
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GB } from '@/lib/graph';
import { problems } from '@/lib/rules';
import type { Bot, Flow } from '@/lib/types';

const botOf = (flows: Flow[]): Bot => ({ id: 'b', name: '봇', desc: '', channels: [], intents: [{ name: '예약 변경', desc: '', examples: [], slots: [], answer: '' }], entities: [], contexts: [], flows, history: [], evals: [], tools: [], nlu: { ok: 0.6, ask: 0.4 } } as unknown as Bot);

function formFlow(field: Record<string, unknown>): Flow {
  const b = GB();
  const start = b.n('start', '시작', { intent: '예약 변경' }, 0, 0);
  const form = b.n('form', '예약 고르기', { title: '예약 고르기', sayToSubmit: false, fields: [field] }, 300, 0);
  const end = b.n('end', '종료', null, 600, 0);
  b.e(start, '다음', form); b.e(form, '완료', end);
  return { id: 'f', name: '예약 변경', kind: '일반', active: true, graph: b.g, saved: b.g, savedName: '예약 변경', live: null, updated: '', dirty: false } as unknown as Flow;
}
const toolText = (field: Record<string, unknown>) => { const f = formFlow(field); return problems(f, botOf([f])).map((p) => p.text).filter((t) => t.includes('API 도구 「없는_도구」')); };

test('목록 항목의 없는 API 도구는 「목록 API 도구」', () => {
  const texts = toolText({ key: 'pick', label: '예약', type: 'list', required: true, source: { tool: '없는_도구', inputs: {}, list: 'items', value: 'id' } });
  assert.equal(texts.length, 1);
  assert.match(texts[0], /「예약」: 목록 API 도구 「없는_도구」가 이 봇의 API 도구에 없습니다/);
});

test('선택지 항목은 그대로 「선택지 API 도구」', () => {
  const texts = toolText({ key: 'branch', label: '지점', type: 'select', required: true, source: { tool: '없는_도구', inputs: {}, list: 'items', value: 'code' } });
  assert.equal(texts.length, 1);
  assert.match(texts[0], /「지점」: 선택지 API 도구 「없는_도구」/);
});
