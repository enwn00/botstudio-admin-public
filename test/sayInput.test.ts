// 테스트 창에서 말로 보낼 때 열린 폼의 지금 값을 함께 싣는다(고객 화면 E-4b 와 같은 모양).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { FormMessage } from '@/components/form/FormView';
import { sayInput, type PreviewView } from '@/lib/preview';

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
