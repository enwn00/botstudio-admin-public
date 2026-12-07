// AI 봇 만들기 설정 — 키 칸 검사와 저장된 키 한 줄(끝 4자리만)
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { keyInputProblem, keyLine, type AiBuilderStatus } from '@/lib/aiKeys';

const status = (key: AiBuilderStatus['key']): AiBuilderStatus => ({ mode: 'auto', effective: 'mock', effectiveLabel: '흉내', note: '', key, ollama: { on: false, model: null } });

test('키 칸 — 빈 칸은 그냥 두고, sk-ant- 로 시작하는 키 전체만 받는다', () => {
  assert.equal(keyInputProblem(''), '');
  assert.equal(keyInputProblem(' sk-ant-example-0000000000000-abcd '), '');
  assert.match(keyInputProblem('AIza-example-000000000000'), /sk-ant- 로 시작/);
  assert.match(keyInputProblem('sk-ant-has space-000000000'), /모양이 맞지 않습니다/);
  assert.match(keyInputProblem('sk-ant-x'), /모양이 맞지 않습니다/);
});

test('저장된 키는 끝 4자리와 저장한 때만 보인다', () => {
  assert.equal(keyLine(status({ saved: true, last4: 'abcd', savedAt: '12/08 10:00', unreadable: false })), '키 저장됨(…abcd) · 12/08 10:00');
  assert.equal(keyLine(status({ saved: false, last4: null, savedAt: null, unreadable: false })), '키 없음');
  assert.match(keyLine(status({ saved: false, last4: null, savedAt: null, unreadable: true })), /풀 수 없습니다/);
});
