// 저장할 때 판 싣기(QA 2026-12-07 B1 · B2) — 다른 탭이 먼저 저장한 것을 되돌리거나 덮어쓰지 않게.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addIntent, saveTools } from '@/lib/actions';
import { REV, S, SETTINGS } from '@/lib/store';
import type { Bot } from '@/lib/types';
import type { BotSettings } from '@/lib/settings';

type Call = { method: string; url: string; body: Record<string, unknown> };
function mockFetch(route: (c: Call, n: number) => { status: number; body: unknown }) {
  const calls: Call[] = [];
  const real = globalThis.fetch;
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    const c = { method: init?.method ?? 'GET', url: String(url), body: init?.body ? JSON.parse(String(init.body)) : {} };
    calls.push(c);
    const r = route(c, calls.length);
    return new Response(JSON.stringify(r.body), { status: r.status });
  }) as typeof fetch;
  return { calls, restore: () => { globalThis.fetch = real; } };
}
const settings = (brand: string) => ({ skin: { brand }, intro: { use: true, menus: [] }, tools: [] } as unknown as BotSettings);
const bot = () => ({ id: 'b1', name: '봇', intents: [], entities: [], contexts: [], flows: [], tools: [] } as unknown as Bot);
const apiBot = (extra: Record<string, unknown>) => ({ id: 'b1', name: '봇', intents: [], entities: [], contexts: [], flows: [], nlu: { ok: 0.7, ask: 0.4 }, ...extra });

test('API 도구 저장은 스킨 판을 싣고, 409 면 서버의 지금 스킨을 받아 도구만 얹어 다시 보낸다', async () => {
  S.bots = [bot()]; S.botId = 'b1';
  SETTINGS.saved.b1 = settings('#111111'); SETTINGS.rev.b1 = 'r1';
  const tools = [{ name: 't' }] as never[];
  const m = mockFetch((c) => {
    if (c.method === 'PATCH' && c.body.settingsBaseRev === 'r1') return { status: 409, body: { message: '먼저 저장됨' } };
    if (c.method === 'GET' && c.url.endsWith('/bots')) return { status: 200, body: { data: [apiBot({ settings: settings('#2E7D32'), settingsRev: 'r2' })] } };
    if (c.method === 'PATCH') return { status: 200, body: { data: apiBot({ settings: { ...settings('#2E7D32'), tools }, settingsRev: 'r3' }) } };
    return { status: 200, body: { data: { number: 1, deliveredAt: '', pending: 0, error: '' } } };
  });
  try {
    assert.equal(await saveTools(tools), null);
    const patches = m.calls.filter((c) => c.method === 'PATCH');
    assert.equal(patches.length, 2);
    assert.equal((patches[1].body.settings as BotSettings).skin.brand, '#2E7D32');
    assert.equal(patches[1].body.settingsBaseRev, 'r2');
    assert.equal(SETTINGS.rev.b1, 'r3');
  } finally { m.restore(); }
});

test('인텐트 저장은 nluBaseRev 를 싣고, 409 면 덮어쓰기 창을 띄운다', async () => {
  S.bots = [bot()]; S.botId = 'b1'; S.modal = null; REV.nlu.b1 = 'n1';
  const m = mockFetch(() => ({ status: 409, body: { message: '먼저 저장됨' } }));
  try {
    assert.equal(await addIntent('예약', ''), false);
    assert.equal(m.calls[0].body.nluBaseRev, 'n1');
    assert.equal((S.modal as { kind?: string } | null)?.kind, 'conflict');
  } finally { m.restore(); S.modal = null; }
});
