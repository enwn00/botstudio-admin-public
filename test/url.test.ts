// 화면 ↔ 주소(UIUX 전수조사 A2) — 새로 고침 · 뒤로 가기 · 링크 공유가 그 화면으로 오는지.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parsePath, pathOf } from '@/lib/url';

test('화면을 주소로', () => {
  assert.equal(pathOf({ route: 'bots', botId: 'b1' }), '/');
  assert.equal(pathOf({ route: 'refs', botId: 'b1' }), '/refs');
  assert.equal(pathOf({ route: 'home', botId: 'b1' }), '/b/b1');
  assert.equal(pathOf({ route: 'skin', botId: 'b1' }), '/b/b1/skin');
  assert.equal(pathOf({ route: 'editor', botId: 'b1', flowId: 'f 1' }), '/b/b1/flows/f%201');
});

test('주소를 화면으로 — 왕복하면 같고, 모르는 주소는 null', () => {
  for (const p of [{ route: 'bots' }, { route: 'refs' }, { route: 'home', botId: 'b2' }, { route: 'knowledge', botId: 'b2' }, { route: 'flowmap', botId: 'b2' }, { route: 'editor', botId: 'b2', flowId: 'f/한글' }] as const) {
    assert.deepEqual(parsePath(pathOf(p)), p);
  }
  assert.deepEqual(parsePath('/b/b1/'), { route: 'home', botId: 'b1' });
  assert.equal(parsePath('/b/b1/editor'), null);
  assert.equal(parsePath('/b/b1/nope'), null);
  assert.equal(parsePath('/x'), null);
  assert.equal(parsePath('/b/b1/skin/more'), null);
});
