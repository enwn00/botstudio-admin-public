// 입력 폼 목록 항목 · 흉내 본인인증(계약 4-6) — 읽기 · 저장 검사 문장 · 만드는 변수.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formCfgErrors, formSpec, keepVars, derivedVars } from '@/lib/form';

const T = '「폼」';
const listField = (list: Record<string, unknown>, extra: Record<string, unknown> = {}) => ({ key: 'room', label: '방', type: 'list', required: true, list, ...extra });
const manual = {
  from: 'manual', fields: [{ key: 'id', label: '번호', type: 'text' }, { key: 'name', label: '이름', type: 'text' }],
  rows: [{ id: 'r1', name: '작은 방' }, { id: 'r2', name: '큰 방' }], layout: 'vertical', html: '<div>{name}</div>', css: '', value: 'id', label: 'name', tap: 'select',
};
const errs = (cfg: Record<string, unknown>) => formCfgErrors(cfg, T);

test('목록 항목 — 바른 직접 입력은 오류가 없고, 저장값 · 표시값 · 함께 저장할 값을 변수로 만든다', () => {
  const cfg = { fields: [listField({ ...manual, keep: [{ field: 'name', key: 'room_name' }] })] };
  assert.deepEqual(errs(cfg), []);
  const f = formSpec(cfg).fields[0];
  assert.equal(f.list?.from, 'manual');
  assert.equal(f.list?.rows.length, 2);
  assert.deepEqual(derivedVars(f).map((d) => d.key), ['room_label']);
  assert.deepEqual(keepVars({ fields: [f] }).map((d) => d.key), ['room_name']);
});

test('목록 항목 — 계약 문장', () => {
  assert.deepEqual(errs({ fields: [{ key: 'room', label: '방', type: 'list' }] }), [`${T} 「방」의 목록 설정이 없습니다`]);
  assert.ok(errs({ fields: [listField({ ...manual, from: 'x' })] }).includes(`${T} 「방」의 목록 데이터는 직접 입력 · 목록 변수 · API 중 하나여야 합니다`));
  assert.ok(errs({ fields: [listField({ ...manual, rows: [] })] }).includes(`${T} 「방」의 직접 입력 항목은 1~20개입니다`));
  assert.ok(errs({ fields: [listField({ ...manual, from: 'var', var: '' })] }).includes(`${T} 「방」의 목록 변수를 골라 주세요`));
  assert.ok(errs({ fields: [listField({ ...manual, from: 'api' })] }).includes(`${T} 「방」의 API 도구를 골라 주세요`));
  assert.ok(errs({ fields: [listField({ ...manual, from: 'api' }, { source: { tool: 't1', inputs: {}, list: 'items', value: 'id' } })] }).includes(`${T} 「방」은 목록 설정에서 저장값 · 표시값 · 함께 저장할 값을 고릅니다`));
  assert.deepEqual(errs({ fields: [listField({ ...manual, from: 'api' }, { source: { tool: 't1', inputs: {}, list: 'items' } })] }), []);
  assert.ok(errs({ fields: [{ key: 'a', label: '가', type: 'text', list: manual }] }).includes(`${T} 「가」은 목록 항목만 목록 설정을 쓸 수 있습니다`));
  assert.ok(errs({ fields: [listField({ ...manual, value: 'zz' })] }).includes(`${T} 「방」의 저장값 칸을 골라 주세요`));
  assert.ok(errs({ fields: [listField({ ...manual, label: 'zz' })] }).includes(`${T} 「방」의 표시값 칸 「zz」이 목록 칸에 없습니다`));
  assert.ok(errs({ fields: [listField({ ...manual, keep: Array.from({ length: 11 }, (_, i) => ({ field: 'name', key: `k${i}` })) })] }).includes(`${T} 「방」에서 함께 저장할 값은 10개까지입니다`));
  assert.ok(errs({ fields: [listField({ ...manual, keep: [{ field: 'zz', key: 'k' }] })] }).includes(`${T} 「방」에서 함께 저장할 칸 「zz」이 목록 칸에 없습니다`));
  assert.ok(errs({ fields: [listField({ ...manual, tap: 'x' })] }).includes(`${T} 「방」의 누르면 동작을 골라 주세요`));
  assert.ok(errs({ fields: [listField({ ...manual, tap: 'next' })] }).includes(`${T} 「방」의 「누르면 다음 단계」는 단계가 있는 전체 화면 시트에서만 쓸 수 있습니다`));
  assert.ok(errs({ display: 'sheet', fields: [listField({ ...manual, tap: 'submit' })] }).includes(`${T} 「방」의 「누르면 이동」은 카드에서만 쓸 수 있습니다`));
  assert.ok(errs({ fields: [listField({ ...manual, tap: 'submit' }), listField({ ...manual, tap: 'submit' }, { key: 'room2', label: '방2' })] }).includes(`${T}: 「누르면 이동」 목록 항목은 하나만 둘 수 있습니다`));
  const steps = { display: 'sheet', steps: [{ title: '1', keys: ['room', 'memo'] }], fields: [listField({ ...manual, tap: 'next' }), { key: 'memo', label: '메모', type: 'text' }] };
  assert.ok(errs(steps).includes(`${T} 「방」의 「누르면 다음 단계」 목록은 그 단계의 마지막 항목이어야 합니다`));
  assert.deepEqual(errs({ ...steps, steps: [{ title: '1', keys: ['room'] }, { title: '2', keys: ['memo'] }] }), []);
  assert.ok(errs({ fields: [listField({ ...manual, emptyText: 'ㄱ'.repeat(61) })] }).includes(`${T} 「방」의 0건 문구는 60자까지입니다`));
});

test('목록 항목 — 칸 · 틀 문장은 목록 노드 문장 앞에 「목록: 」을 붙인다', () => {
  const e = errs({ fields: [listField({ ...manual, fields: [{ key: 'Bad', label: '가', type: 'text' }], value: 'Bad' })] });
  assert.ok(e.some((x) => x.startsWith(`${T} 「방」의 목록: 항목 값 이름 「Bad」`)), e.join('\n'));
});

test('목록 항목 — 저장 이름 겹침에 {key}_label · 함께 저장할 이름을 넣는다', () => {
  const e = errs({ fields: [listField({ ...manual, keep: [{ field: 'name', key: 'memo' }] }), { key: 'memo', label: '메모', type: 'text' }] });
  assert.ok(e.includes(`${T}의 저장 이름 「memo」가 겹칩니다`));
  assert.ok(errs({ fields: [listField(manual), { key: 'room_label', label: '가', type: 'text' }] }).includes(`${T}의 저장 이름 「room_label」가 겹칩니다`));
});

const idv = (extra: Record<string, unknown> = {}, field: Record<string, unknown> = {}) => ({ key: 'me', label: '본인 확인', type: 'idv', idv: { button: '본인인증하기', save: { name: 'me_name', phone: 'me_phone' }, ...extra }, ...field });

test('본인인증 — 늘 필수이고 결과 이름을 변수로 만든다', () => {
  assert.deepEqual(errs({ fields: [idv()] }), []);
  const f = formSpec({ fields: [idv()] }).fields[0];
  assert.equal(f.required, true);
  assert.deepEqual(keepVars({ fields: [f] }).map((d) => d.key), ['me_name', 'me_phone']);
});

test('본인인증 — 계약 문장', () => {
  assert.deepEqual(errs({ fields: [{ key: 'me', label: '본인 확인', type: 'idv' }] }), [`${T} 「본인 확인」의 본인인증 설정이 없습니다`]);
  assert.ok(errs({ fields: [idv({ button: '' })] }).includes(`${T} 「본인 확인」의 버튼 문구는 1~20자입니다`));
  assert.ok(errs({ fields: [idv({ button: 'ㄱ'.repeat(21) })] }).includes(`${T} 「본인 확인」의 버튼 문구는 1~20자입니다`));
  assert.ok(errs({ fields: [idv({ save: { birth: 'Birth' } })] }).includes(`${T} 「본인 확인」의 결과 저장 이름 「Birth」은 영문 소문자로 시작하는 영문 소문자 · 숫자 · 밑줄이어야 합니다(sys_ 제외)`));
  assert.ok(errs({ fields: [{ key: 'a', label: '가', type: 'text', idv: { button: 'x' } }] }).includes(`${T} 「가」은 본인인증 항목만 본인인증 설정을 쓸 수 있습니다`));
  assert.ok(errs({ fields: [idv(), idv({ save: {} }, { key: 'me2' })] }).includes(`${T}: 휴대폰 본인인증 항목은 하나만 둘 수 있습니다`));
  assert.ok(errs({ fields: [idv(), { key: 'ph', label: '휴대폰', type: 'phone_verify' }] }).includes(`${T}: 휴대폰 본인인증과 휴대폰 인증번호 항목은 한 폼에 함께 둘 수 없습니다`));
  assert.deepEqual(errs({ fields: [idv({}, { mask: 'name', keepRaw: true })] }), [`${T} 「본인 확인」의 결과는 늘 가린 값으로 저장합니다`]);
  assert.ok(errs({ fields: [idv(), { key: 'me_name', label: '이름', type: 'text' }] }).includes(`${T}의 저장 이름 「me_name」가 겹칩니다`));
});
