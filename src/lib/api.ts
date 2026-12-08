// Laravel API(/api/v1) 호출. 브라우저는 Next 와 같은 출처로 부르고, next.config.ts rewrites 가 nginx → Laravel 로 넘긴다.
import { noteServedBy } from './backend';
import { clone } from './util';
import { normalizeGraph } from './graph';
import type { BotStats } from './stats';
import type { ConversationDetail, ConversationStats, ConversationSummary } from './conversations';
import type { KnowledgeChunk, KnowledgeDoc, ProbeResult } from './knowledge';
import type { AiBuilderStatus, AiMode } from './aiKeys';
import type { AbMaterial, AbRun, AbRunSummary, AbStarted } from './aiBuilder';
import type { ClassifyResult, PreviewInput, PreviewView, ViewMessage } from './preview';
import type { BotSettings } from './settings';
import { customerNameToSave } from './customerName';
import type { RegStart, RegStep, RegTest } from './regression';
import type { Bot, ContextDef, Flow, FlowKind, GNode, Graph, PublishHistory } from './types';

/** [시험 호출] 결과 — choices 는 앞 10개, count 는 꺼낸 보기 전체 수, why 는 오류 까닭(관리자용), cut 은 응답이 상한을 넘어 잘렸는지 */
/** 주소 찾기 시험 호출(/preview/address) — 응답 보기 칸은 OptionsProbe 와 같다 */
export interface AddressProbe {
  state: 'ok' | 'empty' | 'error' | 'wait'; count: number; rows?: { road: string; zip: string; sub: string }[]; text?: string; why?: string;
  status?: number; body?: unknown; bodyCut?: true;
}
/** 도구 시험 호출(/preview/tool) — status · body · bodyCut 은 출처 시험 호출과 같은 응답 보기(8KB, 가린 값). 부르지 못했으면 why */
export interface ToolProbe { result: string; vars: Record<string, unknown>; why?: string; status?: number; body?: unknown; bodyCut?: boolean }
export interface OptionsProbe {
  state: 'ok' | 'empty' | 'error' | 'wait'; count: number; choices: { value: string; label: string; keep?: Record<string, string> }[]; text?: string; why?: string; cut?: boolean;
  /** 받은 응답 본문(서버가 가린 값, 8KB 까지) — 호출 자체가 실패하면 없음 */
  body?: unknown;
  /** 8KB 에 맞추느라 뒤를 덜어 냈을 때 */
  bodyCut?: true;
  /** 받은 HTTP 상태 */
  status?: number;
}

const BASE = '/api/v1';

export interface ApiFlow { id: string; name: string; customerName?: string | null; kind: FlowKind; active: boolean; archived?: boolean; graph: Graph; live: { ver: number; graph: Graph; at: string; customerName?: string | null } | null; updated: string; rev?: string }
/** 릴리스(공개 스냅샷)가 대화 실행 서비스에 반영됐는지 — number 는 마지막 릴리스, pending 은 아직 못 보낸 수 */
export interface ReleaseStatus { number: number | null; deliveredAt: string; pending: number; error: string }
/** nluRev · contextsRev 는 인텐트 · 엔터티와 변수 목록의 판(저장할 때 nluBaseRev · contextsBaseRev 로 돌려보낸다) */
export interface ApiBot extends Omit<Bot, 'flows' | 'evalRun'> { flows: ApiFlow[]; settings: BotSettings; settingsRev?: string; nluRev?: string; contextsRev?: string }

/** 로그인한 관리자 */
export interface AdminUser { name: string; email: string }

/**
 * 쿠키 문자열에서 요청 위조 방지 토큰(XSRF-TOKEN)을 꺼낸다. 없으면 빈 값.
 * 서버는 같은 출처에서 온 요청(브라우저가 알려 주는 Sec-Fetch-Site)이면 받지만, 그 표시가 없는 브라우저에서는 이 토큰을 본다.
 */
export function xsrfTokenFrom(cookie: string): string {
  const found = cookie.split(';').map((part) => part.trim()).find((part) => part.startsWith('XSRF-TOKEN='));
  if (!found) return '';
  try { return decodeURIComponent(found.slice('XSRF-TOKEN='.length)); } catch { return ''; }
}

/** 서버 내부 원문(SQL · 예외 · 접속 정보)으로 보이는 표시 — 화면에 그대로 내지 않는다 */
const RAW_SERVER = /SQLSTATE|Exception|Stack trace|\bselect\s+\*|\binsert\s+into\b|\bupdate\s+`|Host:|PDO|Illuminate\\|vendor\/|\.php\b/i;
export const SERVER_TROUBLE = '서버에 잠시 문제가 있어 처리하지 못했습니다. 잠시 뒤 다시 해 주세요.';
/** 서버가 준 오류 문장을 화면에 낼 문장으로 — 개발 설정에서 붙는 예외 원문(SQLSTATE · 세션 id 등)은 일반 문장으로 바꾼다 */
export function plainServerError(text: string, debug = false): string {
  return debug || RAW_SERVER.test(text) ? SERVER_TROUBLE : text;
}

let onUnauthorized: () => void = () => {};
/** 로그인이 풀렸을 때(401) 부를 것을 정한다 — 화면이 로그인 화면으로 돌아가게 */
export const setUnauthorizedHandler = (handler: () => void) => { onUnauthorized = handler; };

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  // 파일을 올릴 때는 FormData 를 그대로 보낸다(Content-Type 은 브라우저가 경계값과 함께 붙인다)
  const isForm = body instanceof FormData;
  const headers: Record<string, string> = isForm ? { Accept: 'application/json' } : { 'Content-Type': 'application/json', Accept: 'application/json' };
  // 바꾸는 요청에는 요청 위조 방지 토큰을 싣는다
  const token = method === 'GET' || typeof document === 'undefined' ? '' : xsrfTokenFrom(document.cookie);
  if (token) headers['X-XSRF-TOKEN'] = token;
  const res = await fetch(BASE + path, {
    method,
    headers,
    body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
    cache: 'no-store',
  });
  noteServedBy(res); // 레거시 이관 구성이면 어느 판이 답했는지 남긴다(그 밖에서는 아무것도 안 한다)
  const json = await res.json().catch(() => ({}));
  // 로그인이 풀렸으면(세션이 끝났거나 다른 창에서 로그아웃) 화면을 로그인으로 돌린다. 로그인 요청 자체의 실패는 여기 오지 않는다(422)
  if (res.status === 401) onUnauthorized();
  if (!res.ok) {
    const errors = json?.errors ? Object.values(json.errors as Record<string, string[]>).flat() : [];
    // 상태 코드를 붙여 던진다 — 부르는 쪽이 「키가 없어 쓸 수 없음(503)」 같은 경우를 가를 수 있게
    const text = errors.length ? errors.join(' / ') : json?.message || `요청 실패(${res.status})`;
    throw Object.assign(new Error(plainServerError(text, !!json?.exception)), { status: res.status });
  }
  return json.data as T;
}

/** 등록 변수 하나의 쓰임 — where 는 쓰는 곳(예: 「흐름 회의실 예약」) */
export interface ContextUsage { name: string; used: boolean; where: string[] }

/** 시나리오의 공개 판 하나(공개 판 비교 창) */
export interface FlowVersion { ver: number; at: string; memo: string; live: boolean; hasGraph: boolean }

export const api = {
  /** 지금 누구로 들어와 있는지와, 로그인이 필요한 곳인지(읽기 전용 데모는 필요 없다) */
  me: () => request<{ user: AdminUser | null; loginRequired: boolean }>('GET', '/auth/me'),
  login: (email: string, password: string) => request<{ user: AdminUser }>('POST', '/auth/login', { email, password }),
  logout: () => request<{ user: null }>('POST', '/auth/logout'),
  bots: () => request<ApiBot[]>('GET', '/bots'),
  createBot: (bot: unknown) => request<ApiBot>('POST', '/bots', bot),
  /** 봇 로고 올리기 · 지우기 — 스킨 저장과 같은 판(settingsBaseRev)으로 충돌을 막는다. 응답은 봇 전체(새 settingsRev) */
  uploadLogo: (botId: string, file: File, settingsBaseRev?: string) => { const f = new FormData(); f.append('file', file); if (settingsBaseRev) f.append('settingsBaseRev', settingsBaseRev); return request<ApiBot>('POST', `/bots/${botId}/logo`, f); },
  deleteLogo: (botId: string, settingsBaseRev?: string) => request<ApiBot>('DELETE', `/bots/${botId}/logo`, settingsBaseRev ? { settingsBaseRev } : {}),
  patchBot: (botId: string, patch: Partial<Pick<Bot, 'name' | 'desc' | 'channels' | 'intents' | 'entities' | 'contexts' | 'evals'>> & { settings?: BotSettings; settingsBaseRev?: string; nluBaseRev?: string; contextsBaseRev?: string; nlu?: { ok: number; ask: number } }) => request<ApiBot>('PATCH', `/bots/${botId}`, patch),
  release: (botId: string) => request<ReleaseStatus>('GET', `/bots/${botId}/release`),
  /** 못 보낸 릴리스를 대화 실행 서비스에 다시 보낸다 */
  deliverRelease: (botId: string) => request<ReleaseStatus>('POST', `/bots/${botId}/release/deliver`),
  /** [학습] — 지금 있는 예시 문장을 모두 추론에 쓰도록 한다 */
  trainBot: (botId: string) => request<ApiBot>('POST', `/bots/${botId}/train`),
  createFlow: (botId: string, flow: { id: string; name: string; kind: FlowKind; active: boolean; graph: Graph }) => request<ApiFlow>('POST', `/bots/${botId}/flows`, flow),
  saveFlow: (botId: string, flowId: string, patch: { name?: string; customerName?: string; active?: boolean; archived?: boolean; graph?: Graph; baseRev?: string }) => request<ApiFlow>('PUT', `/bots/${botId}/flows/${flowId}`, patch),
  /** 등록 변수마다 쓰는 곳이 있는지 — 서버는 늘 「지우지 않는 쪽」으로 판정한다(글 속 같은 낱말도 쓰는 곳으로 본다) */
  contextUsage: (botId: string) => request<ContextUsage[]>('GET', `/bots/${botId}/contexts/usage`),
  /** 쓰지 않는 변수 지우기 — 쓰는 곳이 있으면 409(message 에 까닭), 목록에 없으면 404 */
  deleteContext: (botId: string, name: string) => request<{ contexts: ContextDef[]; contextsRev?: string }>('DELETE', `/bots/${botId}/contexts/${encodeURIComponent(name)}`),
  deleteFlow: (botId: string, flowId: string) => request<{ deleted: string }>('DELETE', `/bots/${botId}/flows/${flowId}`),
  publishFlow: (botId: string, flowId: string, body: { graph: Graph; memo: string }) => request<{ flow: ApiFlow; publish: PublishHistory }>('POST', `/bots/${botId}/flows/${flowId}/publish`, body),
  /** 공개 판 — 새 판부터. hasGraph 가 false 면(판을 남기기 전에 공개) 견주거나 되돌리지 못한다 */
  flowVersions: (botId: string, flowId: string) => request<FlowVersion[]>('GET', `/bots/${botId}/flows/${flowId}/versions`),
  flowVersion: (botId: string, flowId: string, ver: number) => request<{ ver: number; graph: Graph; customerName?: string | null }>('GET', `/bots/${botId}/flows/${flowId}/versions/${ver}`),
  /** 이전 판을 초안으로 — 운영 버전은 그대로, 다시 공개해야 나간다 */
  restoreFlowVersion: (botId: string, flowId: string, ver: number) => request<ApiFlow>('POST', `/bots/${botId}/flows/${flowId}/versions/${ver}/restore`),
  /** 대화 단위 회귀 시험 — 봇 테스트에서 저장한 대화(견주는 일은 화면이 미리보기로 한다) */
  regressions: (botId: string) => request<RegTest[]>('GET', `/bots/${botId}/regressions`),
  saveRegression: (botId: string, body: { name: string; start: RegStart; steps: RegStep[] }) => request<RegTest>('POST', `/bots/${botId}/regressions`, body),
  updateRegression: (botId: string, id: number, body: { name?: string; start?: RegStart; steps?: RegStep[] }) => request<RegTest>('PUT', `/bots/${botId}/regressions/${id}`, body),
  deleteRegression: (botId: string, id: number) => request<{ deleted: number }>('DELETE', `/bots/${botId}/regressions/${id}`),
  /** 되돌리면 다시 넣을 예시 봇(now 는 지금 이름 · 지웠으면 null)과 그대로 남는 봇 */
  resetPlan: () => request<{ examples: { id: string; name: string; now: string | null }[]; kept: { id: string; name: string }[] }>('GET', '/demo/reset'),
  resetDemo: () => request<{ reset: string[]; kept: number }>('POST', '/demo/reset'),
  /** 테스트 대화 시작 — 초안 흐름을 대화 실행 서비스의 엔진으로 돌린다(공개 · 릴리스와 상관없다) */
  previewStart: (botId: string, body: { flows: PreviewFlow[]; from: string | null; toolResults: Record<string, string>; vars?: Record<string, string>; caller?: string; customerId?: string; startCode?: string }) => request<PreviewView & { sessionId: string }>('POST', `/bots/${botId}/preview/sessions`, body),
  /** 봇 테스트 대화 끊기 — 이미 없어도 204 */
  previewEnd: (botId: string, sessionId: string) => request<unknown>('DELETE', `/bots/${botId}/preview/sessions/${sessionId}`),
  previewInput: (botId: string, sessionId: string, body: { input: PreviewInput; toolResults: Record<string, string> }) => request<PreviewView>('POST', `/bots/${botId}/preview/sessions/${sessionId}/input`, body),
  /** 노드 하나의 미리보기(목록 설정 창) — 저장하기 전의 설정과 시험 값으로 고객에게 보일 메시지와 나간 출구 */
  previewNode: (botId: string, body: { flows: PreviewFlow[]; node: Pick<GNode, 'id' | 'type' | 'title' | 'cfg'>; vars: Record<string, unknown> }) => request<{ messages: ViewMessage[]; port: string | null; trace: { kind: string; text: string }[] }>('POST', `/bots/${botId}/preview/node`, body),
  /** 등록 도구 시험 호출 — 저장된 봇 설정의 도구를 시험 값으로 부른다 */
  previewTool: (botId: string, body: { tool: string; inputs: Record<string, string> }) => request<ToolProbe>('POST', `/bots/${botId}/preview/tool`, body),
  /** 입력 폼 API 항목의 [시험 호출] — 항목 설정 · 그 폼의 항목들 · 도구 입력마다 시험 값. 저장 · 횟수 셈 없음(실행 서비스 /preview/options) */
  previewAddress: (botId: string, body: { field: Record<string, unknown>; query: string }) => request<AddressProbe>('POST', `/bots/${botId}/preview/address`, body),
  previewOptions: (botId: string, body: { field: Record<string, unknown>; fields: Record<string, unknown>[]; inputs: Record<string, string> }) => request<OptionsProbe>('POST', `/bots/${botId}/preview/options`, body),
  /** 말로 만들기 — 언어 모델이 만들고 서버의 공개 검사로 본 초안 그래프(저장하지 않음) */
  aiDraft: (botId: string, body: { prompt: string; tools: unknown[] }) => request<{ name: string; intent: string; graph: Graph; log: [string, string][]; model: string }>('POST', `/bots/${botId}/ai/draft`, body),
  /** 지식 문서 — 초안을 고치고 [공개]하면 조각으로 나뉘어 릴리스에 실린다 */
  aiBuilderSettings: () => request<AiBuilderStatus>('GET', '/ai-builder/settings'),
  saveAiBuilderSettings: (patch: { key?: string; mode?: AiMode }) => request<AiBuilderStatus>('PUT', '/ai-builder/settings', patch),
  deleteAiBuilderKey: () => request<AiBuilderStatus>('DELETE', '/ai-builder/key'),
  /** AI 봇 만들기 대화 창(AIB-D) — 자료 넣기 · 실행 시작 · 진행 보기 · 확인 · 이어 말하기 · 멈추기 · 최근 실행 */
  abMaterialFile: (botId: string, file: File) => { const f = new FormData(); f.append('file', file); return request<AbMaterial>('POST', `/bots/${botId}/ai-builder/materials`, f); },
  abMaterial: (botId: string, m: { type: 'url'; url: string } | { type: 'text'; title: string; body: string }) => request<AbMaterial>('POST', `/bots/${botId}/ai-builder/materials`, m),
  abStart: (botId: string, prompt: string, materials: string[]) => request<AbStarted>('POST', `/bots/${botId}/ai-builder/runs`, materials.length ? { prompt, materials } : { prompt }),
  abRun: (botId: string, id: string, after?: number) => request<AbRun>('GET', `/bots/${botId}/ai-builder/runs/${id}${after ? `?after=${after}` : ''}`),
  abConfirm: (botId: string, id: string) => request<AbRun>('POST', `/bots/${botId}/ai-builder/runs/${id}/confirm`),
  abMessage: (botId: string, id: string, text: string, materials: string[]) => request<AbRun>('POST', `/bots/${botId}/ai-builder/runs/${id}/messages`, materials.length ? { text, materials } : { text }),
  abStop: (botId: string, id: string) => request<{ stopping: boolean }>('POST', `/bots/${botId}/ai-builder/runs/${id}/stop`),
  abRuns: (botId: string) => request<AbRunSummary[]>('GET', `/bots/${botId}/ai-builder/runs`),
  knowledge: (botId: string) => request<KnowledgeDoc[]>('GET', `/bots/${botId}/knowledge`),
  createKnowledge: (botId: string, doc: { title: string; body: string }) => request<KnowledgeDoc>('POST', `/bots/${botId}/knowledge`, doc),
  uploadKnowledge: (botId: string, file: File) => { const form = new FormData(); form.append('file', file); return request<KnowledgeDoc>('POST', `/bots/${botId}/knowledge/upload`, form); },
  importKnowledgeUrl: (botId: string, url: string) => request<KnowledgeDoc>('POST', `/bots/${botId}/knowledge/url`, { url }),
  refetchKnowledge: (botId: string, docId: string) => request<KnowledgeDoc>('POST', `/bots/${botId}/knowledge/${docId}/refetch`),
  saveKnowledge: (botId: string, docId: string, patch: { title?: string; body?: string; baseRev?: string }) => request<KnowledgeDoc>('PUT', `/bots/${botId}/knowledge/${docId}`, patch),
  publishKnowledge: (botId: string, docId: string) => request<KnowledgeDoc>('POST', `/bots/${botId}/knowledge/${docId}/publish`),
  deleteKnowledge: (botId: string, docId: string) => request<{ deleted: string }>('DELETE', `/bots/${botId}/knowledge/${docId}`),
  knowledgeChunks: (botId: string, docId: string) => request<KnowledgeChunk[]>('GET', `/bots/${botId}/knowledge/${docId}/chunks`),
  /** 검색 시험 — 고객 대화와 같은 순서로 찾고 답하되, 찾은 조각과 점수를 함께 받는다(초안 문서 포함) */
  probeKnowledge: (botId: string, body: { query: string; minScore?: number }) => request<ProbeResult>('POST', `/bots/${botId}/preview/knowledge`, body),
  /** 대화 기록 — 고객과 실제로 나눈 대화(대화 실행 서비스가 가진 것). 읽기 전용 데모에서는 403 */
  conversations: (botId: string, limit = 50) => request<{ botId: string; sessions: ConversationSummary[] }>('GET', `/bots/${botId}/conversations?limit=${limit}`),
  conversation: (botId: string, sessionId: string) => request<ConversationDetail>('GET', `/bots/${botId}/conversations/${sessionId}`),
  /** 최근 며칠의 대화를 결과별로 센 것과 못 알아들은 말 */
  conversationStats: (botId: string, days = 7) => request<ConversationStats>('GET', `/bots/${botId}/conversations/stats?days=${days}`),
  /** 통계(4-ST) — 고른 기간(한국 시간, 1~90일)의 결과별 수 · 날짜별 · 시나리오별. 틀린 기간 422, 데모 403, 실행 서비스 없음 503 */
  botStats: (botId: string, from: string, to: string) => request<BotStats>('GET', `/bots/${botId}/stats?from=${from}&to=${to}`),
  /** 문장들을 어디로 보낼지 — 대화를 만들지 않고 나누기만 한다 */
  classify: (botId: string, body: { flows: PreviewFlow[]; texts: string[] }) => request<{ results: ClassifyResult[] }>('POST', `/bots/${botId}/preview/classify`, body),
};

type PreviewFlow = Pick<Flow, 'id' | 'name' | 'kind' | 'active' | 'graph'>;

/** 서버가 준 판 그래프를 화면 모양으로(빠진 칸 채우기) */
export const normalizeFlowGraph = (g: Graph): Graph => normalizeGraph(g);

export function toClientFlow(f: ApiFlow): Flow {
  const graph = normalizeGraph(f.graph);
  return { ...f, archived: !!f.archived, graph, saved: clone(graph), savedName: f.name, savedCustomerName: customerNameToSave(f.customerName), live: f.live ? { ...f.live, graph: normalizeGraph(f.live.graph) } : null, dirty: false };
}

/** 화면이 쓰는 봇 모양으로 바꾼다. 스킨 · 인트로(settings)는 봇에 넣지 않고 store 의 SETTINGS 에 따로 둔다. */
export function toClientBot(b: ApiBot): Bot {
  const bot: Bot & { settings?: BotSettings } = { ...b, flows: b.flows.map(toClientFlow), evalRun: null };
  bot.tools = b.settings?.tools ?? [];
  delete bot.settings;
  return bot;
}
