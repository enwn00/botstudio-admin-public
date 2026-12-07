// 엔진 E E-2 — 인텐트 「거절 · 범위 밖」 체크: 서버와 같은 검사 문장, 켤 때만 refuse: true
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { refuseError, withRefuse } from '@/lib/intentRefuse';

test('E-2. 간편 답변 없이 거절을 켜면 서버와 같은 문장으로 막는다', () => {
  assert.equal(refuseError('잡담', '  ', true), '「잡담」: 거절로 표시한 인텐트에는 간편 답변(거절할 때 할 말)을 넣어 주세요.');
  assert.equal(refuseError('잡담', '그건 도와드리기 어려워요.', true), '');
  assert.equal(refuseError('잡담', '', false), '', '꺼져 있으면 답이 없어도 된다');
});

test('E-2. 켤 때만 refuse: true 로 저장하고, 끄면 칸을 뺀다', () => {
  const on = withRefuse({ name: '잡담', answer: 'x' } as { name: string; answer: string; refuse?: boolean }, true);
  assert.equal(JSON.stringify(on), '{"name":"잡담","answer":"x","refuse":true}');
  const off = withRefuse(on, false);
  assert.equal('refuse' in off, false);
  assert.equal(JSON.stringify(off), '{"name":"잡담","answer":"x"}');
});
