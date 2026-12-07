// 저장 이름 바꾸기 — 노드가 만드는 변수 이름이 바뀌면, 같은 흐름에서 옛 이름을 쓰는 곳(조건 · 문구 · 도구 입력 …)을 찾아 함께 바꿀지 묻는다.
// 글자 칸은 한 글자마다 바뀌므로, 처음 바뀌기 전 이름(base)을 기억해 두고 지금 이름과 견준다(member_no → m → mem… 중간 이름은 보지 않는다).
import { listColumnsOf, varsProduced, varsUsed } from './rules';
import { listSpec } from './list';
import type { Bot, Flow, GNode } from './types';

/** 이름 하나를 바꾼 것 — 원래 이름 → 새 이름(입력 폼의 「_label」 같은 딸린 변수도 함께) */
export type RenameMap = Record<string, string>;
export interface PendingRename { flowId: string; nodeId: string; base: string[] }

export const RN: { flowId: string; snap: Map<string, string[]>; pending: PendingRename | null } = { flowId: '', snap: new Map(), pending: null };

const producedOf = (n: GNode, bot: Bot) => [...new Set(varsProduced(n, bot).map((v) => v.key))];

/** 흐름을 새로 열었거나 되돌리기로 그래프가 통째로 바뀌었을 때 — 지금 이름을 기준으로 다시 잡고 묻던 것은 버린다 */
export function resetRenameTrack(f: Flow, bot: Bot) {
  RN.flowId = f.id;
  RN.snap = new Map(f.graph.nodes.map((n) => [n.id, producedOf(n, bot)]));
  RN.pending = null;
}

/** 바뀐 노드를 찾아 묻기를 갱신한다(편집기가 「저장 안 됨」을 표시할 때마다 부른다) */
export function trackRename(f: Flow, bot: Bot) {
  if (RN.flowId !== f.id) { resetRenameTrack(f, bot); return; }
  const now = new Map(f.graph.nodes.map((n) => [n.id, producedOf(n, bot)]));
  for (const [id, keys] of now) {
    const before = RN.snap.get(id);
    if (!before || same(before, keys)) continue;
    if (RN.pending?.nodeId !== id) RN.pending = { flowId: f.id, nodeId: id, base: before };
  }
  if (RN.pending && !now.has(RN.pending.nodeId)) RN.pending = null;
  RN.snap = now;
}
const same = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));

/**
 * 원래 이름들과 지금 이름들에서 「이름 하나를 바꾼 것」을 찾는다. 딸린 변수(원래이름_label 등)는 앞부분을 바꿔 짝짓는다.
 * 이름 둘 이상을 한꺼번에 바꿨거나(입력 폼 항목 여럿), 지우기 · 더하기면 null
 */
export function pairRename(base: string[], now: string[]): RenameMap | null {
  const gone = base.filter((k) => !now.includes(k)), added = now.filter((k) => !base.includes(k));
  if (!gone.length || !added.length) return null;
  const roots = (xs: string[]) => xs.filter((k) => !xs.some((p) => p !== k && k.startsWith(p + '_')));
  const [rg, ra] = [roots(gone), roots(added)];
  if (rg.length !== 1 || ra.length !== 1) return null;
  const from = rg[0], to = ra[0], map: RenameMap = {};
  for (const k of gone) {
    const next = to + k.slice(from.length);
    if (k.startsWith(from) && added.includes(next)) map[k] = next;
  }
  return map;
}

export interface RenamePlace { node: string; title: string; where: string; key: string }
/** 같은 흐름에서 바꿀 이름을 쓰는 곳 — 그 이름을 아직 다른 노드가 만들고 있으면(옛 이름이 살아 있으면) 빼지 않고 그대로 둔다 */
export function renamePlaces(f: Flow, map: RenameMap, bot: Bot): RenamePlace[] {
  const alive = new Set(f.graph.nodes.flatMap((n) => producedOf(n, bot)));
  const keys = Object.keys(map).filter((k) => !alive.has(k));
  return f.graph.nodes.flatMap((n) => varsUsed(n).filter((u) => keys.includes(u.key)).map((u) => ({ node: n.id, title: n.title, where: u.where, key: u.key })));
}

/** 지금 묻고 있는 이름 바꾸기 — 바꾼 것이 없거나 쓰는 곳이 없으면 null */
export function currentRename(f: Flow, bot: Bot): { map: RenameMap; places: RenamePlace[] } | null {
  const p = RN.pending;
  if (!p || p.flowId !== f.id) return null;
  const n = f.graph.nodes.find((x) => x.id === p.nodeId);
  if (!n) return null;
  const map = pairRename(p.base, producedOf(n, bot));
  if (!map || !Object.keys(map).length) return null;
  const places = renamePlaces(f, map, bot);
  return places.length ? { map, places } : null;
}

/** 문자열 속 {옛이름} 을 {새이름} 으로 */
const swapTokens = (t: unknown, map: RenameMap, keep: Set<string> = new Set()) => (typeof t === 'string' ? t.replace(/\{([A-Za-z_][A-Za-z0-9_]*)(\|[^{}|]{1,2})?\}/g, (m, k: string, josa = '') => (map[k] && !keep.has(k) ? `{${map[k]}${josa}}` : m)) : t);
const swapValues = (o: unknown, map: RenameMap) => {
  if (!o || typeof o !== 'object') return;
  const r = o as Record<string, unknown>;
  Object.keys(r).forEach((k) => { if (typeof r[k] === 'string' && map[r[k] as string]) r[k] = map[r[k] as string]; });
};

/** 비우기(줄 · 들어갈 때 비우기)에 고른 이름 · 남길 이름을 바꾼다 */
const swapClear = (o: unknown, map: RenameMap) => {
  if (!o || typeof o !== 'object') return;
  const r = o as { keys?: unknown; keep?: unknown };
  if (Array.isArray(r.keys)) r.keys = r.keys.map((k) => (typeof k === 'string' ? map[k] ?? k : k));
  if (Array.isArray(r.keep)) r.keep = r.keep.map((k) => (typeof k === 'string' ? map[k] ?? k : k));
};

/** 노드 하나에서 바꿀 이름을 쓰는 곳을 바꾼다 — varsUsed 가 찾는 자리와 같은 곳 */
export function renameUses(n: GNode, map: RenameMap) {
  swapClear(n.clear, map);
  const c = n.cfg || {};
  switch (n.type) {
    case 'tool': swapValues(c.inputs, map); break;
    case 'condition': (c.branches || []).forEach((b: { rows: { target: string }[] }) => b.rows.forEach((r) => { if (map[r.target]) r.target = map[r.target]; })); break;
    case 'form':
      (c.fields || []).forEach((f: Record<string, unknown>) => {
        const vis = f.visible as { target?: string } | undefined;
        if (vis?.target && map[vis.target]) vis.target = map[vis.target];
        swapValues((f.source as Record<string, unknown> | undefined)?.inputs, map);
      });
      swapValues(c.check?.inputs, map);
      break;
    case 'list': {
      // 항목 틀의 {자리} 중 항목 값(칸 이름 · 순번)은 변수가 아니다 — varsUsed 와 같은 기준으로 뺀다
      const spec = listSpec(c, listColumnsOf);
      const own = new Set(['no', '_no', '_id', ...spec.fields.map((f) => f.key), ...spec.maps.map((m) => `${m.field}_label`)]);
      if (spec.from === 'var' && c.source && map[c.source]) c.source = map[c.source];
      (['title', 'emptyText', 'failText'] as const).forEach((k) => { c[k] = swapTokens(c[k], map); });
      if (!spec.legacy) c.html = swapTokens(c.html, map, own);
      break;
    }
    case 'handoff':
      if (Array.isArray(c.pass)) c.pass = c.pass.map((k: string) => map[k] ?? k);
      c.message = swapTokens(c.message, map);
      break;
    case 'web': (['url', 'title', 'desc'] as const).forEach((k) => { c[k] = swapTokens(c[k], map); }); break;
    case 'message': case 'end': case 'choice': c.text = swapTokens(c.text, map); break;
    case 'set':
      // 옛 모양은 값 칸 하나, 새 모양(4-CTX)은 줄마다 — 값 넣기 줄의 {이름}, 비우기 줄의 고른 이름 · 남길 이름
      if (Array.isArray(c.lines)) c.lines.forEach((l: Record<string, unknown>) => { if (l?.op === 'set') l.value = swapTokens(l.value, map); else swapClear(l, map); });
      else c.value = swapTokens(c.value, map);
      break;
  }
}
