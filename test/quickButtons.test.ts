// 엔진 E F-2 — 테스트 탭 · 테스트 창의 빠른 단추가 고객 화면과 같은 규칙인지
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HANDOFF_SAY, RESTART_ASK, needsRestartAsk, quickBlocked } from '@/lib/quickButtons';

test('F-2. 보내는 말 · 확인 질문은 고객 화면과 같은 글', () => {
  assert.equal(HANDOFF_SAY, '상담사 연결해 주세요');
  assert.equal(RESTART_ASK, '지금까지의 대화를 지우고 처음으로 돌아갈까요?');
});

test('F-2. [처음으로]는 고객이 한 말이 있을 때만 먼저 묻는다', () => {
  assert.equal(needsRestartAsk([{ type: 'bot' }]), false, '인사만 있으면 바로 처음으로');
  assert.equal(needsRestartAsk([{ type: 'bot' }, { type: 'user' }]), true);
  assert.equal(needsRestartAsk(undefined), false);
});

test('F-2. 늘 보이고, 답을 기다리는 동안만 막는다(세션이 없으면 상담사 연결만 막음)', () => {
  assert.deepEqual(quickBlocked({ busy: false, id: 's1' }), { handoff: false, restart: false });
  assert.deepEqual(quickBlocked({ busy: true, id: 's1' }), { handoff: true, restart: true });
  assert.deepEqual(quickBlocked({ busy: false, id: null }), { handoff: true, restart: false });
});
