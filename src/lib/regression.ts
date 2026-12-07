// 대화 단위 회귀 시험 — 봇 테스트에서 한 대화를 「시험으로 저장」하고, 저장한 시험을 한꺼번에 다시 돌려 턴마다 견준다.
// 기록: 대화를 열 때와 입력을 보낼 때마다 그 입력, 새로 나온 봇 응답(글 한 줄씩), 지나간 노드를 남긴다.
// 다시 돌리기: 지금 초안으로 미리보기 대화를 열고 같은 입력을 차례로 보내, 턴마다 응답 · 지나간 노드가 기대와 같은지 본다.
// 서버(설계 서비스)는 저장만 한다 — 견주는 일은 여기서 한다.
import { api } from './api';
import { draftFlows, type PreviewInput, type PreviewView, type ViewMessage } from './preview';
import { curBot, emit, toast } from './store';
import type { Bot } from './types';

export const REG_LIMITS = { tests: 100, steps: 50, name: 80 } as const;

export interface RegExpect { say: string[]; nodes: string[] }
export interface RegStep { input: PreviewInput | null; expect: RegExpect }
export interface RegStart { vars: Record<string, string>; caller: string; customerId: string; startCode: string }
export interface RegTest { id: number; name: string; start: RegStart; steps: RegStep[]; updated: string }

/** 턴 하나의 결과 — 기대와 받은 것 */
export interface RegTurnResult { ok: boolean; sayOk: boolean; nodesOk: boolean; expect: RegExpect; got: RegExpect }
export interface RegResult { ok: boolean; turns: RegTurnResult[]; error: string; ranAt: string }

/** 메시지 하나를 견줄 글 한 줄로 — 봇 말은 글 그대로, 안내 · 폼 · 목록 · 웹 · 차트는 종류와 제목 */
export function messageLine(m: ViewMessage): string | null {
  switch (m.type) {
    case 'user': return null;
    case 'bot': return m.text;
    case 'notice': return `[안내] ${m.text}`;
    default: return `[${m.type}] ${(m as { title?: string }).title ?? ''}`.trim();
  }
}
/** 응답에서 seen 번째 뒤로 새로 나온 것 — 기대값 한 벌 */
export function expectOf(v: PreviewView, seen: number): RegExpect {
  return {
    say: v.messages.filter((m) => m.index >= seen).map(messageLine).filter((x): x is string => x !== null),
    nodes: (v.turn?.path ?? []).map((p) => p.node),
  };
}
const nextSeen = (v: PreviewView) => v.messages.reduce((n, m) => Math.max(n, m.index + 1), 0);
const same = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

/** 견주기 — 응답 글과 지나간 노드가 차례까지 같아야 통과 */
export function compareTurn(expect: RegExpect, got: RegExpect): RegTurnResult {
  const sayOk = same(expect.say, got.say), nodesOk = same(expect.nodes, got.nodes);
  return { ok: sayOk && nodesOk, sayOk, nodesOk, expect, got };
}

/* ── 기록 — 봇 테스트(botTest.ts)가 대화를 열 때 · 응답을 받을 때 부른다 ── */
export const REC = { start: null as RegStart | null, steps: [] as RegStep[], seen: 0 };
export function recordStart(start: RegStart, v: PreviewView) {
  REC.start = start; REC.steps = [{ input: null, expect: expectOf(v, 0) }]; REC.seen = nextSeen(v);
}
export function recordTurn(input: PreviewInput, v: PreviewView) {
  if (!REC.start) return;
  REC.steps.push({ input, expect: expectOf(v, REC.seen) });
  REC.seen = nextSeen(v);
}
export function recordReset() { REC.start = null; REC.steps = []; REC.seen = 0; }

/* ── 저장한 시험 · 결과 ── */
export const REG = {
  botId: '',
  list: [] as RegTest[],
  loading: false,
  error: '',
  results: {} as Record<number, RegResult>,
  running: null as number | null,
  /** 실패를 펼쳐 본 시험 */
  open: null as number | null,
  saveName: '',
  saving: false,
};
const message = (e: unknown) => (e instanceof Error ? e.message : '대화 실행 서비스에 닿지 못했습니다.');

export async function loadRegressions(force = false) {
  const bot = curBot();
  if (!bot || (!force && REG.botId === bot.id && (REG.list.length || REG.loading))) return;
  if (REG.botId !== bot.id) Object.assign(REG, { list: [], results: {}, open: null });
  REG.botId = bot.id; REG.loading = true; REG.error = ''; emit();
  try { REG.list = await api.regressions(bot.id); } catch (e) { REG.error = message(e); }
  REG.loading = false; emit();
}

/** 지금 봇 테스트 대화를 시험으로 저장 */
export async function saveRecorded(name: string) {
  const bot = curBot();
  if (!bot || !REC.start || REG.saving) return;
  REG.saving = true; emit();
  try {
    const saved = await api.saveRegression(bot.id, { name: name.trim() || `시험 ${REG.list.length + 1}`, start: REC.start, steps: REC.steps });
    if (REG.botId === bot.id) REG.list.push(saved);
    REG.saveName = '';
    toast(`「${saved.name}」 시험을 저장했습니다(${saved.steps.length}턴). 테스트 · 배포에서 한꺼번에 다시 돌릴 수 있습니다.`);
  } catch (e) { toast('시험을 저장하지 못했습니다: ' + message(e)); }
  REG.saving = false; emit();
}

export async function deleteRegression(id: number) {
  const bot = curBot();
  if (!bot) return;
  try {
    await api.deleteRegression(bot.id, id);
    REG.list = REG.list.filter((t) => t.id !== id); delete REG.results[id];
  } catch (e) { toast('지우지 못했습니다: ' + message(e)); }
  emit();
}

/** 지금 결과를 기대값으로 — 바뀐 것이 의도한 것일 때 */
export async function acceptResult(id: number) {
  const bot = curBot(), t = REG.list.find((x) => x.id === id), r = REG.results[id];
  if (!bot || !t || !r || r.turns.length !== t.steps.length) return;
  const steps = t.steps.map((s, i) => ({ input: s.input, expect: r.turns[i].got }));
  try {
    const saved = await api.updateRegression(bot.id, id, { start: t.start, steps });
    REG.list = REG.list.map((x) => (x.id === id ? saved : x));
    REG.results[id] = { ...r, ok: true, turns: r.turns.map((x) => ({ ...x, ok: true, sayOk: true, nodesOk: true, expect: x.got })) };
    toast(`「${t.name}」의 기대값을 지금 결과로 바꿨습니다.`);
  } catch (e) { toast('바꾸지 못했습니다: ' + message(e)); }
  emit();
}

/** 시험 하나를 지금 초안으로 다시 돌린다 */
export async function runRegression(bot: Bot, t: RegTest): Promise<RegResult> {
  const turns: RegTurnResult[] = [];
  const ranAt = new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
  let sid: string | null = null;
  try {
    // 예전에 빈 묶음이 []로 저장된 시험도 돌게 — 미리보기는 vars 를 이름과 값의 묶음으로만 받는다
    const vars = t.start.vars && !Array.isArray(t.start.vars) ? t.start.vars : {};
    const started = await api.previewStart(bot.id, { flows: draftFlows(bot), from: null, toolResults: {}, ...t.start, vars });
    sid = started.sessionId;
    let seen = nextSeen(started);
    turns.push(compareTurn(t.steps[0].expect, expectOf(started, 0)));
    for (const step of t.steps.slice(1)) {
      if (!step.input) break;
      const v = await api.previewInput(bot.id, sid, { input: step.input, toolResults: {} });
      turns.push(compareTurn(step.expect, expectOf(v, seen)));
      seen = nextSeen(v);
    }
    return { ok: turns.length === t.steps.length && turns.every((x) => x.ok), turns, error: '', ranAt };
  } catch (e) {
    return { ok: false, turns, error: `${turns.length + 1}번째 턴에서 멈춤: ${message(e)}`, ranAt };
  } finally {
    if (sid) void api.previewEnd(bot.id, sid).catch(() => undefined);
  }
}

/** 하나 또는 모두 — 차례로 돌린다(미리보기 대화를 한꺼번에 많이 열지 않게) */
export async function runRegressions(ids?: number[]) {
  const bot = curBot();
  if (!bot || REG.running !== null) return;
  const targets = REG.list.filter((t) => !ids || ids.includes(t.id));
  for (const t of targets) {
    REG.running = t.id; emit();
    REG.results[t.id] = await runRegression(bot, t);
    if (!REG.results[t.id].ok && REG.open === null) REG.open = t.id;
  }
  REG.running = null; emit();
}

/** 모두 돌린 결과 요약 — 돌린 것만 센다 */
export function regSummary(): { ran: number; passed: number } {
  const rs = REG.list.map((t) => REG.results[t.id]).filter(Boolean);
  return { ran: rs.length, passed: rs.filter((r) => r.ok).length };
}
