// 폼 여러 개 고르기(4-11) — 편집기가 쓰는 규칙: 저장 검사 문장, 만드는 변수, 조건 연산 이름, 값 단위 포함 판정(실행 서비스와 같은 사본).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { visibleOf } from '@/lib/cond';
import { formCfgErrors, formSpec, multiRange } from '@/lib/form';
import { OPS_BY_TYPE, branchTrue, opName } from '@/lib/rules';

const T = '「폼」';
const colors = { key: 'colors', label: '색상', type: 'checkbox', required: true, min: 2, max: 3, choices: [{ value: 'red', label: '빨강' }, { value: 'blue', label: '파랑' }, { value: 'green', label: '초록' }] };

test('저장 검사 — 쉼표 든 저장값, 개수 범위', () => {
  assert.deepEqual(formCfgErrors({ fields: [colors] }, T), []);
  assert.deepEqual(formCfgErrors({ fields: [{ ...colors, choices: [{ value: 'a,b', label: 'A' }, { value: 'c', label: 'C' }], min: 1, max: 2 }] }, T), [`${T} 「색상」: 여러 개 고르기 항목의 값에는 쉼표를 쓸 수 없습니다`]);
  assert.deepEqual(formCfgErrors({ fields: [{ ...colors, max: 4 }] }, T), [`${T} 「색상」의 최대 개수는 1~보기 수(3개)이고, 비우면 제한이 없습니다`]);
  const f = formSpec({ fields: [{ ...colors, min: undefined, max: undefined }] }).fields[0];
  assert.deepEqual(multiRange(f), { min: 1, max: 0 }, '필수면 최소 1, 최대는 제한 없음');
});

test('조건 — 여러 개 고르기 변수는 「고른 것 중에 있음 · 없음」, 판정은 값 단위', () => {
  assert.deepEqual(OPS_BY_TYPE.multi, ['contains', 'not_contains', 'empty', 'not_empty']);
  assert.equal(opName('contains', 'multi'), '고른 것 중에 있음');
  assert.equal(opName('contains', 'text'), '포함');
  const b = { name: '빨강', match: 'all' as const, rows: [{ target: 'colors', op: 'contains', value: 're' }] };
  assert.equal(branchTrue(b, { colors: 'red,blue' }, ['colors']), false);
  assert.equal(branchTrue(b, { colors: 'red,blue' }), true, '여러 개 고르기인지 모르면 글자 포함(보통 글 변수)');
  assert.equal(visibleOf({ visible: { target: 'colors', op: 'not_contains', value: 'red' } }, { colors: 'blue,green' }, {}, {}, ['colors']), true);
});
