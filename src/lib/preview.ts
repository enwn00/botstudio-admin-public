// 미리보기 — 테스트 탭 · 의도 테스트 · 평가 세트 · 빠른 메뉴 확인은 대화 실행 서비스의 엔진으로 돌린다(설계_MSA_전환.md R4).
// 화면에는 엔진이 없다. 설계 서비스(/api/v1/bots/{봇}/preview/*)가 초안 스냅샷을 만들어 실행 서비스로 넘긴다.
// 아래 모양은 botstudio-runtime/src/conversation.ts 의 ViewMessage · PreviewView · ClassifyResult 와 같다.
import { visibleOf } from './cond';
import { api } from './api';
import { startIntent } from './graph';
import { S, SESS, curBot, emit } from './store';
import type { Bot, Flow, GNode } from './types';
import type { ListMessage } from '@/components/rich/ListView';
import type { WebMessage } from '@/components/rich/WebView';
import type { ChartMessage } from '@/components/rich/ChartView';
import type { FormMessage } from '@/components/form/FormView';
import { createQueue } from '@/components/form/remote';

export interface FieldSpec { key: string; label: string; type: string; required?: boolean; options?: string[]; visible?: { target: string; op: string; value: string } | null }

export type ViewMessage =
  | { index: number; type: 'user'; text: string }
  | { index: number; type: 'bot'; text: string; source?: string; sources?: string[]; replies?: string[]; links?: { label: string; url: string }[]; via?: string; /** 답하지 못한 말 — 봇 얼굴 「못 찾음」 표정 */ miss?: boolean }
  | { index: number; type: 'notice'; text: string; tone?: 'warn' | 'err' }
  | FormMessage
  /** 목록 — 그린 카드와 범위를 묶은 CSS(원래 항목 값은 오지 않는다). 모양은 components/rich/ListView.tsx */
  | ListMessage
  | WebMessage
  | ChartMessage;

export interface PreviewView {
  messages: ViewMessage[];
  wait: { type: 'choice' | 'confirm' | 'form' | 'list'; index: number } | null;
  ended: boolean;
  debug: { trace: { kind: string; text: string }[]; vars: Record<string, unknown>; at: { flow: string; node: string } | null; toolResults: Record<string, string> };
  /** 봇 테스트(관리자 로그인)만 — 이번 턴의 분석(B8~B10 · B16) */
  turn?: TestTurn;
  /** 봇 테스트만 — 저장 변수와 시스템 값(B12) */
  context?: TestContext;
}

export interface TestTurn {
  input: { type: string; text: string } | null;
  nlu: null | {
    tokens: string[]; pattern: string;
    entities: { entity: string; name: string; value: string }[];
    intents: { intent: string; conf: number; example: string; band: 'ok' | 'ask' | 'fail' }[];
    result: { kind: 'handoff' | 'intent' | 'doc' | 'none'; label: string; conf: number; intent?: string; band?: 'ok' | 'ask'; flowId?: string; near?: string };
    belowThreshold: boolean; suggestIntent?: string;
  };
  path: { flow: string; flowName: string; node: string; type: string; title: string; port?: string }[];
  flows: string[];
  trace: { kind: string; text: string }[];
}
export interface TestContext { saved: Record<string, unknown>; system: { key: string; label: string; value: unknown; when: string }[]; note: string }

export type PreviewInput =
  /** values — 폼이 열려 있을 때 그 칸의 지금 값(엔진은 「말로 보내기」 폼을 말로 낼 때만 쓴다) */
  | { type: 'text'; text: string; values?: Record<string, string> }
  | { type: 'choice'; label: string }
  | { type: 'form'; values: Record<string, string> }
  | { type: 'form_exit' }
  /** 단계형 시트의 [다음] — step 은 0부터, values 는 폼 전체 값 */
  | { type: 'form_step'; step: number; values: Record<string, string> }
  | { type: 'send_code'; field: string; phone: string }
  | { type: 'check_code'; field: string; code: string }
  /** 입력 폼 API 항목의 보기 조회 — values 는 그 항목이 쓰는 이 폼 항목 값 */
  | { type: 'form_options'; field: string; values: Record<string, string> }
  /** 입력 폼 주소 항목의 주소 찾기 — 조회만 */
  | { type: 'form_address'; field: string; query: string }
  /** 입력 폼 목록 항목의 줄 고르기 — values 는 폼 전체 값 */
  | { type: 'form_pick'; field: string; index: number; values: Record<string, string> }
  /** 흉내 본인인증 — 창 열기 · 창의 끝 신호나 닫힘 알림 */
  | { type: 'idv_start'; field: string; values?: Record<string, string> }
  | { type: 'idv_status'; field: string; closed?: boolean }
  | { type: 'pick'; index: number };

export interface ClassifyResult {
  text: string;
  kind: 'handoff' | 'intent' | 'doc' | 'none';
  label: string;
  conf: number;
  intent?: string;
  band?: 'ok' | 'ask';
  example?: string;
  flowId?: string;
  answer?: string;
  /** 문서로 갈 때 — 나누기 확인에서는 모델을 부르지 않으므로 answer 는 가장 가까운 조각이다 */
  doc?: { label: string; source: string; answer: string; score: number };
  near?: string;
  candidates: { intent: string; conf: number; example: string; band: 'ok' | 'ask' | 'fail' }[];
  entities: { entity: string; name: string; value: string }[];
}

/** 관리자 화면이 들고 있는 초안 흐름(저장 전 편집 포함) — 미리보기 스냅샷의 흐름이 된다 */
/**
 * 이 흐름을 테스트할 때 지나갈 수 있는 노드 — 이 흐름의 노드와, 이 흐름이 부르는 모듈 · 넘어가는 시나리오의 노드(그 안에서 또 부르는 것까지).
 * 테스트 탭의 「시험 상황」이 쓴다. 모듈 안의 도구(본인 확인의 「회원 찾기」)가 실패하는 경우도 부르는 쪽에서 시험할 수 있어야 한다.
 */
export function testableNodes(flow: Flow, flows: Flow[]): GNode[] {
  const seen = new Set([flow.id]), nodes = [...flow.graph.nodes];
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    const next = n.type === 'module' ? flows.find((f) => f.id === n.cfg.module && f.kind === '모듈') : n.type === 'jump' ? flows.find((f) => f.id === n.cfg.flow) : undefined;
    if (next && !seen.has(next.id)) { seen.add(next.id); nodes.push(...next.graph.nodes); }
  }
  return nodes;
}

export const draftFlows = (bot: Bot) => bot.flows.map((f) => ({ id: f.id, name: f.name, kind: f.kind, active: f.active, graph: f.graph }));

const errorText = (e: unknown) => (e instanceof Error ? e.message : '대화 실행 서비스에 닿지 못했습니다.');

/* ── 테스트 대화 ── */

/** 테스트 탭의 대화 한 벌. 폼에 치는 값(drafts)과 인증번호(codes)는 낼 때까지 화면에만 둔다 */
export interface TestSession {
  botId: string;
  id: string | null;
  view: PreviewView | null;
  busy: boolean;
  error: string;
  /** 폼 메시지(index)마다 치는 중인 값 */
  drafts: Record<number, Record<string, string>>;
  /** `${index}:${항목}` 마다 치는 중인 인증번호 */
  codes: Record<string, string>;
  /** 같은 대화에 입력을 한 번에 하나씩 보내는 줄(보기 조회 · 낸 값 · 말) — 같은 대화의 동시 입력은 실행 서비스가 409 로 거절한다 */
  queue: ReturnType<typeof createQueue>;
}

/** 테스트 대화를 시작한다. from 은 시작할 흐름(없으면 시작 인사), toolResults 는 도구가 돌려줄 결과 */
export function startTest(from: string | null, toolResults: Record<string, string>): TestSession {
  const t: TestSession = { botId: S.botId, id: null, view: null, busy: true, error: '', drafts: {}, codes: {}, queue: createQueue() };
  SESS.test = t;
  void (async () => {
    try {
      const started = await api.previewStart(t.botId, { flows: draftFlows(curBot()), from, toolResults });
      if (SESS.test !== t) return;
      t.id = started.sessionId;
      t.view = started;
    } catch (e) {
      if (SESS.test === t) t.error = errorText(e);
    } finally {
      if (SESS.test === t) { t.busy = false; emit(); }
    }
  })();
  return t;
}

/** 테스트 탭 밖의 대화(봇 테스트)가 응답을 받을 때 — 그 대화의 것이면 true(응답을 반영한다). 응답이 null 이면 실패 */
let turnHook: ((t: TestSession, v: PreviewView | null, input?: PreviewInput) => boolean) | null = null;
export const onTestTurn = (fn: typeof turnHook) => { turnHook = fn; };

/** 입력 하나를 보낸다. 앞의 입력을 처리하는 동안에는 받지 않는다 */
export async function sendTest(t: TestSession, input: PreviewInput, toolResults: Record<string, string>): Promise<void> {
  if (!t.id || t.busy) return;
  t.busy = true; t.error = ''; emit();
  try {
    // 보기 조회가 오가는 중이면 그것이 끝난 뒤 보낸다
    const id = t.id;
    const next = await t.queue.run(() => api.previewInput(t.botId, id, { input, toolResults }));
    if (SESS.test === t || turnHook?.(t, next, input)) { carryDraft(t, next); t.view = next; }
  } catch (e) {
    // 지난 대화에 적혀도 그리지 않으므로 해가 없다
    t.error = errorText(e);
    if (SESS.test !== t) turnHook?.(t, null);
  } finally {
    t.busy = false; emit();
  }
}

/**
 * 입력 폼 API 항목의 보기를 부른다 — 「답을 기다리는 중…」(busy)은 띄우지 않고 그 항목 자리만 바뀐다.
 * 줄을 기다리는 사이 대화가 바뀌었거나 폼을 기다리지 않게 됐으면 보내지 않고, 응답이 오는 사이 바뀌었으면 버린다(false)
 */
export function loadTestOptions(t: TestSession, field: string, values: Record<string, string>, toolResults: Record<string, string>): Promise<boolean> {
  return t.queue.run(async () => {
    const base = t.view;
    if (!t.id || SESS.test !== t || base?.wait?.type !== 'form') return false;
    const next = await api.previewInput(t.botId, t.id, { input: { type: 'form_options', field, values }, toolResults });
    if (SESS.test !== t || t.view !== base) return false;
    t.view = next;
    emit();
    return true;
  });
}

/** 입력 폼 주소 찾기(form_address) — 보기 조회와 같은 줄로 보내고, 그 사이 대화가 바뀌었으면 버린다(false) */
export function loadTestAddress(t: TestSession, field: string, query: string, toolResults: Record<string, string>): Promise<boolean> {
  return t.queue.run(async () => {
    const base = t.view;
    if (!t.id || SESS.test !== t || base?.wait?.type !== 'form') return false;
    const next = await api.previewInput(t.botId, t.id, { input: { type: 'form_address', field, query }, toolResults });
    if (SESS.test !== t || t.view !== base) return false;
    t.view = next;
    emit();
    return true;
  });
}

/* ── 문장 나누기(의도 테스트 · 평가 세트 · 빠른 메뉴 확인) ── */

/** 나누는 결과를 바꾸는 것만 모은 열쇠 — 학습된 예시, 엔터티, 추론 기준, 흐름의 켜짐과 시작 인텐트 */
function botKey(bot: Bot): string {
  const basis = JSON.stringify({
    id: bot.id,
    intents: bot.intents.map((i) => [i.name, i.examples.filter((e) => e.trained).map((e) => e.text), i.slots, i.answer]),
    entities: bot.entities,
    nlu: [bot.nlu.ok, bot.nlu.ask],
    flows: bot.flows.map((f) => [f.id, f.kind, f.active, startIntent(f)]),
  });
  let h = 5381;
  for (let i = 0; i < basis.length; i++) h = ((h << 5) + h + basis.charCodeAt(i)) | 0;
  return `${bot.id}:${(h >>> 0).toString(36)}:${basis.length}`;
}

const cache = new Map<string, ClassifyResult>();
const failed = new Map<string, string>();
let queued: { key: string; botId: string; text: string }[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;

async function flush() {
  timer = null;
  const batch = queued; queued = [];
  const byBot = new Map<string, typeof batch>();
  batch.forEach((q) => byBot.set(q.botId, [...(byBot.get(q.botId) || []), q]));
  for (const [botId, items] of byBot) {
    const bot = S.bots.find((b) => b.id === botId);
    if (!bot) continue;
    for (let i = 0; i < items.length; i += 100) {
      const part = items.slice(i, i + 100);
      try {
        const { results } = await api.classify(botId, { flows: draftFlows(bot), texts: part.map((q) => q.text) });
        part.forEach((q, j) => { cache.set(q.key, results[j]); failed.delete(q.key); });
      } catch (e) {
        part.forEach((q) => failed.set(q.key, errorText(e)));
      }
    }
  }
  emit();
}

/**
 * 그리면서 쓰는 나누기 결과. 처음 보는 문장이면 null 을 돌려주고 모아서 물어본 뒤 다시 그린다.
 * 실패했으면 그 이유를 error 로 돌려준다(다시 그려도 계속 묻지 않는다).
 */
export function classified(text: string, bot: Bot = curBot()): { result: ClassifyResult | null; error: string } {
  const t = text.trim();
  if (!t) return { result: null, error: '' };
  const key = `${botKey(bot)}|${t}`;
  const hit = cache.get(key);
  if (hit) return { result: hit, error: '' };
  if (failed.has(key)) return { result: null, error: failed.get(key)! };
  if (!queued.some((q) => q.key === key)) {
    queued.push({ key, botId: bot.id, text: t });
    if (!timer) timer = setTimeout(() => void flush(), 30);
  }
  return { result: null, error: '' };
}

/** 지금 바로 나눠 본다(평가 실행처럼 결과를 기다려야 할 때) */
export async function classifyNow(texts: string[], bot: Bot = curBot()): Promise<ClassifyResult[]> {
  const out: ClassifyResult[] = [];
  for (let i = 0; i < texts.length; i += 100) {
    const { results } = await api.classify(bot.id, { flows: draftFlows(bot), texts: texts.slice(i, i + 100) });
    results.forEach((r) => cache.set(`${botKey(bot)}|${r.text.trim()}`, r));
    out.push(...results);
  }
  return out;
}

/** 평가 세트의 기대(인텐트 이름 · 문서 · 상담사 · 근거 없음)와 맞는지 */
export function expectOk(r: ClassifyResult, expect: string): boolean {
  if (expect === '문서') return r.kind === 'doc';
  if (expect === '상담사') return r.kind === 'handoff';
  if (expect === '근거 없음') return r.kind === 'none';
  return r.kind === 'intent' && r.intent === expect;
}

/** 폼 칸이 가진 값 이름 — 주소는 상세 · 우편번호까지(FormView 와 같다) */
const keysOf = (f: { key: string; type: string }): string[] => (f.type === 'address' ? [f.key, `${f.key}_detail`, `${f.key}_zip`] : [f.key]);

/**
 * 채팅 입력으로 말할 때 보낼 입력 — 폼이 열려 있으면 그 칸의 지금 값을 함께 싣는다(고객 화면 E-4b 와 같은 모양).
 * 값은 [확인]이 보내는 것과 같게 보이는 칸만, 친 값이 있는 것만. 열린 폼이 없으면 말만 보낸다
 */
export function sayInput(t: Pick<TestSession, 'view' | 'drafts'>, text: string): Extract<PreviewInput, { type: 'text' }> {
  const w = t.view?.wait;
  const m = w?.type === 'form' ? t.view!.messages.find((x): x is FormMessage => x.type === 'form' && x.index === w.index) : undefined;
  if (!m) return { type: 'text', text };
  const values = t.drafts[m.index] || m.values;
  const multi = m.fields.filter((f) => f.type === 'checkbox').map((f) => f.key);
  const out: Record<string, string> = {};
  m.fields.filter((f) => visibleOf(f, values, {}, m.fixed, multi)).forEach((f) => keysOf(f).forEach((k) => { if (values[k] !== undefined) out[k] = values[k]; }));
  return { type: 'text', text, values: out };
}

/** 서버가 가린 값인가 — 가림(mask)은 모두 * 를 넣는다(runtime mask.ts) */
export const looksMasked = (v: string | undefined): boolean => !!v && v.includes('*');

/**
 * 기다리던 폼이 맨 아래로 다시 붙으면(말로 보내기 거절 · 하던 단계로) 메시지 번호가 바뀐다.
 * 그때 치던 값(원문)을 새 번호로 옮긴다 — 서버는 열린 폼 값도 가려서 돌려주므로, 그 값으로 칸을 다시 채우면
 * 「홍**」 · 「010-****-1111」이 들어가 다시 내도 거절된다. 친 값이 비어 있고 서버 값이 가린 값이 아니면(말로 채운 칸) 서버 값을 쓴다
 */
export function carryDraft(t: Pick<TestSession, 'view' | 'drafts'>, next: PreviewView): void {
  const was = t.view?.wait, now = next.wait;
  if (was?.type !== 'form' || now?.type !== 'form' || was.index === now.index) return;
  const typed = t.drafts[was.index];
  const prev = t.view!.messages.find((x): x is FormMessage => x.type === 'form' && x.index === was.index);
  const m = next.messages.find((x): x is FormMessage => x.type === 'form' && x.index === now.index);
  if (!typed || !prev || !m || m.done || formKeyOf(prev) !== formKeyOf(m)) return;
  const out: Record<string, string> = { ...typed };
  Object.entries(m.values).forEach(([k, v]) => { if (!out[k] && v && !looksMasked(v)) out[k] = v; });
  delete t.drafts[was.index];
  t.drafts[now.index] = out;
}
const formKeyOf = (m: FormMessage) => m.title + '|' + m.fields.map((f) => f.key).join(',');
