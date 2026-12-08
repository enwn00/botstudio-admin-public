// 통계(4-ST) — 봇 하나 · 고른 기간의 대화 수 · 해결 · 상담사 · 멈춤 · 못 알아들음 · 시나리오별 이탈 노드.
// 모양은 docs/팀/계약_4-ST_API_2026-12-08.md(GET /bots/{봇}/stats?from&to, { data } 로 감쌈)와 같다. 고객이 한 말은 오지 않는다.
import { api } from './api';
import { S, emit } from './store';
import type { Bot } from './types';

/** stopped(그만두는 말로 단계를 멈춘 채 끝난 대화)는 옛 응답에 없다 — 없으면 0 으로 읽는다 */
export interface StatsTotals { sessions: number; inProgress: number; done: number; doc: number; answered: number; handoff: number; waiting: number; missed: number; limited: number; stops: number; stopped?: number }
/** 분모(대화 − 진행 중)가 0 이면 null */
export interface StatsRates { solved: number | null; handoff: number | null; dropped: number | null; missed: number | null }
export interface StatsDay { date: string; sessions: number; solved: number; handoff: number; dropped: number; missed: number; other: number }
export interface StatsNode { nodeId: string; moduleId: string | null; dropped: number; stops: number }
export interface StatsFlow { flowId: string; entered: number; done: number; handoff: number; dropped: number; stops: number; nodes: StatsNode[] }
export interface BotStats {
  botId: string; from: string; to: string; idleMin: number; generatedAt: string;
  totals: StatsTotals; rates: StatsRates; daily: StatsDay[]; flows: StatsFlow[];
  /** 흐름 사건을 남기기 시작한 날 — null 이면 기간 전체에 사건이 있음 */
  flowsSince: string | null;
}

export interface Range { from: string; to: string }
export type Preset = 'today' | '7' | '30' | '90' | 'custom';
export const PRESETS: [Exclude<Preset, 'custom'>, string][] = [['today', '오늘'], ['7', '최근 7일'], ['30', '최근 30일'], ['90', '최근 90일']];
export const MAX_DAYS = 90;

const DAY = 86_400_000;
/** 한국 시간(Asia/Seoul, 서머타임 없음) 오늘 */
export const seoulToday = (now = Date.now()): string => new Date(now + 9 * 3_600_000).toISOString().slice(0, 10);
const utc = (d: string) => Date.parse(d + 'T00:00:00Z');
export const addDays = (d: string, n: number): string => new Date(utc(d) + n * DAY).toISOString().slice(0, 10);
/** 두 날 사이 날 수(양 끝 포함) */
export const spanDays = (r: Range): number => Math.round((utc(r.to) - utc(r.from)) / DAY) + 1;
const isDate = (d: string | null): d is string => !!d && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(utc(d)) && new Date(utc(d)).toISOString().startsWith(d);

/** 단추 기간 — 「최근 7일」은 오늘을 넣은 7일 */
export function presetRange(p: Exclude<Preset, 'custom'>, today = seoulToday()): Range {
  return { from: p === 'today' ? today : addDays(today, -(Number(p) - 1)), to: today };
}
/** 이 기간이 어느 단추와 같은가(아니면 custom) */
export function presetOf(r: Range, today = seoulToday()): Preset {
  return PRESETS.find(([p]) => { const x = presetRange(p, today); return x.from === r.from && x.to === r.to; })?.[0] ?? 'custom';
}
/** 고를 수 없는 기간이면 그 까닭(서버의 422 와 같은 규칙: from ≤ to, 1~90일, 미래 안 됨) */
export function rangeError(r: Range, today = seoulToday()): string {
  if (!isDate(r.from) || !isDate(r.to)) return '시작일과 끝일을 날짜로 골라 주세요.';
  if (r.to > today || r.from > today) return '오늘보다 뒤의 날짜는 고를 수 없어요.';
  if (r.from > r.to) return '시작일이 끝일보다 뒤에 있어요.';
  if (spanDays(r) > MAX_DAYS) return `기간은 ${MAX_DAYS}일까지 고를 수 있어요(지금 ${spanDays(r)}일).`;
  return '';
}
/** 화면 주소의 기간(?from=…&to=…) — 없거나 틀리면 최근 7일 */
export function rangeFromSearch(search: string, today = seoulToday()): Range {
  const q = new URLSearchParams(search);
  const r = { from: q.get('from') ?? '', to: q.get('to') ?? '' };
  return rangeError(r, today) ? presetRange('7', today) : r;
}
export const rangeSearch = (r: Range): string => `?from=${r.from}&to=${r.to}`;

/** 막대 한 개 — 기간이 31일을 넘으면 7일씩 묶는다(마지막 묶음은 짧을 수 있다) */
export interface Bar { label: string; from: string; to: string; sessions: number; solved: number; handoff: number; dropped: number; missed: number; other: number }
export const BAR_PARTS = [['solved', '해결', 'ok'], ['handoff', '상담사', 'err'], ['dropped', '멈춤', 'warn'], ['missed', '못 알아들음', 'miss'], ['other', '그 밖', 'other']] as const;
const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
export function barsOf(daily: StatsDay[]): Bar[] {
  const one = (ds: StatsDay[]): Bar => ({
    label: ds.length === 1 ? md(ds[0].date) : `${md(ds[0].date)}~${md(ds[ds.length - 1].date)}`, from: ds[0].date, to: ds[ds.length - 1].date,
    sessions: 0, solved: 0, handoff: 0, dropped: 0, missed: 0, other: 0,
    ...Object.fromEntries((['sessions', 'solved', 'handoff', 'dropped', 'missed', 'other'] as const).map((k) => [k, ds.reduce((n, d) => n + d[k], 0)])),
  });
  if (daily.length <= 31) return daily.map((d) => one([d]));
  const out: Bar[] = [];
  for (let i = 0; i < daily.length; i += 7) out.push(one(daily.slice(i, i + 7)));
  return out;
}

/** 시나리오별 표의 한 줄 — 이름은 지금 초안에서 찾는다(지운 것은 「(지운 시나리오)」) */
export interface FlowRow extends StatsFlow { name: string; gone: boolean; doneRate: number | null }
export function flowRows(s: BotStats, bot: Pick<Bot, 'flows'>): FlowRow[] {
  return s.flows.map((f) => {
    const flow = bot.flows.find((x) => x.id === f.flowId);
    return { ...f, name: flow?.name ?? '(지운 시나리오)', gone: !flow, doneRate: f.entered ? f.done / f.entered : null };
  });
}
export type FlowSort = 'name' | 'entered' | 'done' | 'handoff' | 'dropped' | 'stops';
/** 머리 칸으로 줄 세우기 — 기본은 큰 것부터(이름은 가나다 거꾸로, 숫자는 많은 순, 완료는 완료율), asc 면 뒤집음. 같으면 진입 많은 순 */
export function sortFlows(rows: FlowRow[], by: FlowSort, asc = false): FlowRow[] {
  const val = (r: FlowRow): number | string => (by === 'name' ? r.name : by === 'done' ? (r.doneRate ?? -1) : r[by]);
  return [...rows].sort((a, b) => {
    const x = val(a), y = val(b);
    const c = typeof x === 'string' ? (y as string).localeCompare(x, 'ko') : (y as number) - x;
    return (asc ? -c : c) || b.entered - a.entered;
  });
}

/** 이탈 노드 한 줄 — 모듈 안이면 「부른 흐름 › 모듈 › 노드」. 지운 노드는 누를 수 없다 */
export interface NodeRow extends StatsNode { path: string[]; type: string | null; at: { flowId: string; nodeId: string } | null; rate: number | null }
export function nodeRows(f: StatsFlow, bot: Pick<Bot, 'flows'>): NodeRow[] {
  const caller = bot.flows.find((x) => x.id === f.flowId);
  return f.nodes.map((n) => {
    const home = n.moduleId ? bot.flows.find((x) => x.id === n.moduleId) : caller;
    const node = home?.graph.nodes.find((x) => x.id === n.nodeId);
    const path = [caller?.name ?? '(지운 시나리오)', ...(n.moduleId ? [home?.name ?? '(지운 모듈)'] : []), node?.title || (node ? '(이름 없음)' : '(지운 노드)')];
    return { ...n, path, type: node?.type ?? null, at: home && node ? { flowId: home.id, nodeId: node.id } : null, rate: f.entered ? (n.dropped + n.stops) / f.entered : null };
  });
}

export const pct = (r: number | null): string => (r === null ? '—' : `${Math.round(r * 1000) / 10}%`);

/* ── 불러오기 — 봇 · 기간마다 한 번. 새로 고침은 다시 받는다 ── */
export const STATS = {
  range: presetRange('7') as Range,
  data: {} as Record<string, BotStats | undefined>,
  loading: '',
  error: '',
  /** 서버가 보여 주지 않겠다고 한 까닭(읽기 전용 데모, 403) */
  hidden: '',
};
const keyOf = (botId: string, r: Range) => `${botId}|${r.from}|${r.to}`;
const statusOf = (e: unknown) => (typeof e === 'object' && e !== null && 'status' in e ? Number((e as { status: unknown }).status) : 0);

/** 지금 봇 · 기간의 통계. 처음 보면 받아 온다(그동안 undefined) */
export function botStats(botId = S.botId, r = STATS.range): BotStats | undefined {
  const k = keyOf(botId, r);
  if (!STATS.data[k] && STATS.loading !== k && !STATS.error && !STATS.hidden) {
    STATS.loading = k;
    queueMicrotask(() => void loadStats(botId, r));
  }
  return STATS.data[k];
}
export async function loadStats(botId = S.botId, r = STATS.range) {
  const k = keyOf(botId, r);
  STATS.loading = k; STATS.error = ''; STATS.hidden = ''; emit();
  try { STATS.data[k] = await api.botStats(botId, r.from, r.to); } catch (e) {
    const text = e instanceof Error ? e.message : String(e);
    if (statusOf(e) === 403) STATS.hidden = text; else STATS.error = text;
  }
  if (STATS.loading === k) STATS.loading = '';
  emit();
}
/** 기간을 바꾼다 — 고를 수 없는 기간이면 바꾸지 않는다 */
export function setRange(r: Range): boolean {
  if (rangeError(r)) return false;
  STATS.range = r; STATS.error = ''; STATS.hidden = ''; emit();
  return true;
}

/* ── 대시보드 카드 — 늘 최근 7일(통계 화면에서 고른 기간과 따로) ── */
export function recentStats(botId = S.botId): BotStats | null | undefined {
  const r = presetRange('7'), k = keyOf(botId, r);
  if (STATS.data[k]) return STATS.data[k];
  if (RECENT_FAIL.has(k)) return null;
  if (!RECENT_LOADING.has(k)) {
    RECENT_LOADING.add(k);
    queueMicrotask(() => void api.botStats(botId, r.from, r.to).then((d) => { STATS.data[k] = d; }, () => { RECENT_FAIL.add(k); }).finally(() => { RECENT_LOADING.delete(k); emit(); }));
  }
  return undefined;
}
const RECENT_LOADING = new Set<string>(), RECENT_FAIL = new Set<string>();
