// 입력 폼 설정 창의 선택지 줄 — 「표시명|저장값」 · 「상위값|표시명|저장값」, 틀린 줄은 줄 번호와 까닭, 옛 모양(options) 지키기.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyChoices, choicesText, readChoiceLines, shiftStep } from '@/lib/formEdit';
import { formCfgErrors, formSpec } from '@/lib/form';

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

test('보기 출처 — API 도구로 바꾸면 직접 적은 보기는 숨겨 두고(노드에서 빠짐), 되돌리면 다시 보이고, 다시 API 로 가면 설정이 그대로', async () => {
  const { toApiSource, toManualChoices, pickSourceTool } = await import('@/lib/formEdit');
  const field: Record<string, unknown> = { key: 'branch', type: 'select', choices: [{ value: 'GN', label: '강남점' }], columns: 2 };
  const stash = {};
  toApiSource(field, stash);
  assert.deepEqual([field.choices, field.options, field.columns], [undefined, undefined, undefined]);
  assert.deepEqual(field.source, { tool: '', inputs: {}, list: '', value: '', label: '' });
  pickSourceTool(field.source as Record<string, unknown>, { id: 't', name: '지점', outputs: [{ key: 'b', label: '지점', type: 'list', path: 'branches', idPath: 'code', columns: [{ key: 'name', label: '지점' }] }] } as never, 'sample_branches');
  (field.source as { inputs: Record<string, string> }).inputs['지역'] = 'region';
  toManualChoices(field, stash);
  assert.deepEqual([field.source, field.choices], [undefined, [{ value: 'GN', label: '강남점' }]]);
  toApiSource(field, stash);
  assert.deepEqual(field.source, { tool: 'sample_branches', inputs: { 지역: 'region' }, list: 'branches', value: 'code', label: 'name' });

  const fresh: Record<string, unknown> = { key: 'x', type: 'radio', source: { tool: 't' } };
  toManualChoices(fresh, {});
  assert.deepEqual(fresh.options, ['보기 1', '보기 2']);
});

test('상위가 API 로 보기를 불러오면 하위의 직접 입력 보기는 상위값을 견주지 않는다(빈 상위값만 막음)', () => {
  const read = readChoiceLines('SEOUL|강남점|GN\n|성수점', 'any');
  assert.deepEqual(read.choices, [{ parent: 'SEOUL', label: '강남점', value: 'GN' }]);
  assert.deepEqual(read.errors.map((e) => e.line), [2]);
});

type StepCfg = { display: string; fields: Record<string, unknown>[]; steps: { title: string; keys: string[]; check?: { tool: string } }[] };

test('단계 옮기기 — 항목 · 단계 검증이 함께 옮겨지고, 상위 항목 · 보이는 조건이 뒤 단계가 되면 저장 오류', () => {
  const c: StepCfg = {
    display: 'sheet',
    fields: [
      { key: 'cat', label: '분류', type: 'radio', options: ['A', 'B'] },
      { key: 'memo', label: '메모', type: 'text', visible: { target: 'cat', op: 'eq', value: 'A' } },
      { key: 'name', label: '이름', type: 'text' },
    ],
    steps: [{ title: '분류', keys: ['cat'] }, { title: '내용', keys: ['memo'], check: { tool: 'chk' } }, { title: '이름', keys: ['name'] }],
  };
  assert.deepEqual(formCfgErrors(c, 'T').filter((e) => e.includes('단계')), []);
  assert.equal(shiftStep(c, 1, -1, 1), 0, '펼친 단계는 옮긴 자리로');
  assert.deepEqual(c.steps.map((x) => x.title), ['내용', '분류', '이름']);
  assert.deepEqual(c.steps[0].keys, ['memo']);
  assert.equal(c.steps[0].check?.tool, 'chk');
  assert.ok(formCfgErrors(c, 'T').some((e) => e.includes('「메모」의 보이는 조건은 같거나 앞 단계')));
  assert.equal(shiftStep(c, 0, -1, 2), 2, '맨 위에서 더 올리면 그대로');
  assert.equal(shiftStep(c, 2, 1, 2), 2, '맨 아래에서 더 내리면 그대로');
  assert.equal(shiftStep(c, 1, 1, 2), 1, '자리를 바꾼 상대 단계가 펼쳐져 있으면 그 번호도 바뀐다');
  assert.deepEqual(c.steps.map((x) => x.title), ['내용', '이름', '분류']);
});

test('단계 옮기기 — 상위 항목이 뒤 단계가 되면 저장 오류', () => {
  const c: StepCfg = {
    display: 'sheet',
    fields: [
      { key: 'cat', label: '분류', type: 'radio', choices: [{ value: 'A', label: 'A' }] },
      { key: 'sub', label: '세부', type: 'select', parent: 'cat', choices: [{ parent: 'A', value: 'a1', label: 'a1' }] },
    ],
    steps: [{ title: '1', keys: ['cat'] }, { title: '2', keys: ['sub'] }],
  };
  assert.deepEqual(formCfgErrors(c, 'T').filter((e) => e.includes('상위 항목')), []);
  shiftStep(c, 0, 1, -1);
  assert.ok(formCfgErrors(c, 'T').some((e) => e.includes('「세부」의 상위 항목은 같거나 앞 단계')));
});
