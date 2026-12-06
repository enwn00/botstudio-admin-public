// 쓰지 않는 변수 지우기 — 서버 판정(usage) 받기, 지우면 서버 목록으로 바꾸기, 쓰는 곳이 있어 막히면(409) 서버 문장을 그대로 남기기.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CX, deleteContext, loadContextUsage } from '@/lib/contextsEdit';
import { S } from '@/lib/store';
import type { Bot } from '@/lib/types';

type Call = { method: string; url: string };
function mockFetch(routes: (c: Call) => { status: number; body: unknown }) {
  const calls: Call[] = [];
  const real = globalThis.fetch;
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    const c = { method: init?.method ?? 'GET', url: String(url) };
    calls.push(c);
    const r = routes(c);
    return new Response(JSON.stringify(r.body), { status: r.status });
  }) as typeof fetch;
  return { calls, restore: () => { globalThis.fetch = real; } };
}
const bot = () => ({ id: 'b1', name: '봇', contexts: [{ name: 'old_memo', desc: '', group: '새로 등록' }, { name: 'member_no', desc: '', group: '회원' }], flows: [] } as unknown as Bot);
const usage = { data: [{ name: 'old_memo', used: false, where: [] }, { name: 'member_no', used: true, where: ['흐름 회의실 예약'] }] };

test('쓰임 받기 — 이름마다 used · where', async () => {
  const m = mockFetch(() => ({ status: 200, body: usage }));
  try {
    await loadContextUsage('b1');
    assert.deepEqual(CX.usage.b1?.member_no, { name: 'member_no', used: true, where: ['흐름 회의실 예약'] });
    assert.equal(CX.usage.b1?.old_memo.used, false);
    assert.match(m.calls[0].url, /\/bots\/b1\/contexts\/usage$/);
  } finally { m.restore(); }
});

test('지우기 — 성공하면 서버가 준 목록으로 바꾸고, 409 면 서버 문장을 그 줄에 남김', async () => {
  S.bots = [bot()]; S.botId = 'b1';
  const ok = mockFetch((c) => (c.method === 'DELETE' ? { status: 200, body: { data: { contexts: [{ name: 'member_no', desc: '', group: '회원' }] } } } : { status: 200, body: usage }));
  try {
    await deleteContext('old_memo');
    assert.deepEqual(S.bots[0].contexts.map((c) => c.name), ['member_no']);
    assert.ok(ok.calls.some((c) => c.method === 'DELETE' && c.url.endsWith('/bots/b1/contexts/old_memo')));
    assert.equal(CX.failed.old_memo, undefined);
  } finally { ok.restore(); }

  const blocked = mockFetch((c) => (c.method === 'DELETE' ? { status: 409, body: { message: '「member_no」는 「흐름 회의실 예약」에서 쓰고 있어 지울 수 없습니다.', where: ['흐름 회의실 예약'] } } : { status: 200, body: usage }));
  try {
    await deleteContext('member_no');
    assert.equal(CX.failed.member_no, '「member_no」는 「흐름 회의실 예약」에서 쓰고 있어 지울 수 없습니다.');
    assert.deepEqual(S.bots[0].contexts.map((c) => c.name), ['member_no'], '막히면 목록은 그대로');
    assert.equal(CX.busy, '');
  } finally { blocked.restore(); }
});
