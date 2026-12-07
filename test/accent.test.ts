// 강조색 자동 값(components/rich/accent.ts) — 시안 ③-1 의 규칙.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PAGE, accentNotes, accentTokens, accentVars, contrast } from '@/components/rich/accent';

test('하늘색은 흰 글자 · 테두리 없음 · AI 표시는 흰색', () => {
  const t = accentTokens('#0a78c2');
  assert.equal(t.acc, '#0A78C2');
  assert.equal(t.accInk, '#FFFFFF');
  assert.equal(t.accEdge, 'transparent');
  assert.equal(t.aiFg, '#FFFFFF');
  assert.ok(contrast(t.accText, PAGE) >= 4.5);
});

test('노랑은 검은 글자 · 검은 테두리 · AI 표시는 노랑, 강조 글자는 4.5:1 까지 어둡게', () => {
  const t = accentTokens('#FFD400');
  assert.equal(t.accInk, '#191919');
  assert.equal(t.accEdge, '#191919');
  assert.equal(t.aiFg, '#FFD400');
  assert.ok(t.textRatio >= 4.5 && t.textRatio < 6, String(t.textRatio));
});

test('형식이 틀리면 기본 색으로 그리고, 경고는 저장을 막는 오류', () => {
  assert.equal(accentTokens('blue').acc, '#0A78C2');
  assert.equal(accentVars('')['--acc'], '#0A78C2');
  assert.deepEqual(accentNotes('#12345').map((n) => n.level), ['error']);
});

test('대비 경고 — 3:1 미만은 테두리 안내, 1.5:1 미만은 옅은 색 안내까지', () => {
  assert.deepEqual(accentNotes('#0A78C2'), []);
  assert.deepEqual(accentNotes('#FFD400').map((n) => n.level), ['warn', 'info']);
  assert.deepEqual(accentNotes('#E8590C').map((n) => n.level), []);
});
