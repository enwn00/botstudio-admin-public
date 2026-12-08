// 대화 기록 — 고객과 실제로 나눈 대화. 대화는 대화 실행 서비스가 갖고 있고, 설계 서비스(/api/v1/bots/{봇}/conversations)가 읽어다 준다.
// 아래 모양은 botstudio-runtime/src/conversation.ts 의 SessionSummary · SessionOutcome 과 같다.
import { api } from './api';
import type { ViewMessage } from './preview';
import { S, emit } from './store';

/**
 * 대화가 어떻게 끝났는지. waiting 은 입력 폼 · 목록 · 보기에서 고객의 답을 기다리는 채로 멈춘 것,
 * done 은 시나리오를 끝까지 마친 것, handoff 는 상담사 연결, doc 은 문서로 답함, answered 는 간편 답변,
 * missed 는 못 알아들음, stopped 는 그만두는 말로 단계를 멈춘 채 끝난 것, limited 는 비용 상한 안내로 끝난 것이다.
 */
export type ConversationOutcome = 'waiting' | 'done' | 'handoff' | 'doc' | 'answered' | 'missed' | 'stopped' | 'limited';

export interface ConversationSummary {
  id: string;
  release: number;
  startedAt: string;
  updatedAt: string;
  channel: string;
  /** 고객이 입력한 횟수 */
  turns: number;
  firstText: string;
  /** 지나간 흐름의 이름 */
  path: string[];
  outcome: ConversationOutcome;
}

export interface ConversationDetail {
  botId: string;
  summary: ConversationSummary;
  messages: ViewMessage[];
  trace: { kind: string; text: string }[];
}

/** 최근 며칠의 대화를 모아 본 것 — botstudio-runtime 의 SessionStats */
export interface ConversationStats {
  days: number;
  total: number;
  byOutcome: Record<ConversationOutcome, number>;
  /** 못 알아들은 말(가려서, 많이 나온 순) */
  missed: { text: string; count: number; lastAt: string }[];
  /** 대화가 너무 많아 최근 것만 센 경우 */
  truncated: boolean;
}

/** 결과 칩 — [색, 말] */
export const OUTCOME_LABEL: Record<ConversationOutcome, [string, string]> = {
  done: ['ok', '시나리오 완료'],
  doc: ['info', '문서로 답함'],
  answered: ['info', '간편 답변'],
  waiting: ['warn', '입력 중 멈춤'],
  missed: ['warn', '못 알아들음'],
  stopped: ['warn', '그만둠'],
  limited: ['warn', '상한 안내'],
  handoff: ['err', '상담사 연결'],
};

export const CONV = {
  /** 봇마다 받은 목록(아직 받지 않았으면 없음) */
  list: {} as Record<string, ConversationSummary[] | undefined>,
  loading: '' as string,
  error: '',
  /** 서버가 보여 주지 않겠다고 한 까닭(읽기 전용 데모). 있으면 목록 대신 이 문장을 보인다 */
  hidden: '',
  /** 열어 본 대화 */
  open: '' as string,
  detail: null as ConversationDetail | null,
  detailLoading: false,
  detailError: '',
  /** 봇마다 받은 통계(아직 받지 않았으면 없음, 받지 못했으면 null) */
  stats: {} as Record<string, ConversationStats | null | undefined>,
  statsLoading: '' as string,
};

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
const statusOf = (e: unknown) => (typeof e === 'object' && e !== null && 'status' in e ? Number((e as { status: unknown }).status) : 0);

/** 지금 봇의 대화 목록. 처음 보면 받아 온다(그동안 undefined) */
export function conversations(botId = S.botId): ConversationSummary[] | undefined {
  if (!CONV.list[botId] && CONV.loading !== botId && !CONV.error && !CONV.hidden) {
    // 화면을 그리는 도중에 불리므로, 상태를 알리는 일(emit)은 그리기가 끝난 뒤로 미룬다 — 그리는 중에 다른 부품의 상태를 바꾸면 React 가 경고한다
    CONV.loading = botId;
    queueMicrotask(() => void loadConversations(botId));
  }
  return CONV.list[botId];
}

/** 지금 봇의 최근 7일 통계. 처음 보면 받아 온다(그동안 undefined). 받지 못했으면(읽기 전용 데모 · 실행 서비스가 꺼짐) null */
export function conversationStats(botId = S.botId): ConversationStats | null | undefined {
  if (CONV.stats[botId] === undefined && CONV.statsLoading !== botId) {
    CONV.statsLoading = botId;
    queueMicrotask(() => void loadConversationStats(botId));
  }
  return CONV.stats[botId];
}

export async function loadConversationStats(botId = S.botId) {
  CONV.statsLoading = botId;
  try { CONV.stats[botId] = await api.conversationStats(botId, 7); } catch { CONV.stats[botId] = null; }
  CONV.statsLoading = '';
  emit();
}

export async function loadConversations(botId = S.botId) {
  void loadConversationStats(botId);
  CONV.loading = botId; CONV.error = ''; CONV.hidden = ''; emit();
  try {
    CONV.list[botId] = (await api.conversations(botId, 50)).sessions;
    // 열어 둔 대화가 목록에서 사라졌으면(정리됨) 닫는다
    if (CONV.open && !CONV.list[botId]!.some((c) => c.id === CONV.open)) { CONV.open = ''; CONV.detail = null; }
  } catch (e) {
    if (statusOf(e) === 403) CONV.hidden = message(e); else CONV.error = message(e);
    CONV.list[botId] = CONV.list[botId] ?? [];
  }
  CONV.loading = '';
  emit();
}

export async function openConversation(id: string, botId = S.botId) {
  CONV.open = id; CONV.detail = null; CONV.detailError = ''; CONV.detailLoading = true; emit();
  try {
    const detail = await api.conversation(botId, id);
    if (CONV.open === id) CONV.detail = detail; // 그사이 다른 대화를 열었으면 버린다
  } catch (e) {
    if (CONV.open === id) CONV.detailError = message(e);
  }
  if (CONV.open === id) CONV.detailLoading = false;
  emit();
}

/** 「11/27 19:46」 꼴(보는 사람의 시간대). 시각이 없으면 빈 값 */
export function shortTime(isoText: string): string {
  if (!isoText) return '';
  const d = new Date(isoText);
  if (Number.isNaN(d.getTime())) return '';
  const two = (n: number) => String(n).padStart(2, '0');
  return `${d.getMonth() + 1}/${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`;
}
