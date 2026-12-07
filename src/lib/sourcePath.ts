// 선택지 출처(API 도구) 설정의 「응답 보기」 — 시험 호출 응답을 나무 줄로 펴고, 누른 키의 점 경로를 경로 칸에 넣는다.
// 화면 없이 시험할 수 있게 계산만 여기 둔다(FormModal 이 그린다). 저장 모양은 form.ts 의 ChoiceSource(list · value · label · ok · keep).

/** 나무를 펼 깊이 · 줄 수 상한(명세 B) */
export const TREE_LIMITS = { depth: 6, rows: 200 } as const;

export interface TreeRow {
  /** 응답 전체 기준 점 경로(배열 순번 포함) — 맨 위는 '' */
  path: string;
  depth: number;
  /** 보이는 키 — 배열 원소는 순번 */
  key: string;
  kind: 'object' | 'array' | 'value';
  /** 값 줄의 짧은 글 · 묶음 줄의 「{n}」 「[n]」 */
  text: string;
  /** 깊이 상한에 걸려 아래를 펴지 않은 묶음 */
  deep?: boolean;
}

const kindOf = (v: unknown): TreeRow['kind'] => (Array.isArray(v) ? 'array' : v && typeof v === 'object' ? 'object' : 'value');
const short = (v: unknown) => { const s = v === null ? 'null' : typeof v === 'string' ? JSON.stringify(v) : String(v); return s.length > 60 ? s.slice(0, 59) + '…' : s; };
const join = (a: string, b: string | number) => (a ? `${a}.${b}` : String(b));

/** 응답을 위에서부터 나무 줄로 편다. closed 에 든 경로는 접어 아래를 건너뛴다. 상한을 넘으면 more = true */
export function treeRows(body: unknown, closed: ReadonlySet<string> = new Set(), limits = TREE_LIMITS): { rows: TreeRow[]; more: boolean } {
  const rows: TreeRow[] = [];
  let more = false;
  const walk = (v: unknown, path: string, key: string, depth: number) => {
    if (rows.length >= limits.rows) { more = true; return; }
    const kind = kindOf(v);
    const entries: [string | number, unknown][] = kind === 'array' ? (v as unknown[]).map((x, i) => [i, x]) : kind === 'object' ? Object.entries(v as Record<string, unknown>) : [];
    const deep = kind !== 'value' && depth >= limits.depth && entries.length > 0;
    rows.push({ path, depth, key, kind, text: kind === 'array' ? `[${entries.length}]` : kind === 'object' ? `{${entries.length}}` : short(v), ...(deep ? { deep } : {}) });
    if (kind === 'value' || deep || closed.has(path)) return;
    for (const [k, x] of entries) walk(x, join(path, k), String(k), depth + 1);
  };
  walk(body, '', '응답', 0);
  return { rows, more };
}

/** 경로 칸 — 목록 위치 · 저장값 · 표시명 · 성공 조건 경로 · 함께 저장할 값 n번째 줄의 경로 · 주소 찾기의 도로명 · 우편번호 · 지번 */
export type PathSlot = 'list' | 'value' | 'label' | 'ok' | `keep:${number}` | 'road' | 'zip' | 'sub';

/** 줄 기준(목록 한 줄 안) 경로를 받는 칸인가 */
export const rowRelative = (slot: PathSlot) => slot === 'value' || slot === 'label' || slot === 'road' || slot === 'zip' || slot === 'sub' || slot.startsWith('keep:');

/**
 * 누른 줄의 경로를 칸에 넣을 모양으로 바꾼다.
 * 줄 기준 칸이고 누른 곳이 목록 위치 배열 안이면 「목록.순번.」 을 떼어 상대 경로로(items.0.code → code).
 * 목록 위치가 비어 있으면 응답 전체가 배열이라 보고 「순번.」 을 뗀다.
 */
export function pathFor(slot: PathSlot, path: string, list: string): string {
  if (!rowRelative(slot)) return path;
  const prefix = list ? `${list}.` : '';
  if (!path.startsWith(prefix)) return path;
  const m = /^(\d+)(?:\.(.*))?$/.exec(path.slice(prefix.length));
  return m ? (m[2] ?? '') : path;
}

/** 출처 설정(source 객체)의 그 칸에 경로를 넣는다 — 화면의 setSrc 안에서 부른다 */
export function putPath(src: Record<string, unknown>, slot: PathSlot, path: string) {
  const list = typeof src.list === 'string' ? src.list : '';
  const value = pathFor(slot, path, list);
  if (slot === 'list' || slot === 'value' || slot === 'label' || slot === 'road' || slot === 'zip' || slot === 'sub') { src[slot] = value; return; }
  if (slot === 'ok') {
    const ok = src.ok && typeof src.ok === 'object' && !Array.isArray(src.ok) ? (src.ok as Record<string, unknown>) : {};
    src.ok = { path: value, value: typeof ok.value === 'string' ? ok.value : '' };
    return;
  }
  const i = Number(slot.slice(5));
  const keep = Array.isArray(src.keep) ? (src.keep as Record<string, unknown>[]) : [];
  if (!keep[i]) return;
  keep[i] = { ...keep[i], path: value };
  src.keep = keep;
}

/** 칸 이름(화면 안내용) */
export function slotLabel(slot: PathSlot): string {
  if (slot === 'list') return '목록 위치';
  if (slot === 'value') return '저장값 경로';
  if (slot === 'label') return '표시명 경로';
  if (slot === 'ok') return '성공 조건 경로';
  if (slot === 'road') return '기본주소 경로';
  if (slot === 'zip') return '우편번호 경로';
  if (slot === 'sub') return '보조 표시(지번) 경로';
  return `함께 저장할 값 ${Number(slot.slice(5)) + 1}번째 경로`;
}

/* ── 검증 설정(제출 시 검증 · 단계 검증)의 경로 칸 — 모두 응답 전체 기준 경로 ── */
/** 통과 경로 · 실패 문구 경로 · 받을 값 n번째 줄의 응답 경로 */
export type CheckSlot = 'pass' | 'msg' | `map:${number}`;

/** 검증 설정(check 객체)의 그 칸에 경로를 넣는다 — 화면의 setCheck 안에서 부른다. 목록 위치가 없으므로 경로를 그대로 쓴다 */
export function putCheckPath(check: Record<string, unknown>, slot: CheckSlot, path: string) {
  if (slot === 'pass') {
    const pass = check.pass && typeof check.pass === 'object' && !Array.isArray(check.pass) ? (check.pass as Record<string, unknown>) : {};
    check.pass = { ...pass, path };
    return;
  }
  if (slot === 'msg') { check.messagePath = path; return; }
  const i = Number(slot.slice(4));
  const map = Array.isArray(check.map) ? (check.map as Record<string, unknown>[]) : [];
  if (!map[i]) return;
  map[i] = { ...map[i], path };
  check.map = map;
}

/** 검증 칸 이름(화면 안내용) */
export const checkSlotLabel = (slot: CheckSlot): string => (slot === 'pass' ? '통과 — 응답 경로' : slot === 'msg' ? '실패 문구 경로' : `받을 값 ${Number(slot.slice(4)) + 1}번째 응답 경로`);
