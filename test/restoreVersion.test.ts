// 판 되돌리기 뒤 편집기 값(E-D3 뒤 총괄 확인) — 서버가 돌려준 이름 · 고객용 이름 · rev 를 그대로 받아 「저장됨」이어야 한다.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { S } from '@/lib/store';
import { VS, restoreVersion } from '@/lib/versions';
import type { Bot, Flow, Graph } from '@/lib/types';

const g: Graph = { nodes: [{ id: 'n1', type: 'start', title: '시작', x: 0, y: 0, cfg: { intent: '환불 요청' } }], edges: [] } as unknown as Graph;

test('되돌리면 고객용 이름 · rev 가 서버 값으로 바뀌고 저장 안 됨이 아니다', async () => {
  const f = { id: 'f1', name: '환불 접수', savedName: '환불 접수', customerName: '환불 신청하기', savedCustomerName: '환불 신청하기', rev: 'r1', graph: g, saved: g, dirty: false, live: { ver: 2, graph: g, at: '', customerName: '환불 신청' } } as unknown as Flow;
  const saved = { bots: S.bots, botId: S.botId, vs: { ...VS } };
  S.bots = [{ id: 'b1', flows: [f] } as unknown as Bot]; S.botId = 'b1';
  Object.assign(VS, { flowId: 'f1', busy: false });
  const real = globalThis.fetch;
  const urls: string[] = [];
  globalThis.fetch = (async (url: string) => {
    urls.push(String(url));
    return new Response(JSON.stringify({ data: { id: 'f1', name: '환불 접수', customerName: '환불 신청', graph: g, updated: 'u2', rev: 'r2' } }), { status: 200 });
  }) as typeof fetch;
  try {
    await restoreVersion(2);
    assert.ok(urls[0].endsWith('/bots/b1/flows/f1/versions/2/restore'));
    assert.equal(f.customerName, '환불 신청');
    assert.equal(f.savedCustomerName, '환불 신청');
    assert.equal(f.rev, 'r2');
    assert.equal(f.dirty, false);
    assert.equal(VS.error, '');
  } finally {
    globalThis.fetch = real;
    S.bots = saved.bots; S.botId = saved.botId; Object.assign(VS, saved.vs);
  }
});
