// 화면 없이 돌릴 수 있는 로직의 테스트 — 색 대비 검사, 조사 붙이기, 검색 시험 · 대화 기록의 표시 규칙.
// 화면 동작(누르고 보는 것)은 여기서 보지 않는다. 대화 엔진과 그래프 검사는 대화 실행 서비스 · 설계 서비스의 테스트가 본다.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { api, setUnauthorizedHandler, xsrfTokenFrom } from '@/lib/api';
import { OUTCOME_LABEL, shortTime, type ConversationOutcome } from '@/lib/conversations';
import { eulreul, eunneun, euro, iga } from '@/lib/josa';
import { KNOW, hasUnsavedDraft, openDoc, probeMode, type KnowledgeDoc, type ProbeResult } from '@/lib/knowledge';
import { isBasicFlow, kindLabel } from '@/lib/labels';
import { testableNodes } from '@/lib/preview';
import { contrast, contrastWarnings, isHex, type Skin } from '@/lib/settings';
import { S } from '@/lib/store';
import type { Flow, GNode } from '@/lib/types';

test('색 대비: 검정과 흰색은 21:1, 같은 색은 1:1, 모양이 틀린 색은 0', () => {
  assert.equal(Math.round(contrast('#000000', '#FFFFFF')), 21);
  assert.equal(contrast('#336699', '#336699'), 1);
  assert.equal(contrast('#fff', '#000000'), 0, '세 자리 색은 받지 않는다');
  assert.equal(isHex('#12ab9F'), true);
  assert.equal(isHex('12ab9f'), false);
});

test('색 대비: 순서를 바꿔도 값이 같다', () => {
  assert.equal(contrast('#1F6FEB', '#FFFFFF'), contrast('#FFFFFF', '#1F6FEB'));
});

const skin = (over: Partial<Skin> = {}): Skin => ({
  botFg: '#111111', botBg: '#FFFFFF', meFg: '#FFFFFF', meBg: '#1F4FBF', headerFg: '#FFFFFF', headerBg: '#1F4FBF', brand: '#1F4FBF', sheetBg: '#FFFFFF', ...over,
} as Skin);

test('스킨 검사: 글자와 배경의 대비가 기준보다 낮은 곳만 알려 준다', () => {
  assert.deepEqual(contrastWarnings(skin()), []);

  const warnings = contrastWarnings(skin({ botFg: '#BBBBBB', meFg: '#9DB7F5' }));

  assert.equal(warnings.length, 2);
  assert.match(warnings[0], /^봇 말풍선: 글자와 배경의 대비가 \d\.\d:1 입니다\. 4\.5:1 이상이어야 읽기 편합니다\.$/);
  assert.match(warnings[1], /^고객 말풍선: /);
});

test('스킨 검사: 봇 배경이 기본값(문서형)이면 봇 글자를 대화 배경과 견준다', () => {
  assert.deepEqual(contrastWarnings(skin({ botBg: '#F1F3F5' })), []);
  assert.match(contrastWarnings(skin({ botBg: '#f1f3f5', sheetBg: '#222222' }))[0], /^봇 답 글자: .* 4\.5:1 이상/);
});

test('스킨 검사: 굵고 큰 강조 글자는 3:1 을 기준으로 본다', () => {
  // 대비가 3:1 과 4.5:1 사이인 대표색 — 본문 기준으로는 모자라지만 강조 글자 기준은 넘는다
  const brand = '#5B8DEF';
  assert.ok(contrast(brand, '#FFFFFF') > 3 && contrast(brand, '#FFFFFF') < 4.5);
  assert.deepEqual(contrastWarnings(skin({ brand })), []);
  assert.match(contrastWarnings(skin({ brand: '#BFD3FA' }))[0], /^대표색 강조 글자: .* 3:1 이상/);
});

test('조사: 받침이 있고 없음에 따라 고른다', () => {
  assert.equal('예약 변경' + eulreul('예약 변경'), '예약 변경을');
  assert.equal('회의실 예약' + eulreul('회의실 예약'), '회의실 예약을');
  assert.equal('환불 요청' + eulreul('환불 요청'), '환불 요청을');
  assert.equal('인사' + eulreul('인사'), '인사를');
  assert.equal('인사' + iga('인사'), '인사가');
  assert.equal('본인 확인' + eunneun('본인 확인'), '본인 확인은');
  assert.equal('상담사 연결' + euro('상담사 연결'), '상담사 연결로', 'ㄹ 받침 뒤에는 「로」');
  assert.equal('본인 확인' + euro('본인 확인'), '본인 확인으로');
  assert.equal('인사' + euro('인사'), '인사로');
});

test('흐름 종류: 시나리오 · 모듈 밖의 것은 기본 흐름이다', () => {
  assert.equal(kindLabel('일반'), '시나리오');
  assert.equal(kindLabel('모듈'), '모듈');
  assert.equal(kindLabel('폴백'), '기본 흐름');
  assert.equal(isBasicFlow('상담사'), true);
  assert.equal(isBasicFlow('일반'), false);
});

const probe = (service: Partial<ProbeResult['service']>, over: Partial<ProbeResult> = {}): ProbeResult => ({
  minScore: 0.5, minCoverage: 0.3, hits: [], reply: null, notes: [],
  service: { embedding: 'keyword', answer: 'extractive', fake: true, minScore: 0, minCoverage: 0.3, ...service },
  ...over,
});

test('검색 시험: 키 없는 모드에서는 낱말 겹침으로 설명하고 기준도 낱말 겹침이다', () => {
  const mode = probeMode(probe({}));

  assert.equal(mode.byWords, true);
  assert.equal(mode.noModel, true);
  assert.match(mode.notice, /^키 없는 모드입니다 — 임베딩 없이 낱말로 찾고, 찾은 조각을 그대로 옮깁니다/);
  assert.equal(mode.score(0.58), '낱말 겹침 58%');
  assert.match(mode.criterion, /^근거 기준\(낱말 겹침\) 30% 이상/);
});

test('검색 시험: 임베딩과 모델이 다 있으면 안내가 없고 유사도로 보여 준다', () => {
  const mode = probeMode(probe({ embedding: 'voyage-4@1024', answer: 'claude-opus-5-5', fake: false, minScore: 0.45 }, { minScore: 0.45 }));

  assert.equal(mode.byWords, false);
  assert.equal(mode.noModel, false);
  assert.equal(mode.notice, '');
  assert.equal(mode.score(0.71), '유사도 0.71');
  assert.equal(mode.criterion, '근거 기준(뜻) 0.45');
});

test('검색 시험: 임베딩은 있고 모델이 없으면 조각을 옮긴다고 알린다', () => {
  const mode = probeMode(probe({ embedding: 'ollama:bge-m3', answer: 'extractive', fake: true, minScore: 0.5 }));

  assert.equal(mode.byWords, false);
  assert.match(mode.notice, /^언어 모델 없이 돌고 있습니다\(임베딩 ollama:bge-m3\)/);
});

test('대화 기록: 결과마다 표시가 있고, 시각은 월/일 시:분으로 줄인다', () => {
  const outcomes: ConversationOutcome[] = ['waiting', 'done', 'handoff', 'doc', 'answered', 'missed', 'stopped', 'limited'];
  for (const outcome of outcomes) assert.equal(OUTCOME_LABEL[outcome].length, 2, outcome);
  assert.deepEqual(OUTCOME_LABEL.done, ['ok', '시나리오 완료']);
  assert.deepEqual(OUTCOME_LABEL.stopped, ['warn', '그만둠'], '그만두는 말로 끝난 대화는 못 알아들음과 따로 보인다');

  const local = new Date(2026, 10, 27, 9, 5); // 보는 사람의 시간대로 11월 27일 09:05
  assert.equal(shortTime(local.toISOString()), '11/27 09:05');
  assert.equal(shortTime(''), '');
  assert.equal(shortTime('시각 아님'), '');
});

test('지식 문서: 저장하지 않은 내용이 있는지 — 새 문서는 손대기 전에는 없고, 저장된 문서는 고친 뒤에만 있다', () => {
  const saved: KnowledgeDoc = { id: 'refund', title: '환불 규정', body: '## 제1조\n내용', chunks: 1, dirty: false, live: null, updated: '' };
  S.botId = 'b1';
  KNOW.docs.b1 = [saved];
  KNOW.open = '';
  assert.equal(hasUnsavedDraft(), false, '열어 둔 문서가 없다');

  openDoc('+');
  assert.equal(hasUnsavedDraft(), false, '새 문서를 열기만 했다');
  KNOW.draft.title = '새 안내';
  assert.equal(hasUnsavedDraft(), true, '제목을 적었다');

  openDoc('refund');
  assert.equal(hasUnsavedDraft(), false, '저장된 문서를 열기만 했다');
  KNOW.draft.body += '\n한 줄 더';
  assert.equal(hasUnsavedDraft(), true, '본문을 고쳤다');
  KNOW.draft.body = saved.body;
  assert.equal(hasUnsavedDraft(), false, '원래대로 되돌렸다');
});

test('테스트할 때 지나갈 수 있는 노드: 부르는 모듈과 넘어가는 시나리오의 노드까지, 돌고 도는 호출에도 한 번씩만', () => {
  const node = (id: string, type: GNode['type'], cfg: GNode['cfg'] = {}): GNode => ({ id, type, title: id, cfg, x: 0, y: 0 });
  const flow = (id: string, kind: Flow['kind'], nodes: GNode[]): Flow => ({ id, name: id, kind, active: true, graph: { nodes, edges: [] }, saved: { nodes, edges: [] }, savedName: id, live: null, updated: '', dirty: false });
  const verify = flow('f_verify', '모듈', [node('v1', 'tool', { part: 'member_find' }), node('v2', 'module', { module: 'f_verify' })]);
  const handoff = flow('f_handoff', '일반', [node('h1', 'handoff'), node('h2', 'jump', { flow: 'f_booking' })]);
  const booking = flow('f_booking', '일반', [node('b1', 'module', { module: 'f_verify' }), node('b2', 'tool', { part: 'reservation_create' }), node('b3', 'jump', { flow: 'f_handoff' }), node('b4', 'module', { module: 'f_gone' })]);
  const other = flow('f_other', '일반', [node('o1', 'tool', { part: 'reservation_list' })]);

  const ids = testableNodes(booking, [verify, handoff, booking, other]).map((n) => n.id);

  assert.deepEqual(ids, ['b1', 'b2', 'b3', 'b4', 'v1', 'v2', 'h1', 'h2'], '부르지 않는 시나리오(f_other)와 없는 모듈(f_gone)은 들어가지 않는다');
});

test('요청 위조 방지 토큰: 쿠키에서 꺼내고(주소용 표기는 풀어서), 없으면 빈 값', () => {
  assert.equal(xsrfTokenFrom('theme=dark; XSRF-TOKEN=eyJpdiI6IkFiYz0%3D; other=1'), 'eyJpdiI6IkFiYz0=');
  assert.equal(xsrfTokenFrom('theme=dark'), '');
  assert.equal(xsrfTokenFrom('XSRF-TOKEN=%E0%A4%A'), '', '깨진 값은 쓰지 않는다');
});

test('로그인이 풀리면(401) 정해 둔 처리를 부르고, 서버가 준 문장으로 던진다', async () => {
  const realFetch = globalThis.fetch;
  let called = 0;
  setUnauthorizedHandler(() => { called++; });
  globalThis.fetch = (async () => new Response(JSON.stringify({ message: '로그인이 필요합니다.' }), { status: 401 })) as typeof fetch;
  try {
    await assert.rejects(api.bots(), (e: Error & { status?: number }) => e.message === '로그인이 필요합니다.' && e.status === 401);
    assert.equal(called, 1);
  } finally {
    globalThis.fetch = realFetch;
    setUnauthorizedHandler(() => {});
  }
});

test('안내 카드 문구(관리자 미리보기) — 챗봇 페이지와 같은 규칙', async () => {
  const { GUIDE_DEFAULTS, guideLines, pickTryItems } = await import('@/lib/settings');
  const menus = [{ icon: 'help', label: '상담', say: '상담사 연결' }, { icon: 'info', label: '주차', say: '주차 되나요?' }, { icon: 'calendar', label: '예약', say: '예약하고 싶어요' }];
  const tries = pickTryItems(menus);
  assert.deepEqual([tries.flow?.label, tries.question?.label], ['예약', '주차']);
  assert.equal(guideLines(undefined, tries.flow?.label)?.resume, `「예약」 ${GUIDE_DEFAULTS.resume}`);
  assert.deepEqual(guideLines({ use: true, title: '', flow: '조회해 드려요.', ask: '', resume: '' }), { title: '', flow: '조회해 드려요.', ask: '', resume: '' });
  assert.equal(guideLines({ ...GUIDE_DEFAULTS, use: false }), null);
  assert.equal(guideLines({ ...GUIDE_DEFAULTS, flow: '', ask: '', resume: ' ' }), null);
});

test('안내 카드 문구 — 서버가 채워 보낸 guide 도 셋째 줄이 기본 문구면 시나리오 메뉴 이름을 붙임', async () => {
  const { GUIDE_DEFAULTS, guideLines } = await import('@/lib/settings');
  assert.equal(guideLines({ ...GUIDE_DEFAULTS }, '예약')?.resume, `「예약」 ${GUIDE_DEFAULTS.resume}`);
  assert.equal(guideLines({ ...GUIDE_DEFAULTS, resume: '입력 중 질문도 돼요.' }, '예약')?.resume, '입력 중 질문도 돼요.');
  assert.equal(guideLines({ ...GUIDE_DEFAULTS })?.resume, GUIDE_DEFAULTS.resume);
});
