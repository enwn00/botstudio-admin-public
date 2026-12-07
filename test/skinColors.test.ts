// 스킨 색 8칸 · 둥글기 · 말풍선 규칙(components/rich/accent.ts) — v3 전(52cf67f)과 같은 동작인지 대조.
// 고객 화면(botstudio-chat)도 같은 사본을 쓴다(chat test/skinColors.test.ts 와 같은 내용).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SKIN_DEFAULTS, accentVars, changedColors, isBubbled, skinVars } from '@/components/rich/accent';

test('봇 말풍선 배경이 기본값(#F1F3F5)이면 문서형, 바꾸면 말풍선 — v3 전 규칙 그대로', () => {
  assert.equal(isBubbled('#F1F3F5'), false);
  assert.equal(isBubbled('#f1f3f5'), false, '대소문자는 따지지 않는다');
  assert.equal(isBubbled('#FFF4E5'), true);
});

test('바꾸지 않은 스킨은 강조색 자동 값만 쓰고 둥글기만 얹는다', () => {
  const v = skinVars({ ...SKIN_DEFAULTS });
  assert.deepEqual(changedColors(SKIN_DEFAULTS), []);
  assert.deepEqual({ ...v, '--sk-radius': undefined }, { ...accentVars(SKIN_DEFAULTS.brand), '--sk-radius': undefined });
  assert.equal(v['--sk-radius'], '12px');
});

test('관리자가 바꾼 칸은 자동 값보다 이긴다', () => {
  const v = skinVars({ ...SKIN_DEFAULTS, brand: '#2B5FD9', headerBg: '#CBD8F6', headerFg: '#22365f', meBg: '#2B5FD9', botBg: '#EEF2FF', radius: 4 });
  assert.equal(v['--acc'], '#2B5FD9', '강조색은 늘 스킨 값');
  assert.equal(v['--sk-header-bg'], '#CBD8F6');
  assert.equal(v['--sk-header-fg'], '#22365F');
  assert.equal(v['--me-bg'], '#2B5FD9', '고객 말풍선을 바꿨으면 v3 검정 대신 그 색');
  assert.equal(v['--sk-bot-bg'], '#EEF2FF');
  assert.equal(v['--sk-radius'], '4px');
  assert.equal(v['--me-fg'], undefined, '안 바꾼 칸은 넣지 않는다');
  assert.equal(v['--sk-sheet-bg'], undefined);
});

test('형식이 틀린 색은 바꾸지 않은 것으로 본다', () => {
  assert.deepEqual(changedColors({ ...SKIN_DEFAULTS, headerBg: 'red', botFg: '' }), []);
});
