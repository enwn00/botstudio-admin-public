// 입력 폼 설정 창의 선택지 줄 — 「표시명|저장값」 · 「상위값|표시명|저장값」, 틀린 줄은 줄 번호와 까닭, 옛 모양(options) 지키기.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyChoices, choicesText, readChoiceLines } from '@/lib/formEdit';
import { formSpec } from '@/lib/form';

test('보기 줄 — 「|」 없이 적으면 옛 모양(options) 그대로, 표시명|저장값을 적으면 choices(표시명 변수가 생김)', () => {
  const plain = readChoiceLines('개인\n법인\n', null);
  assert.deepEqual([plain.labeled, plain.errors], [false, []]);
  const field: Record<string, unknown> = { key: 'kind', type: 'radio', options: ['개인'] };
  applyChoices(field, plain);
  assert.deepEqual([field.options, field.choices], [['개인', '법인'], undefined]);
  applyChoices(field, readChoiceLines('개인|p\n법인|c', null));
  assert.deepEqual(field.choices, [{ label: '개인', value: 'p' }, { label: '법인', value: 'c' }]);
  assert.equal(field.options, undefined);
  applyChoices(field, readChoiceLines('개인\n법인', null));
  assert.ok(Array.isArray(field.choices), '한 번 표시명을 따로 둔 항목은 그 모양을 지킨다');
});

test('상위값 줄 — 상위 항목의 저장값만, 틀린 줄은 보기에 넣지 않고 줄 번호와 까닭을 돌려준다', () => {
  const read = readChoiceLines('A|소회의실|A1\nA|대회의실\nX|모름\n한 칸\n\nA|대회의실', ['A', 'B']);
  assert.deepEqual(read.choices, [{ parent: 'A', label: '소회의실', value: 'A1' }, { parent: 'A', label: '대회의실', value: '대회의실' }]);
  assert.deepEqual(read.errors.map((e) => e.line), [3, 4, 6]);
  assert.match(read.errors[0].text, /상위값 「X」/);
  assert.match(read.errors[2].text, /같은 저장값/);
});

test('설정 → 줄 → 설정이 같다(표시명과 저장값이 같으면 저장값은 적지 않는다)', () => {
  const f = formSpec({ fields: [{ key: 'cat', type: 'radio', choices: [{ value: 'A', label: '회의실' }, { value: '라운지', label: '라운지' }] }, { key: 'sub', type: 'select', parent: 'cat', choices: [{ value: 'A1', label: '소회의실', parent: 'A' }] }] }).fields;
  assert.equal(choicesText(f[0]), '회의실|A\n라운지');
  assert.equal(choicesText(f[1]), 'A|소회의실|A1');
  assert.deepEqual(readChoiceLines(choicesText(f[1]), ['A', '라운지']).choices, [{ parent: 'A', label: '소회의실', value: 'A1' }]);
});
