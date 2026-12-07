// 값 설정 줄 · 비우기(4-CTX, 명세 botstudio-docker/docs/값_초기화_명세.md CTX-04 · 06)의 관리자 화면 쪽 — 줄 글로 쓰기와 줄 고치기.
// 읽기 · 검사는 rules.ts(runtime 과 같은 사본)의 setLines · clearOf · ctxNodeErrors 를 쓴다. 여기는 관리자만 쓰는 것.
// 저장: 옛 모양 { key, value } 는 손대기 전까지 그대로 두고, 줄을 고치는 순간 { lines } 로 바꾸며 key · value 는 뺀다.
import { CLEAR_SCOPE_NAMES, SET_LIMITS, clearOf, setLines, type ClearSpec, type SetLine } from './rules';

/** 비우기 범위의 이름 — 「고른 값」 · 「이 흐름 값」 · 「시스템 값 빼고 전부」 */
export const scopeOf = (spec: ClearSpec): 'keys' | 'flow' | 'all' => ('keys' in spec ? 'keys' : spec.scope);
const keepText = (keep: string[], short: boolean) => (!keep.length ? '' : short ? ` · 남김 ${keep.length}` : ` (남길 이름 ${keep.join(', ')})`);

/** 비우기 한 줄을 글로 — short 는 캔버스 카드용(「비우기 7개」), 아니면 이름까지(판 비교용) */
export function clearText(spec: ClearSpec, short = false): string {
  if ('keys' in spec) return short ? `비우기 ${spec.keys.length}개` : `비우기 ${spec.keys.join(', ') || '(고른 이름 없음)'}`;
  return `비우기 · ${CLEAR_SCOPE_NAMES[spec.scope]}${keepText(spec.keep, short)}`;
}
/** 줄 하나를 글로 — 값 넣기는 「role = 광고주」 */
export const lineText = (l: SetLine, short = false): string => (l.op === 'set' ? `${l.key || '?'} = ${l.value}` : clearText(l, short));

/** 캔버스 카드 요약 — 앞 두 줄, 나머지는 「외 n줄」(CTX-04) */
export function setSummary(cfg: Record<string, unknown>): string {
  const lines = setLines(cfg);
  if (!lines.length) return '줄 없음';
  const head = lines.slice(0, 2).map((l) => lineText(l, true)).join(' · ');
  return lines.length > 2 ? `${head} 외 ${lines.length - 2}줄` : head;
}
/** 판 비교용 — 줄 전부를 한 칸으로 */
export const setFullText = (cfg: Record<string, unknown>): string => setLines(cfg).map((l, i) => `${i + 1}. ${lineText(l)}`).join(' / ');

/** 「들어갈 때 비우기」를 켠 노드의 카드 표시 — 「들어갈 때 비움 · 7」, 범위면 「들어갈 때 비움 · 이 흐름 값」. 꺼져 있으면 빈 글 */
export function clearBadge(x: unknown): string {
  const spec = clearOf(x);
  if (!spec) return x === undefined ? '' : '들어갈 때 비움 · 설정 확인';
  return `들어갈 때 비움 · ${'keys' in spec ? spec.keys.length : CLEAR_SCOPE_NAMES[spec.scope]}`;
}

/* ── 줄 고치기 — 모두 cfg 를 바로 고친다(부르는 쪽이 mutate 로 감싼다) ── */

/** 저장할 비우기 모양 — 남길 이름이 없으면 keep 을 빼서 저장한다 */
export const clearToSave = (spec: ClearSpec): ClearSpec | { scope: 'flow' | 'all' } => ('keys' in spec ? { keys: [...spec.keys] } : spec.keep.length ? { scope: spec.scope, keep: [...spec.keep] } : { scope: spec.scope });

/** cfg 를 줄 모양으로 바꾸고 실제 줄 배열을 돌려준다 — 옛 모양이면 읽은 줄로 바꾸고 key · value 를 뺀다 */
export function ensureLines(c: Record<string, unknown>): Record<string, unknown>[] {
  if (!Array.isArray(c.lines)) {
    c.lines = setLines(c).map((l) => (l.op === 'set' ? { ...l } : { op: 'clear', ...clearToSave(l) }));
    delete c.key; delete c.value;
  }
  return c.lines as Record<string, unknown>[];
}
/** 줄을 더할 수 있는지(20줄까지) */
export const canAddLine = (c: Record<string, unknown>) => setLines(c).length < SET_LIMITS.lines;
/** [+ 값 넣기] */
export function addSetLine(c: Record<string, unknown>) { if (canAddLine(c)) ensureLines(c).push({ op: 'set', key: '', value: '' }); }
/** [+ 비우기] — 처음엔 「고른 값」, 이름은 화면에서 고른다 */
export function addClearLine(c: Record<string, unknown>) { if (canAddLine(c)) ensureLines(c).push({ op: 'clear', keys: [] }); }
/** 줄 위 · 아래로 */
export function moveLine(c: Record<string, unknown>, i: number, by: number) {
  const L = ensureLines(c), j = i + by;
  if (i < 0 || j < 0 || i >= L.length || j >= L.length) return;
  [L[i], L[j]] = [L[j], L[i]];
}
/** 줄 지우기 — 마지막 한 줄도 지울 수 있다(검사가 「줄이 없습니다」로 알린다) */
export function removeLine(c: Record<string, unknown>, i: number) { const L = ensureLines(c); if (i >= 0 && i < L.length) L.splice(i, 1); }
/** 줄의 값 넣기 이름 · 값 고치기 */
export function editSetLine(c: Record<string, unknown>, i: number, change: { key?: string; value?: string }) {
  const l = ensureLines(c)[i];
  if (l && l.op === 'set') Object.assign(l, change);
}
/** 비우기 줄의 범위 · 이름 바꾸기 */
export function editClearLine(c: Record<string, unknown>, i: number, spec: ClearSpec) {
  const L = ensureLines(c);
  if (L[i]?.op === 'clear') L[i] = { op: 'clear', ...clearToSave(spec) };
}
/** 범위를 바꿀 때 — 고른 이름 ↔ 남길 이름은 서로 옮기지 않는다(뜻이 반대라서) */
export function withScope(spec: ClearSpec, scope: 'keys' | 'flow' | 'all'): ClearSpec {
  if (scope === scopeOf(spec)) return spec;
  if (scope === 'keys') return { keys: [] };
  return { scope, keep: 'keep' in spec ? spec.keep : [] };
}

/** 비우기에서 고를 수 있는 이름 — 이 봇 변수 목록(등록된 것 + 흐름이 만드는 것), sys_ 는 빼고 가나다순 */
export function clearChoices(names: Iterable<string>): string[] {
  return [...new Set([...names].filter((k) => k && !k.startsWith('sys_')))].sort((a, b) => a.localeCompare(b));
}
