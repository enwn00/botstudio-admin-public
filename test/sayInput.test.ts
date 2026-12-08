// 테스트 창에서 말로 보낼 때 열린 폼의 지금 값을 함께 싣는다(고객 화면 E-4b 와 같은 모양).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { FormMessage } from '@/components/form/FormView';
import { carryDraft, looksMasked, sayInput, type PreviewView } from '@/lib/preview';

const form = (over: Partial<FormMessage> = {}): FormMessage => ({
  index: 2, type: 'form', title: '신청', desc: '', values: { company: '' }, errors: {}, verify: {}, done: false, abandoned: false,
  fields: [
    { key: 'company', label: '회사명', type: 'text' },
    { key: 'kind', label: '구분', type: 'radio' },
    { key: 'biz_no', label: '사업자번호', type: 'text', visible: { target: 'kind', op: 'eq', value: '법인' } },
    { key: 'addr', label: '주소', type: 'address' },
  ] as FormMessage['fields'],
  ...over,
});
const viewOf = (m: FormMessage, waiting: boolean): PreviewView => ({ messages: [{ index: 1, type: 'bot', text: '안녕하세요' }, m], wait: waiting ? { type: 'form', index: m.index } : null, ended: false, debug: { trace: [], vars: {}, at: null, toolResults: {} } });

test('열린 폼이 있으면 보이는 칸의 친 값만 싣고, 주소는 상세 · 우편번호까지', () => {
  const m = form();
  const drafts = { 2: { company: '주식회사 가람', kind: '개인', biz_no: '123', addr: '서울시 중구', addr_detail: '3층', addr_zip: '04500' } };
  assert.deepEqual(sayInput({ view: viewOf(m, true), drafts }, '네 보내 주세요'), {
    type: 'text', text: '네 보내 주세요', values: { company: '주식회사 가람', kind: '개인', addr: '서울시 중구', addr_detail: '3층', addr_zip: '04500' },
  });
});

test('친 값이 아직 없으면 서버가 준 값으로', () => {
  assert.deepEqual(sayInput({ view: viewOf(form({ values: { company: '가람' } }), true), drafts: {} }, '보내 줘'), { type: 'text', text: '보내 줘', values: { company: '가람' } });
});

test('열린 폼이 없으면 말만 보낸다', () => {
  assert.deepEqual(sayInput({ view: viewOf(form(), false), drafts: { 2: { company: 'x' } } }, '안녕'), { type: 'text', text: '안녕' });
  assert.deepEqual(sayInput({ view: null, drafts: {} }, '안녕'), { type: 'text', text: '안녕' });
});

// F-4b — 말로 보내기가 거절되면 폼이 맨 아래로 다시 붙고(번호가 바뀜), 서버는 열린 폼 값도 가려서 돌려준다
test('거절 → 다시 붙은 폼 → 다시 열어도 친 원문이 남고, 동의만 체크해 다시 내면 원문이 간다', () => {
  const fields = [{ key: 'name', label: '담당자 이름', type: 'text' }, { key: 'phone', label: '연락처', type: 'text' }, { key: 'agree', label: '동의', type: 'consent' }, { key: 'memo', label: '메모', type: 'text' }] as FormMessage['fields'];
  const before = form({ index: 2, fields, values: { name: '', phone: '', agree: '', memo: '' } });
  const t = { view: viewOf(before, true), drafts: { 2: { name: '홍길동', phone: '01012341111', agree: '', memo: '' } } as Record<number, Record<string, string>> };
  // 거절 응답 — 2번 자리는 다른 말, 폼은 5번으로(가린 값 · 말로 채운 메모)
  const moved = form({ index: 5, fields, values: { name: '홍**', phone: '010-****-1111', agree: '', memo: '3층 회의실' } });
  const next: PreviewView = { ...viewOf(moved, true), messages: [{ index: 1, type: 'bot', text: '안녕하세요' }, { index: 2, type: 'user', text: '네 보내 주세요' }, { index: 3, type: 'bot', text: '아직 채우지 않은 칸이 있어요' }, moved] };
  carryDraft(t, next); t.view = next;
  assert.deepEqual(t.drafts, { 5: { name: '홍길동', phone: '01012341111', agree: '', memo: '3층 회의실' } }, '원문 유지 · 말로 채운 칸은 서버 값 · 옛 번호는 지움');
  t.drafts[5].agree = '예';
  assert.deepEqual(sayInput(t, '네 보내 주세요').values, { name: '홍길동', phone: '01012341111', agree: '예', memo: '3층 회의실' });
});

test('같은 자리에 머문 폼 · 다른 폼 · 끝난 폼은 옮기지 않는다, 가린 값 판정', () => {
  const t = { view: viewOf(form(), true), drafts: { 2: { company: '가람' } } as Record<number, Record<string, string>> };
  carryDraft(t, viewOf(form({ values: { company: '가*' } }), true));
  assert.deepEqual(t.drafts, { 2: { company: '가람' } });
  carryDraft(t, viewOf(form({ index: 4, title: '다른 폼' }), true));
  carryDraft(t, viewOf(form({ index: 4, done: true }), true));
  assert.deepEqual(t.drafts, { 2: { company: '가람' } });
  assert.deepEqual(['홍**', '010-****-1111', '홍길동', '', undefined].map(looksMasked), [true, true, false, false, false]);
});
