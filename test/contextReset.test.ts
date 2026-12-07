// 값 초기화(4-CTX) — 검사 문장(대화 실행 서비스 · 설계 서비스와 같은 사례 파일), 저장 이름 바꾸기가 비우기 줄 · 들어갈 때 비우기의 이름도 바꾸는지.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { GB } from '@/lib/graph';
import { ctxNodeErrors, setLines, startSlotWarning } from '@/lib/rules';
import { renamePlaces, renameUses } from '@/lib/renameRefs';
import type { Bot, Flow, GNode } from '@/lib/types';

test('검사 — 저장 막는 오류의 사례 파일(set-rules.json)이 대화 실행 서비스 · 설계 서비스와 같은 문장', () => {
  const { cases } = JSON.parse(readFileSync(path.join(import.meta.dirname, 'fixtures', 'set-rules.json'), 'utf8')) as { cases: { name: string; node: Pick<GNode, 'type' | 'cfg' | 'clear'>; errors: string[] }[] };
  for (const c of cases) assert.deepEqual(ctxNodeErrors(c.node, '「T」'), c.errors, c.name);
  const { startSlots } = JSON.parse(readFileSync(path.join(import.meta.dirname, 'fixtures', 'set-rules.json'), 'utf8')) as { startSlots: { name: string; node: Pick<GNode, 'type' | 'clear'>; slots: string[]; warning: string | null }[] };
  for (const c of startSlots) assert.equal(startSlotWarning(c.node, '「T」', c.slots), c.warning, c.name);
});

test('옛 모양 { key, value } 는 값 넣기 한 줄로 읽는다', () => {
  assert.deepEqual(setLines({ key: 'a', value: '{b}' }), [{ op: 'set', key: 'a', value: '{b}' }]);
});

test('저장 이름 바꾸기 — 값 넣기 줄의 {이름}, 비우기 줄 · 들어갈 때 비우기의 고른 이름 · 남길 이름을 함께 바꾼다', () => {
  const b = GB();
  const s = b.n('start', '시작', { intent: '' }, 0, 0);
  const ask = b.n('choice', '종류 묻기', { text: '고르세요', saveTo: 'kind', options: [{ label: '개인' }] }, 300, 0);
  const set = b.n('set', '정리', { lines: [{ op: 'set', key: 'note', value: '{kind} 고객' }, { op: 'clear', keys: ['kind', 'kindness'] }, { op: 'clear', scope: 'flow', keep: ['kind'] }] }, 600, 0);
  const msg = b.n('message', '안내', { text: '' }, 900, 0);
  b.e(s, '다음', ask); b.e(ask, '개인', set); b.e(set, '다음', msg);
  const f = { id: 'f', name: '흐름', kind: '일반', active: true, graph: b.g, saved: b.g, savedName: '흐름', live: null } as unknown as Flow;
  const node = (id: string) => f.graph.nodes.find((n) => n.id === id)!;
  node(msg).clear = { keys: ['kind'] };
  const bot = { id: 'b', name: '봇', desc: '', channels: [], intents: [], entities: [], contexts: [], flows: [f], tools: [], nlu: { ok: 0.6, ask: 0.4 } } as unknown as Bot;
  node(ask).cfg.saveTo = 'cust_type';
  const map = { kind: 'cust_type' };
  assert.deepEqual(renamePlaces(f, map, bot).map((p) => `${p.title}/${p.where}`), ['정리/값', '정리/비우기', '정리/비우기 남길 이름', '안내/들어갈 때 비우기']);
  f.graph.nodes.forEach((n) => renameUses(n, map));
  assert.deepEqual(node(set).cfg.lines, [{ op: 'set', key: 'note', value: '{cust_type} 고객' }, { op: 'clear', keys: ['cust_type', 'kindness'] }, { op: 'clear', scope: 'flow', keep: ['cust_type'] }]);
  assert.deepEqual(node(msg).clear, { keys: ['cust_type'] });
});
