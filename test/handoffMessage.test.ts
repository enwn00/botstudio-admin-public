// 엔진 E E-7 — 봇 설정 「상담사 연결 문구」: 노드 문구 → 봇 문구 → 일반 문구 차례, 300자
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HANDOFF_DEFAULT, HANDOFF_MAX, handoffError, handoffText } from '@/lib/settings';

test('E-7. 노드 문구가 먼저, 없으면 봇 문구, 둘 다 없으면 회원번호 언급 없는 일반 문구', () => {
  assert.equal(handoffText('담당 부서로 넘길게요.', '봇 문구'), '담당 부서로 넘길게요.');
  assert.equal(handoffText('  ', '봇 문구'), '봇 문구');
  assert.equal(handoffText(undefined, ''), HANDOFF_DEFAULT);
  assert.equal(HANDOFF_DEFAULT, '상담사에게 연결할게요. 잠시만 기다려 주세요.');
  assert.doesNotMatch(HANDOFF_DEFAULT, /회원번호/);
});

test('E-7. 300자를 넘으면 서버와 같은 문장', () => {
  assert.equal(handoffError('가'.repeat(HANDOFF_MAX)), '');
  assert.equal(handoffError('가'.repeat(HANDOFF_MAX + 1)), '상담사 연결 문구는 300자까지 넣을 수 있습니다.');
});
