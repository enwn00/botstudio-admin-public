// AI 봇 만들기 대화 창(AIB-D, 계획서 4.2 · 서버 계약 docs/AI_봇만들기_대화창_계약.md)의 상태와 동작.
// 화면은 설계 서비스(api)만 부른다. 실행은 서버에서 돌고, 화면은 돌 동안 1.5초마다 진행 줄을 받아 붙인다.
// 계획을 확인하기 전에는 서버가 쓰기 도구를 막는다 — 화면은 [이대로 만들기]로 확인을 보낼 뿐이다.
import { api, toClientBot } from './api';
import { parsePath } from './url';
import { S, emit, toast } from './store';

export type AbKind = 'intent' | 'entity' | 'scenario' | 'doc' | 'eval';
export interface AbPlan { summary: string; items: { kind: AbKind; name: string }[]; counts: Partial<Record<AbKind, number>> }
export interface AbUsage { input: number; output: number; cacheRead: number; cacheWrite: number; total: number }
export interface AbLimits { maxTokensPerCall: number; maxToolRounds: number; maxTotalTokens: number }
export interface AbStop { reason: string; message: string; category?: string; status?: number }
export interface AbReport {
  flows: { key: string; name: string; liveVersion: number | null; link: string }[];
  docs: { key: string; title: string; live: boolean; link: string }[];
  intents: { added: string[]; extended: string[] };
  entities: string[];
  /** rate 는 서버가 정한 맞은 비율(0~100 정수 %, 계약 2.5 · EvalRunner). 문장이 없으면 null */
  evals: { total: number; correct: number; rate: number | null; wrong: { q: string; expect: string; got: string }[] } | null;
  unresolved: string[];
  summary: string;
  usage: AbUsage;
}
export type AbEvent = { seq: number; at: string } & (
  | { type: 'user'; kind: 'prompt' | 'revise' | 'reply' | 'confirm'; text: string; materials?: { docKey: string; title: string }[] }
  | { type: 'assistant'; text: string }
  | { type: 'plan'; plan: AbPlan }
  | { type: 'tool'; tool: string; ok: boolean; line: string }
  | { type: 'waiting'; for: 'confirm' | 'reply' }
  | { type: 'report'; report: AbReport }
  | { type: 'stopped'; stop: AbStop; saved?: boolean }
);
export interface AbRun {
  id: string; botId: string; mode: string; modeLabel?: string;
  status: 'running' | 'waiting' | 'ended';
  phase: 'planning' | 'building';
  waitingFor: 'confirm' | 'reply' | null;
  plan: AbPlan | null; usage: AbUsage; limits: AbLimits;
  events: AbEvent[]; lastSeq: number; stop: AbStop | null; report: AbReport | null;
}
export interface AbStarted { id: string; mode: string; modeLabel: string; limits: AbLimits }
export interface AbRunSummary { id: string; status: AbRun['status']; waitingFor: AbRun['waitingFor']; prompt: string; createdAt: string; updatedAt: string }
export interface AbMaterial { docKey: string; title: string; source: 'file' | 'url' | 'text'; chunks: number }

export const PROMPT_MAX = 2000;
export const MATERIALS_MAX = 10;
/** 돌 동안 진행을 받는 간격 */
export const POLL_MS = 1500;
export const KIND_LABEL: Record<AbKind, string> = { intent: '인텐트', entity: '엔터티', scenario: '시나리오', doc: '문서', eval: '평가 문장' };

/** 패널 상태 — 봇마다가 아니라 지금 봇 하나. 봇을 바꾸면 비운다 */
export const AB = {
  open: false,
  botId: '',
  run: null as AbRun | null,
  /** 다음 말과 함께 보낼 자료 */
  materials: [] as AbMaterial[],
  text: '',
  busy: false,
  /** 자료를 넣는 중 */
  adding: false,
  error: '',
  /** [고쳐 줘]를 눌러 고칠 말을 받는 중 */
  revising: false,
  /** 창을 열 때 받은 모드 · 상한(GET /ai-builder/settings) — 첫 요청 전에도 머리에 보인다. limits 는 서버가 줄 때만 */
  info: null as { label: string; limits?: AbLimits } | null,
};

/** 진행 줄 붙이기 — 이미 받은 seq 는 버리고 차례대로 */
export function mergeEvents(have: AbEvent[], more: AbEvent[]): AbEvent[] {
  const last = have.length ? have[have.length - 1].seq : 0;
  const fresh = more.filter((e) => e.seq > last).sort((a, b) => a.seq - b.seq);
  return fresh.length ? [...have, ...fresh] : have;
}

/** 받은 RunView 를 지금 것에 합친다(after 로 받은 것은 뒤 줄만 온다) */
export function mergeRun(prev: AbRun | null, next: AbRun): AbRun {
  if (!prev || prev.id !== next.id) return next;
  return { ...next, events: mergeEvents(prev.events, next.events) };
}

/** 계획 카드의 수 한 줄 — 「인텐트 2 · 엔터티 1 · 시나리오 1 · 문서 1 · 평가 문장 3」 */
export function countsLine(plan: AbPlan): string {
  return (Object.keys(KIND_LABEL) as AbKind[]).filter((k) => (plan.counts[k] ?? 0) > 0).map((k) => `${KIND_LABEL[k]} ${plan.counts[k]}`).join(' · ') || '만들 것 없음';
}

/** 지금 계획 카드에 [이대로 만들기] · [고쳐 줘]를 붙일 차례인지 — 마지막 계획 줄이고 서버가 확인을 기다릴 때만 */
export function isLivePlan(run: AbRun, seq: number): boolean {
  if (run.status !== 'waiting' || run.waitingFor !== 'confirm') return false;
  const plans = run.events.filter((e) => e.type === 'plan');
  return plans.length > 0 && plans[plans.length - 1].seq === seq;
}

/** 한 바퀴가 끝난 실행 — 멈췄거나, 끝 보고를 내고 이어 말하기를 기다리는 것. 다음 요청은 새 실행으로 보내고 [멈추기]는 숨긴다 */
export const isDone = (run: AbRun | null): boolean => !run || run.status === 'ended' || (run.status === 'waiting' && run.waitingFor === 'reply' && !!run.report);

/** 끝 보고 머리 — 다 끝난 실행은 「다 만들었습니다」, 멈추기를 누른 실행은 「멈췄습니다」, 한도 · 오류로 선 실행은 「중간에 멈췄습니다」 */
export function reportTitle(run: Pick<AbRun, 'stop'> | null): string {
  const reason = run?.stop?.reason;
  if (!reason || reason === 'done' || reason === 'waiting') return '다 만들었습니다';
  return reason === 'cancelled' ? '멈췄습니다' : '중간에 멈췄습니다';
}

/** 평가 한 줄 — 「1 / 3 맞음 · 33%」. rate 는 이미 % 다(두 번 곱하지 않는다) */
export function evalLine(ev: { total: number; correct: number; rate: number | null }): { text: string; tone: 'ok' | 'warn' | 'err' | '' } {
  const rate = ev.rate ?? (ev.total ? Math.round((ev.correct / ev.total) * 100) : null);
  const tone = rate === null ? '' : rate >= 90 ? 'ok' : rate >= 70 ? 'warn' : 'err';
  return { text: `${ev.correct} / ${ev.total} 맞음${rate === null ? '' : ` · ${rate}%`}`, tone };
}

/** 끝 보고의 시나리오 링크 — 공개한 판이 있으면 판 비교 창까지, 아직 공개 전이면 견줄 판이 없어 편집기만 연다 */
export function reportFlowLink(f: { link: string; liveVersion: number | null }): { href: string; note: string } {
  if (f.liveVersion) return { href: f.link, note: '누르면 판 비교 창이 열립니다' };
  return { href: f.link.replace(/[?&]versions=1\b/, '').replace(/\?$/, ''), note: '아직 공개 전이라 견줄 판이 없어 편집기로 엽니다' };
}

/** 창을 열자마자 보이는 모드 · 상한 한 줄 — 상한은 서버가 설정 읽기에 실어 줄 때만 */
export const infoLine = (i: { label: string; limits?: AbLimits }) => `지금 모드 · ${i.label}${i.limits ? ` · 토큰 상한 ${i.limits.maxTotalTokens.toLocaleString()}(한 번에 ${i.limits.maxTokensPerCall.toLocaleString()}) · 도구 ${i.limits.maxToolRounds}번` : ''}`;

/** 쓴 토큰 한 줄(금액은 보이지 않는다 — 가격이 바뀔 수 있어서) */
export const usageLine = (u: AbUsage, l?: AbLimits) => `입력 ${u.input.toLocaleString()} · 출력 ${u.output.toLocaleString()}${u.cacheRead ? ` · 캐시 읽기 ${u.cacheRead.toLocaleString()}` : ''}${l ? ` / 상한 ${l.maxTotalTokens.toLocaleString()}` : ''}`;

const fail = (e: unknown) => (e instanceof Error ? e.message : String(e));
let timer: ReturnType<typeof setTimeout> | null = null;
const stopPolling = () => { if (timer) { clearTimeout(timer); timer = null; } };

/** AI 가 만든 시나리오 · 인텐트 · 엔터티 · 변수를 받아 온다 — 끝 보고의 링크가 바로 열리게.
 *  저장하지 않은 시나리오(dirty)는 지금 것을 그대로 둔다 */
export async function pullBot(botId: string) {
  try {
    const got = (await api.bots()).find((b) => b.id === botId), cur = S.bots.find((b) => b.id === botId);
    if (!got || !cur) return;
    const fresh = toClientBot(got);
    const flows = fresh.flows.map((f) => cur.flows.find((x) => x.id === f.id && x.dirty) ?? f);
    for (const mine of cur.flows) if (mine.dirty && !flows.includes(mine)) flows.push(mine);
    Object.assign(cur, { ...fresh, flows });
    emit();
  } catch { toast('AI 가 만든 것을 불러오지 못했습니다 — 새로 고치면 보입니다'); }
}

function setRun(next: AbRun | null) {
  const was = AB.run;
  AB.run = next ? mergeRun(AB.run, next) : null;
  // 이번에 끝 보고가 왔거나 멈췄으면(이미 저장한 초안이 있을 수 있다) 봇을 다시 받는다
  if (AB.run && AB.run.status !== 'running' && (!was || was.id !== AB.run.id || was.status === 'running') && AB.run.phase === 'building') void pullBot(AB.botId);
  stopPolling();
  if (AB.open && AB.run?.status === 'running') timer = setTimeout(() => void poll(), POLL_MS);
  emit();
}

async function poll() {
  timer = null;
  const run = AB.run, botId = AB.botId;
  if (!run || !AB.open) return;
  try {
    const next = await api.abRun(botId, run.id, run.lastSeq || undefined);
    if (AB.run?.id !== run.id || AB.botId !== botId) return;
    AB.error = '';
    setRun(next);
  } catch (e) {
    AB.error = `진행을 받지 못했습니다: ${fail(e)}`;
    // 잠깐 끊긴 것일 수 있어 조금 늦춰 다시 받는다
    timer = setTimeout(() => void poll(), POLL_MS * 3);
    emit();
  }
}

/** 모드 · 상한을 미리 받는다 — 실패해도 창은 연다 */
async function loadInfo() {
  try {
    const st = await api.aiBuilderSettings() as Awaited<ReturnType<typeof api.aiBuilderSettings>> & { limits?: AbLimits };
    AB.info = { label: st.effectiveLabel, ...(st.limits ? { limits: st.limits } : {}) };
    emit();
  } catch { /* 모드를 못 읽어도 대화는 된다 — 첫 요청 뒤 실행이 알려 준다 */ }
}

/** 창 열기 — 이 봇의 최근 실행이 아직 하는 중이면(계획 확인 · 질문 기다림 포함) 이어서 보여 준다. 끝 보고까지 낸 것은 다시 보이지 않는다 */
export async function openAiBuilder() {
  void loadInfo();
  // 봇을 바꾸면 앞 봇의 대화는 들고 가지 않는다
  if (AB.botId !== S.botId) {
    stopPolling();
    Object.assign(AB, { botId: S.botId, run: null, materials: [], text: '', error: '', revising: false });
  }
  AB.open = true; emit();
  if (AB.run) { setRun(AB.run); return; }
  try {
    const list = await api.abRuns(AB.botId);
    const live = list.find((r) => r.status !== 'ended');
    const got = live ? await api.abRun(AB.botId, live.id) : null;
    if (got && !isDone(got)) setRun(got);
  } catch (e) { AB.error = `지난 실행을 불러오지 못했습니다: ${fail(e)}`; emit(); }
}
export function closeAiBuilder() { AB.open = false; stopPolling(); emit(); }
export const toggleAiBuilder = () => (AB.open ? closeAiBuilder() : void openAiBuilder());

/** [새 대화] — 지금 실행을 치우고 빈 창으로. 아직 기다리는 실행이면 서버에서도 닫는다(초안은 남는다). 다음 [보내기]가 새 실행을 연다 */
export function newConversation() {
  const run = AB.run, botId = AB.botId;
  if (run && run.status === 'waiting') void api.abStop(botId, run.id).catch(() => undefined);
  stopPolling(); Object.assign(AB, { run: null, materials: [], text: '', error: '', revising: false }); emit();
}

async function act(work: () => Promise<void>) {
  if (AB.busy) return;
  AB.busy = true; AB.error = ''; emit();
  try { await work(); } catch (e) { AB.error = fail(e); }
  AB.busy = false; emit();
}

/** [보내기] — 실행이 없거나 끝났으면 새로 시작, 기다리는 중이면 고쳐 줘(계획) · 이어 말하기(끝 보고 뒤) */
export const sendText = () => act(async () => {
  const text = AB.text.trim(); if (!text) return;
  const keys = AB.materials.map((m) => m.docKey), run = AB.run;
  if (isDone(run)) {
    // 새 요청은 새 실행 — 앞 실행의 줄 · 끝 보고는 치운다(기다리던 실행은 서버가 새로 시작할 때 닫는다)
    AB.run = null; stopPolling(); emit();
    const started = await api.abStart(AB.botId, text, keys);
    // 시작 응답에는 진행 줄이 없다 — 바로 한 번 받고, 못 받으면 빈 실행으로 두고 진행 받기에 맡긴다
    const blank: AbRun = { id: started.id, botId: AB.botId, mode: started.mode, status: 'running', phase: 'planning', waitingFor: null, plan: null, usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 }, limits: started.limits, events: [], lastSeq: 0, stop: null, report: null };
    const first = await api.abRun(AB.botId, started.id).catch(() => blank);
    AB.run = null;
    setRun({ ...first, modeLabel: first.modeLabel || started.modeLabel });
  } else {
    if (!run || run.status !== 'waiting') return;
    setRun(await api.abMessage(AB.botId, run.id, text, keys));
  }
  AB.text = ''; AB.materials = []; AB.revising = false;
});

/** [이대로 만들기] */
export const confirmPlan = () => act(async () => { const run = AB.run; if (run) setRun(await api.abConfirm(AB.botId, run.id)); });

/** [멈추기] — 지금 도구가 끝나면 멈춘다. 이미 저장한 초안은 남는다. 결과는 다음 진행 받기로 온다 */
export const stopRun = () => act(async () => {
  const run = AB.run; if (!run) return;
  await api.abStop(AB.botId, run.id);
  setRun(await api.abRun(AB.botId, run.id, run.lastSeq || undefined));
});

/** 끝 보고의 시나리오 열기 — 아직 받아 오지 못한 새 시나리오면 봇을 먼저 받아 온 뒤 연다 */
export async function openReportFlow(href: string, open: (href: string) => void) {
  const p = parsePath(new URL(href, 'http://x').pathname);
  const bot = S.bots.find((b) => b.id === p?.botId);
  if (p?.flowId && bot && !bot.flows.some((f) => f.id === p.flowId)) await pullBot(bot.id);
  open(href);
}

/** 자료 넣기 — 파일 · URL · 붙여 넣은 글. 지식 문서 초안이 되고 키만 다음 말과 함께 간다 */
export async function addMaterial(m: File | { type: 'url'; url: string } | { type: 'text'; title: string; body: string }): Promise<boolean> {
  if (AB.adding) return false;
  if (AB.materials.length >= MATERIALS_MAX) { AB.error = `자료는 한 번에 ${MATERIALS_MAX}개까지 보낼 수 있습니다.`; emit(); return false; }
  AB.adding = true; AB.error = ''; emit();
  try {
    const got = m instanceof File ? await api.abMaterialFile(AB.botId, m) : await api.abMaterial(AB.botId, m);
    AB.materials = [...AB.materials, got];
    return true;
  } catch (e) { AB.error = `자료를 넣지 못했습니다: ${fail(e)}`; return false; }
  finally { AB.adding = false; emit(); }
}
export function dropMaterial(docKey: string) { AB.materials = AB.materials.filter((m) => m.docKey !== docKey); emit(); }

/** 멈춤 줄 — 「이미 저장한 초안은 남아 있습니다」는 사용자가 멈췄고 저장한 것이 있을 때만(AIB L). saved 가 없는 옛 기록은 지금처럼 붙인다 */
export function stopLine(e: { stop: AbStop; saved?: boolean }): string {
  const head = e.stop.message || '멈췄습니다';
  return e.stop.reason === 'cancelled' && e.saved !== false ? `${head} — 이미 저장한 초안은 남아 있습니다.` : head;
}
