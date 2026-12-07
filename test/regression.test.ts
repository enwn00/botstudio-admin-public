// 대화 단위 회귀 시험 — 응답을 견줄 글로 바꾸기, 턴마다의 기록, 견주기
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PreviewView } from '@/lib/preview';
import { REC, compareTurn, expectOf, messageLine, recordReset, recordStart, recordTurn } from '@/lib/regression';

const view = (messages: PreviewView['messages'], nodes: string[] = []): PreviewView => ({
  messages, wait: null, ended: false, debug: { trace: [], vars: {}, at: null, toolResults: {} },
  turn: { input: null, nlu: null, path: nodes.map((node) => ({ flow: 'f', flowName: 'f', node, type: 'message', title: node })), flows: ['f'], trace: [] },
} as unknown as PreviewView);

test('메시지는 봇 말 그대로, 안내 · 폼 · 목록은 종류와 제목으로, 고객 말은 빼고 견준다', () => {
  assert.equal(messageLine({ index: 0, type: 'bot', text: '안녕하세요' }), '안녕하세요');
  assert.equal(messageLine({ index: 1, type: 'notice', text: '끝' }), '[안내] 끝');
  assert.equal(messageLine({ index: 2, type: 'user', text: '네' }), null);
  assert.equal(messageLine({ index: 3, type: 'list', title: '지점 목록' } as never), '[list] 지점 목록');
});

test('기록 — 대화를 열 때와 입력마다 새로 나온 응답 · 지나간 노드만 남긴다', () => {
  recordReset();
  const opened = view([{ index: 0, type: 'bot', text: '무엇을 도와드릴까요?' }], ['s', 'm']);
  recordStart({ vars: {}, caller: '', customerId: '', startCode: '' }, opened);
  const next = view([{ index: 0, type: 'bot', text: '무엇을 도와드릴까요?' }, { index: 1, type: 'user', text: '환불' }, { index: 2, type: 'bot', text: '환불 안내예요' }], ['r']);
  recordTurn({ type: 'text', text: '환불' }, next);
  assert.deepEqual(REC.steps.map((s) => [s.input, s.expect]), [
    [null, { say: ['무엇을 도와드릴까요?'], nodes: ['s', 'm'] }],
    [{ type: 'text', text: '환불' }, { say: ['환불 안내예요'], nodes: ['r'] }],
  ]);
  assert.deepEqual(expectOf(next, 2), { say: ['환불 안내예요'], nodes: ['r'] });
});

test('견주기 — 응답 글과 노드가 차례까지 같아야 통과, 무엇이 달랐는지 따로 알린다', () => {
  const want = { say: ['a', 'b'], nodes: ['n1', 'n2'] };
  assert.equal(compareTurn(want, { say: ['a', 'b'], nodes: ['n1', 'n2'] }).ok, true);
  const swapped = compareTurn(want, { say: ['b', 'a'], nodes: ['n1', 'n2'] });
  assert.deepEqual([swapped.ok, swapped.sayOk, swapped.nodesOk], [false, false, true]);
  const path = compareTurn(want, { say: ['a', 'b'], nodes: ['n1'] });
  assert.deepEqual([path.ok, path.sayOk, path.nodesOk], [false, true, false]);
});
