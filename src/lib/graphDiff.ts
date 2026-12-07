// 그래프 두 개의 차이 — 공개 판 비교 창이 「운영(또는 이전 판) ↔ 초안」을 노드 · 연결 · 설정 단위로 보인다.
// 노드는 id 로 짝짓는다. 자리(x · y)만 옮긴 것은 바뀐 것으로 치지 않는다(보는 사람에게 뜻이 없으므로).
import { TYPES } from './catalog';
import { clearBadge, clearText, setFullText } from './setLines';
import { clearOf } from './rules';
import type { GEdge, GNode, Graph } from './types';

export interface FieldChange { key: string; before: string; after: string }
export interface NodeChange { id: string; title: string; type: string; fields: FieldChange[] }
export interface EdgeLine { id: string; text: string }
export interface GraphDiff {
  added: NodeChange[];
  removed: NodeChange[];
  changed: NodeChange[];
  edgesAdded: EdgeLine[];
  edgesRemoved: EdgeLine[];
  /** 바뀐 것이 하나도 없다 */
  same: boolean;
}

/** 값 하나를 한 줄 글로 — 길면 자른다 */
export function valueText(v: unknown, max = 120): string {
  if (v === undefined || v === null || v === '') return '(없음)';
  const t = typeof v === 'string' ? v : JSON.stringify(v);
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

const typeLabel = (n: GNode): string => TYPES[n.type]?.label ?? n.type;
const nodeLine = (n: GNode): NodeChange => ({ id: n.id, title: n.title, type: typeLabel(n), fields: [] });

/** 설정(cfg)의 칸마다 견준다 — 이름 · 종류도 칸으로 넣는다 */
function fieldChanges(a: GNode, b: GNode): FieldChange[] {
  const out: FieldChange[] = [];
  if (a.title !== b.title) out.push({ key: '이름', before: a.title, after: b.title });
  if (a.type !== b.type) out.push({ key: '종류', before: typeLabel(a), after: typeLabel(b) });
  const ca = (a.cfg ?? {}) as Record<string, unknown>, cb = (b.cfg ?? {}) as Record<string, unknown>;
  // 값 설정 줄은 칸 하나로 — 옛 모양 { key, value } 와 줄 모양이 같은 내용이면 바뀐 것으로 치지 않는다(4-CTX)
  const lined = a.type === 'set' && b.type === 'set';
  if (lined) { const x = setFullText(ca), y = setFullText(cb); if (x !== y) out.push({ key: '값 설정 줄', before: valueText(x, 400), after: valueText(y, 400) }); }
  // 들어갈 때 비우기(노드 칸, cfg 밖)
  const clearLine = (n: GNode) => { const s = clearOf(n.clear); return n.clear === undefined ? '' : s ? clearText(s) : clearBadge(n.clear); };
  if (clearLine(a) !== clearLine(b)) out.push({ key: '들어갈 때 비우기', before: valueText(clearLine(a)), after: valueText(clearLine(b)) });
  for (const key of [...new Set([...Object.keys(ca), ...Object.keys(cb)])].sort()) {
    if (lined && (key === 'key' || key === 'value' || key === 'lines')) continue;
    const x = JSON.stringify(ca[key] ?? null), y = JSON.stringify(cb[key] ?? null);
    if (x !== y) out.push({ key, before: valueText(ca[key]), after: valueText(cb[key]) });
  }
  return out;
}

/** 연결 한 줄 — 「회원 확인 —[성공]→ 회원 찾기」 */
function edgeText(e: GEdge, names: Map<string, string>): string {
  return `${names.get(e.from) ?? e.from} —[${e.port}]→ ${names.get(e.to) ?? e.to}`;
}
/** 연결은 id 가 아니라 (어디서 · 어느 출구 · 어디로)로 견준다 — 지웠다 다시 이으면 id 만 바뀌기 때문 */
const edgeKey = (e: GEdge) => `${e.from}\u0000${e.port}\u0000${e.to}`;

/** before → after 의 차이(before 가 운영 · 이전 판, after 가 초안) */
export function diffGraphs(before: Graph, after: Graph): GraphDiff {
  const A = new Map(before.nodes.map((n) => [n.id, n])), B = new Map(after.nodes.map((n) => [n.id, n]));
  const added = after.nodes.filter((n) => !A.has(n.id)).map(nodeLine);
  const removed = before.nodes.filter((n) => !B.has(n.id)).map(nodeLine);
  const changed = after.nodes.filter((n) => A.has(n.id)).map((n) => ({ ...nodeLine(n), fields: fieldChanges(A.get(n.id)!, n) })).filter((c) => c.fields.length > 0);
  const names = new Map([...before.nodes, ...after.nodes].map((n) => [n.id, n.title]));
  const ea = new Set(before.edges.map(edgeKey)), eb = new Set(after.edges.map(edgeKey));
  const edgesAdded = after.edges.filter((e) => !ea.has(edgeKey(e))).map((e) => ({ id: e.id, text: edgeText(e, names) }));
  const edgesRemoved = before.edges.filter((e) => !eb.has(edgeKey(e))).map((e) => ({ id: e.id, text: edgeText(e, names) }));
  return { added, removed, changed, edgesAdded, edgesRemoved, same: !added.length && !removed.length && !changed.length && !edgesAdded.length && !edgesRemoved.length };
}
