// E-5b — 목록 노드 「그만둠」 출구(cfg.leaveExit): 고르는 · html 틀 목록에서만 포트, 비우면 경고(runtime f0f79bd 와 같은 사본)
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { portTone } from '@/lib/catalog';
import { GB } from '@/lib/graph';
import { listPorts } from '@/lib/list';
import { problems } from '@/lib/rules';
import type { Bot, Flow } from '@/lib/types';

const html = '<div>{name}</div>';

test('E-5b. 켜면 고르는 목록에 「그만둠」 포트, 끄거나 보여 주기만 · 옛 설정이면 없음', () => {
  assert.deepEqual(listPorts({ html, from: 'var', leaveExit: true }), ['고름', '0건', '그만둠']);
  assert.deepEqual(listPorts({ html, from: 'manual', elseExit: true, leaveExit: true }), ['고름', '그 외', '그만둠']);
  assert.deepEqual(listPorts({ html, from: 'var' }), ['고름', '0건']);
  assert.deepEqual(listPorts({ html, from: 'var', pick: 'link', leaveExit: true }), ['다음', '0건'], '고르지 않는 목록은 그만둠 없음');
  assert.ok(!listPorts({ from: 'var', leaveExit: true }).includes('그만둠'), 'html 틀이 없는 옛 설정은 그만둠 없음');
  assert.equal(portTone('그만둠'), 'warn');
});

test('E-5b. 「그만둠」을 잇지 않으면 경고', () => {
  const b = GB();
  const s = b.n('start', '시작', { intent: '예약 보기' }, 0, 0);
  const list = b.n('list', '예약 목록', { html, from: 'manual', rows: [{ name: 'A' }], leaveExit: true, saveTo: 'pick' }, 300, 0);
  const end = b.n('end', '종료', null, 600, 0);
  b.e(s, '다음', list); b.e(list, '고름', end);
  const f = { id: 'f', name: '예약 보기', kind: '일반', active: true, graph: b.g, saved: b.g, savedName: '예약 보기', live: null, updated: '', dirty: false } as unknown as Flow;
  const bot = { id: 'b', name: '봇', desc: '', channels: [], intents: [{ name: '예약 보기', desc: '', examples: [], slots: [], answer: '' }], entities: [], contexts: [], flows: [f], history: [], evals: [], tools: [], nlu: { ok: 0.6, ask: 0.4 } } as unknown as Bot;
  assert.ok(problems(f, bot).some((p) => p.level === 'warn' && p.port === '그만둠'));
});
