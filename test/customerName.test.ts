// 엔진 E F-1 — 흐름의 「고객용 이름」 칸: 안내 · 저장 값 · 저장 안 됨 판단 · 판 비교
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CUSTOMER_NAME_MAX, customerNameChange, customerNameDirty, customerNameError, customerNameHelp, customerNameToSave } from '@/lib/customerName';
import { toClientFlow, type ApiFlow } from '@/lib/api';

const api = (over: Partial<ApiFlow>): ApiFlow => ({ id: 'f1', name: '환불 접수', kind: '일반', active: true, graph: { nodes: [], edges: [] }, live: null, updated: '', ...over });

test('F-1. 비면 시나리오 이름을 쓴다고 안내, 넣으면 고객에게 보이는 이름이라고 안내', () => {
  assert.equal(customerNameHelp('환불 접수', ''), '비우면 시나리오 이름 「환불 접수」를 씁니다.');
  assert.equal(customerNameHelp('예약 변경', '  '), '비우면 시나리오 이름 「예약 변경」을 씁니다.');
  assert.match(customerNameHelp('환불 접수', '환불 신청'), /고객에게 이 이름으로/);
});

test('F-1. 저장 값은 앞뒤 빈칸을 지우고, 40자를 넘으면 서버와 같은 문장', () => {
  assert.equal(customerNameToSave('  환불 신청 '), '환불 신청');
  assert.equal(customerNameToSave(null), '');
  assert.equal(customerNameError('가'.repeat(CUSTOMER_NAME_MAX)), '');
  assert.equal(customerNameError('가'.repeat(CUSTOMER_NAME_MAX + 1)), '고객용 이름은 40자까지 넣을 수 있습니다.');
});

test('F-1. 서버에서 받은 흐름은 저장됨, 고객용 이름만 바꿔도 저장 안 됨', () => {
  const f = toClientFlow(api({ customerName: '환불 신청' }));
  assert.equal(customerNameDirty(f), false);
  f.customerName = '환불 신청 ';
  assert.equal(customerNameDirty(f), false, '앞뒤 빈칸만 다르면 같다');
  f.customerName = '환불';
  assert.equal(customerNameDirty(f), true);
  const g = toClientFlow(api({ customerName: null }));
  assert.equal(customerNameDirty(g), false);
});

test('F-1. 판 비교 — 판의 값을 알 때만 견주고, 비운 값은 쓰이는 이름을 함께 보인다', () => {
  assert.equal(customerNameChange(undefined, '환불 신청', '환불 접수'), null, '서버가 판의 값을 주지 않으면 견주지 않음');
  assert.equal(customerNameChange('환불 신청', ' 환불 신청', '환불 접수'), null);
  assert.deepEqual(customerNameChange(null, '환불 신청', '환불 접수'), { before: '(비움 — 「환불 접수」)', after: '환불 신청' });
});
