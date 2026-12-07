// 선택지 출처 「응답 보기」 — 나무 줄 펴기(깊이 6 · 200줄) · 누른 키가 맞는 칸에 맞는 경로로 들어가는지(목록 안 상대 경로).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formSpec, keepVars } from '@/lib/form';
import { pathFor, putPath, treeRows } from '@/lib/sourcePath';

const body = { result: { code: '0000' }, data: { items: [{ code: 'A1', name: '강남', tel: '02-000-0000', geo: { lat: 1 } }, { code: 'B2', name: '판교' }] } };

test('나무 줄: 응답 전체 기준 점 경로, 배열 순번 포함, 묶음은 개수', () => {
  const { rows, more } = treeRows(body);
  assert.equal(more, false);
  const byPath = Object.fromEntries(rows.map((r) => [r.path, r]));
  assert.equal(byPath[''].text, '{2}');
  assert.equal(byPath['data.items'].text, '[2]');
  assert.equal(byPath['data.items.0.code'].text, '"A1"');
  assert.equal(byPath['data.items.0.geo.lat'].depth, 5);
});

test('나무 줄: 접은 묶음은 아래를 건너뛴다', () => {
  const { rows } = treeRows(body, new Set(['data.items']));
  assert.ok(rows.some((r) => r.path === 'data.items'));
  assert.ok(!rows.some((r) => r.path.startsWith('data.items.')));
});

test('나무 줄: 깊이 6 을 넘는 묶음은 펴지 않고, 200줄을 넘으면 「더 있음」', () => {
  const deep = { a: { b: { c: { d: { e: { f: { g: { h: 1 } } } } } } } };
  const r1 = treeRows(deep).rows;
  const f = r1.find((r) => r.path === 'a.b.c.d.e.f')!;
  assert.equal(f.deep, true);
  assert.ok(!r1.some((r) => r.path === 'a.b.c.d.e.f.g'));
  const many = treeRows({ list: Array.from({ length: 500 }, (_, i) => i) });
  assert.equal(many.rows.length, 200);
  assert.equal(many.more, true);
});

test('경로: 줄 기준 칸(저장값 · 표시명 · 함께 저장)은 목록 위치 안이면 상대 경로', () => {
  assert.equal(pathFor('value', 'data.items.0.code', 'data.items'), 'code');
  assert.equal(pathFor('label', 'data.items.1.name', 'data.items'), 'name');
  assert.equal(pathFor('keep:0', 'data.items.0.geo.lat', 'data.items'), 'geo.lat');
  // 목록 위치가 비면 응답 전체가 배열
  assert.equal(pathFor('value', '0.code', ''), 'code');
  // 목록 밖을 누르면 그대로
  assert.equal(pathFor('value', 'result.code', 'data.items'), 'result.code');
  // 목록 위치와 이름만 비슷한 곳은 상대 경로로 바꾸지 않는다
  assert.equal(pathFor('value', 'data.itemsX.0.code', 'data.items'), 'data.itemsX.0.code');
});

test('경로: 응답 전체 기준 칸(목록 위치 · 성공 조건)은 그대로', () => {
  assert.equal(pathFor('list', 'data.items', 'data.items'), 'data.items');
  assert.equal(pathFor('ok', 'data.items.0.code', 'data.items'), 'data.items.0.code');
});

test('키 누르기: 마지막으로 커서를 둔 칸에 들어간다', () => {
  const src: Record<string, unknown> = { tool: 'branches', list: '', value: '', label: '' };
  putPath(src, 'list', 'data.items');
  putPath(src, 'value', 'data.items.0.code');
  putPath(src, 'label', 'data.items.0.name');
  putPath(src, 'ok', 'result.code');
  assert.deepEqual([src.list, src.value, src.label, src.ok], ['data.items', 'code', 'name', { path: 'result.code', value: '' }]);
  src.ok = { path: '', value: '0000' };
  putPath(src, 'ok', 'result.code');
  assert.deepEqual(src.ok, { path: 'result.code', value: '0000' }, '성공 조건 값은 지키고 경로만 바꾼다');
});

test('키 누르기: 함께 저장할 값 n번째 줄의 경로에만 들어가고, 없는 줄이면 아무것도 바꾸지 않는다', () => {
  const src: Record<string, unknown> = { list: 'data.items', keep: [{ path: '', key: 'branch_tel' }, { path: 'x', key: 'b' }] };
  putPath(src, 'keep:0', 'data.items.0.tel');
  assert.deepEqual(src.keep, [{ path: 'tel', key: 'branch_tel' }, { path: 'x', key: 'b' }]);
  putPath(src, 'keep:5', 'data.items.0.tel');
  assert.equal((src.keep as unknown[]).length, 2);
});

test('저장되는 변수: 함께 저장할 이름이 나온다', () => {
  const spec = formSpec({ fields: [{ key: 'branch', label: '지점', type: 'select', source: { tool: 'branches', list: 'data.items', value: 'code', keep: [{ path: 'tel', key: 'branch_tel' }] } }] });
  assert.deepEqual(keepVars(spec).map((v) => v.key), ['branch_tel']);
});

test('주소 찾기 경로: 도로명 · 우편번호 · 지번 칸은 목록 위치 안이면 상대 경로', () => {
  const src: Record<string, unknown> = { tool: 'sample_address', input: '검색어', list: 'results' };
  putPath(src, 'road', 'results.0.road');
  putPath(src, 'zip', 'results.3.zip');
  putPath(src, 'sub', 'results.0.jibun');
  putPath(src, 'list', 'results');
  assert.deepEqual([src.road, src.zip, src.sub, src.list], ['road', 'zip', 'jibun', 'results']);
  assert.equal(pathFor('road', '0.road', ''), 'road', '목록 위치가 비면 응답 전체가 배열');
});

/* ── 검증 설정(제출 시 검증 · 단계 검증)의 응답 보기 — 4-FM 프론트 1 ── */
import { checkSlotLabel, putCheckPath } from '@/lib/sourcePath';

test('검증 응답 보기: 누른 경로를 통과 · 문구 · 받을 값 칸에 응답 전체 기준 그대로 넣는다', () => {
  // 「입주 상담 신청」 2단계 단계 검증 예 — sample_company 가 「(주)가람」을 「주식회사 가람」으로 고쳐 돌려준다
  const check: Record<string, unknown> = { tool: 'sample_company', inputs: { 회사명: 'company' }, pass: { path: '', value: 'OK' }, map: [{ path: '', key: 'company' }] };
  putCheckPath(check, 'pass', 'result');
  assert.deepEqual(check.pass, { path: 'result', value: 'OK' }, '통과 값은 그대로 둔다');
  putCheckPath(check, 'msg', 'message');
  assert.equal(check.messagePath, 'message');
  putCheckPath(check, 'map:0', 'data.name');
  assert.deepEqual(check.map, [{ path: 'data.name', key: 'company' }], '변수 이름은 그대로 두고 경로만');
  putCheckPath(check, 'map:3', 'x');
  assert.equal((check.map as unknown[]).length, 1, '없는 줄에는 넣지 않는다');
  const bare: Record<string, unknown> = { tool: 't' };
  putCheckPath(bare, 'pass', 'ok');
  assert.deepEqual(bare.pass, { path: 'ok' });
});

test('검증 응답 보기: 칸 이름 안내', () => {
  assert.equal(checkSlotLabel('pass'), '통과 — 응답 경로');
  assert.equal(checkSlotLabel('msg'), '실패 문구 경로');
  assert.equal(checkSlotLabel('map:1'), '받을 값 2번째 응답 경로');
});
