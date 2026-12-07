import assert from 'node:assert/strict';
import { test } from 'node:test';

/* 4-FM 프론트 2 — 「먼저 …」 안내의 을/를을 받침에 맞게(두 사본 같은 규칙) */
import { eulReul } from '@/components/form/remote';

test('「먼저 …」 안내 조사 — 받침 있으면 을, 없으면 를, 숫자는 읽는 소리', () => {
  assert.equal(eulReul('지역'), '을');
  assert.equal(eulReul('날짜'), '를');
  assert.equal(eulReul('주소 2'), '를');
  assert.equal(eulReul('1단계'), '를');
  assert.equal(eulReul('방 3'), '을');
  assert.equal(eulReul('email'), '를');
});
