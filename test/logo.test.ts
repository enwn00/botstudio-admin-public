// 로고 파일 거르기(lib/settings.ts logoFileError) — 서버로 보내기 전에 형식 · 용량만 본다.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { logoFileError } from '@/lib/settings';

test('png · jpg · webp 256KB 이하만 통과, SVG 와 큰 파일은 문장으로 거른다', () => {
  assert.equal(logoFileError({ type: 'image/png', size: 1000 }), '');
  assert.equal(logoFileError({ type: 'image/webp', size: 256 * 1024 }), '');
  assert.match(logoFileError({ type: 'image/svg+xml', size: 100 }), /png · jpg · webp/);
  assert.match(logoFileError({ type: 'image/jpeg', size: 300 * 1024 }), /300KB/);
});
