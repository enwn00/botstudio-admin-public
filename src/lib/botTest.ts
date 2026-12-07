// 봇 테스트 모드(4-F B) — 흐름 지도 · 편집기 위 막대에서 봇 전체를 시작 인사부터 대화해 보고, 턴마다 분석 · 변수를 본다.
// 대화는 편집 중 초안으로 돈다(미리보기 API). 편집기 오른쪽 「테스트」 탭(흐름 하나)과는 따로다(B17).
import { api } from './api';
import { createQueue } from '@/components/form/remote';
import { draftFlows, onTestTurn, type TestContext, type TestSession, type TestTurn } from './preview';
import { recordReset, recordStart, recordTurn } from './regression';
import { S, curBot, emit } from './store';

/** 위쪽 막대의 테스트 입력값 — 발신 번호 · 고객 식별값 · 시작 코드, 그리고 시작 변수(이름=값 한 줄씩) */
export const BT_INPUT = { caller: '', customerId: '', startCode: '', vars: '' };
export const BT_LIMITS = { input: 100, vars: 30, varName: 40, varValue: 500 } as const;

/** 시작 변수 글 → 이름 · 값. 틀린 줄은 문장으로(B15: sys_ 이름은 시스템 값이라 막는다) */
export function parseStartVars(text: string): { vars: Record<string, string>; errors: string[] } {
  const vars: Record<string, string> = {}, errors: string[] = [];
  text.split('\n').map((l) => l.trim()).filter(Boolean).forEach((line) => {
    const at = line.indexOf('=');
    const name = (at < 0 ? line : line.slice(0, at)).trim(), value = at < 0 ? '' : line.slice(at + 1).trim();
    if (name.startsWith('sys_')) errors.push(`시작 변수 「${name}」: sys_ 로 시작하는 이름은 시스템 값이라 넣을 수 없습니다.`);
    else if (!/^[a-z][a-z0-9_]{0,39}$/.test(name)) errors.push(`시작 변수 「${name}」: 영문 소문자로 시작하고 40자까지(소문자 · 숫자 · _)만 됩니다.`);
    else if (value.length > BT_LIMITS.varValue) errors.push(`시작 변수 「${name}」: 값은 ${BT_LIMITS.varValue}자까지입니다.`);
    else vars[name] = value;
  });
  if (Object.keys(vars).length > BT_LIMITS.vars) errors.push(`시작 변수는 ${BT_LIMITS.vars}개까지입니다.`);
  return { vars, errors };
}

/** 테스트 입력값 검사 — 틀린 것이 있으면 대화를 열지 않는다 */
export function inputErrors(inp: typeof BT_INPUT): string[] {
  const out = parseStartVars(inp.vars).errors;
  ([['caller', '발신 번호'], ['customerId', '고객 식별값'], ['startCode', '시작 코드']] as const).forEach(([k, label]) => {
    const v = inp[k].trim();
    if (v.length > BT_LIMITS.input) out.push(`${label}: ${BT_LIMITS.input}자까지입니다.`);
    if (v.startsWith('sys_')) out.push(`${label}: sys_ 로 시작하는 값은 넣을 수 없습니다.`);
  });
  return out;
}

/** 봇 테스트 한 벌 — 대화(TestSession) + 턴 기록 · 지나간 흐름 · 컨텍스트 */
export interface BotTest {
  open: boolean;
  t: TestSession | null;
  turns: TestTurn[];
  flowsSeen: string[];
  context: TestContext | null;
  /** 연결 전 · 오류 — 컨텍스트 창 상태 문구(B13) */
  error: string;
  inputErrors: string[];
  logOpen: boolean;
  ctxOpen: boolean;
  /** 흐름 지도에서 열었는가(B16 불 켜기) */
  fromMap: boolean;
}
export const BT: BotTest = { open: false, t: null, turns: [], flowsSeen: [], context: null, error: '', inputErrors: [], logOpen: false, ctxOpen: false, fromMap: false };

/** 응답 하나를 기록에 더한다 — 지나간 흐름은 처음 지난 차례대로 */
export function noteTurn(b: Pick<BotTest, 'turns' | 'flowsSeen' | 'context'>, v: { turn?: TestTurn; context?: TestContext }) {
  if (v.turn) {
    b.turns.push(v.turn);
    v.turn.flows.forEach((f) => { if (!b.flowsSeen.includes(f)) b.flowsSeen.push(f); });
  }
  if (v.context) b.context = v.context;
}

/** 열기 · 새로고침(B2 · B5) — 입력값을 그때마다 다시 읽고, 앞 대화는 끊고 새 대화를 연다 */
export async function startBotTest(fromMap = BT.fromMap) {
  const errs = inputErrors(BT_INPUT);
  BT.inputErrors = errs;
  if (errs.length) { emit(); return; }
  const old = BT.t;
  if (old?.id) void api.previewEnd(old.botId, old.id).catch(() => undefined);
  const t: TestSession = { botId: S.botId, id: null, view: null, busy: true, error: '', drafts: {}, codes: {}, queue: createQueue() };
  // B14: 리셋하면 기록 · 컨텍스트를 비운다
  Object.assign(BT, { open: true, t, turns: [], flowsSeen: [], context: null, error: '', fromMap });
  emit();
  const { vars } = parseStartVars(BT_INPUT.vars);
  // JSON 몸통으로 넘겨 따로 URL 인코딩하지 않는다(서버가 글 그대로 받는다)
  const start = { vars, caller: BT_INPUT.caller.trim(), customerId: BT_INPUT.customerId.trim(), startCode: BT_INPUT.startCode.trim() };
  recordReset();
  try {
    const started = await api.previewStart(t.botId, { flows: draftFlows(curBot()), from: null, toolResults: {}, ...start });
    if (BT.t !== t) return;
    t.id = started.sessionId; t.view = started;
    noteTurn(BT, started);
    // 회귀 시험으로 저장할 수 있게 입력 · 응답을 기록한다(regression.ts)
    recordStart(start, started);
  } catch (e) {
    if (BT.t === t) { t.error = BT.error = e instanceof Error ? e.message : '대화 실행 서비스에 닿지 못했습니다.'; }
  } finally {
    if (BT.t === t) { t.busy = false; emit(); }
  }
}

// 입력은 테스트 탭과 같은 길(chat.* → sendTest)로 보내고, 응답이 오면 여기서 기록 · 컨텍스트를 갱신한다(B11)
onTestTurn((t, v, input) => {
  if (t !== BT.t) return false;
  if (v) { BT.error = ''; noteTurn(BT, v); if (input) recordTurn(input, v); } else BT.error = t.error || '대화 실행 서비스에 닿지 못했습니다.';
  return true;
});

/** 닫기(B6) — 서버에 끊기를 알리고 로그 · 컨텍스트 창도 함께 닫는다 */
export function closeBotTest() {
  const t = BT.t;
  if (t?.id) void api.previewEnd(t.botId, t.id).catch(() => undefined);
  Object.assign(BT, { open: false, t: null, turns: [], flowsSeen: [], context: null, error: '', logOpen: false, ctxOpen: false });
  emit();
}

/** 테스트 창 입력란을 열지 — 세션만 있으면 연다. 끝(end) 노드를 지나도 고객 화면처럼 열어 두고, 다음 말은 엔진이 이어 받는다 */
export const canType = (t: { id?: string | null; view?: { ended?: boolean } | null } | null | undefined): boolean => !!t?.id;
/** 끝 노드를 지난 뒤 대화 아래 안내 */
export const ENDED_LINE = '대화가 끝났습니다. 이어서 말하면 다시 받고, ↻ 는 새 대화를 엽니다.';
