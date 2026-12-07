// 공개 판 비교 창의 상태 — 시나리오 하나의 판 목록을 받고, 고른 판(기본: 운영)과 지금 초안을 견주고, 이전 판을 초안으로 되돌린다.
// 되돌리기는 초안만 바꾼다. 운영 버전은 그대로이고, 다시 [공개]해야 고객에게 나간다.
import { api, normalizeFlowGraph, type FlowVersion } from './api';
import { diffGraphs, type GraphDiff } from './graphDiff';
import { ED, curBot, emit, flowById, toast } from './store';
import { eulreul } from './josa';
import { customerNameChange, customerNameDirty, customerNameToSave } from './customerName';
import type { Graph } from './types';
import { clone } from './util';

export const VS = {
  open: false,
  flowId: '',
  list: [] as FlowVersion[],
  loading: false,
  error: '',
  /** 견줄 판 번호 — 처음에는 운영 판 */
  ver: null as number | null,
  /** 받아 둔 판 그래프 */
  graphs: {} as Record<number, Graph>,
  /** 받아 둔 판의 고객용 이름 — 서버가 줄 때만 키가 있다(없으면 견주지 않는다) */
  names: {} as Record<number, string | null>,
  /** 되돌리기 확인 중인 판 */
  confirm: null as number | null,
  busy: false,
};

const fail = (e: unknown) => (e instanceof Error ? e.message : '불러오지 못했습니다.');

export async function openVersions(flowId: string) {
  const f = flowById(flowId), bot = curBot();
  if (!f || !bot) return;
  Object.assign(VS, { open: true, flowId, list: [], loading: true, error: '', ver: f.live?.ver ?? null, graphs: {}, names: {}, confirm: null, busy: false });
  if (f.live) { VS.graphs[f.live.ver] = f.live.graph; if (f.live.customerName !== undefined) VS.names[f.live.ver] = f.live.customerName; }
  emit();
  try { VS.list = await api.flowVersions(bot.id, flowId); } catch (e) { VS.error = fail(e); }
  VS.loading = false; emit();
}
export function closeVersions() { if (!VS.busy) { VS.open = false; emit(); } }

/** 판 하나를 골라 초안과 견준다 */
export async function pickVersion(ver: number) {
  const bot = curBot();
  VS.ver = ver; VS.confirm = null; VS.error = ''; emit();
  if (VS.graphs[ver] || !bot) return;
  try {
    const got = await api.flowVersion(bot.id, VS.flowId, ver);
    VS.graphs[ver] = normalizeFlowGraph(got.graph);
    if (got.customerName !== undefined) VS.names[ver] = got.customerName;
  } catch (e) { VS.error = fail(e); }
  emit();
}

/** 고른 판 → 지금 초안의 고객용 이름. 같으면 null, 판의 값을 모르면 { unknown } (초안에 값이 있을 때만) */
export function currentNameChange(): { before: string; after: string } | { unknown: string } | null {
  const f = flowById(VS.flowId);
  if (!f || VS.ver === null) return null;
  if (!(VS.ver in VS.names)) { const a = customerNameToSave(f.customerName); return a ? { unknown: a } : null; }
  return customerNameChange(VS.names[VS.ver], f.customerName, f.name);
}

/**
 * 고른 판과 지금 초안이 같은가 — 그래프와 고객용 이름. 판의 고객용 이름이 null · 없음(판에 남기기 전 옛 판)이면
 * 되돌려도 이름은 그대로이므로 그래프만 본다. 판 그래프를 아직 못 받았으면 null
 */
export function currentSame(): boolean | null {
  const d = currentDiff();
  if (!d) return null;
  const known = VS.ver !== null && VS.names[VS.ver] != null;
  return d.same && !(known && currentNameChange());
}

/** 고른 판 → 지금 초안의 차이. 판 그래프를 아직 못 받았으면 null */
export function currentDiff(): GraphDiff | null {
  const f = flowById(VS.flowId);
  const base = VS.ver === null ? null : VS.graphs[VS.ver];
  return f && base ? diffGraphs(base, f.graph) : null;
}

/** 이전 판을 초안으로 — 저장하지 않은 고침은 사라진다(확인 창이 알린다) */
export async function restoreVersion(ver: number) {
  const f = flowById(VS.flowId), bot = curBot();
  if (!f || !bot || VS.busy) return;
  VS.busy = true; VS.error = ''; emit();
  try {
    const res = await api.restoreFlowVersion(bot.id, f.id, ver);
    const graph = normalizeFlowGraph(res.graph);
    // 서버가 되돌린 초안 전체(그래프 · 이름 · 고객용 이름 · 판)를 그대로 받는다 — 저장하지 않은 고침은 사라진다(확인 창이 알린다).
    // 고객용 이름 · rev 를 옛 값으로 두면 다음 저장이 되돌린 이름을 말없이 덮거나 저장 충돌이 난다
    f.graph = graph; f.saved = clone(graph); f.updated = res.updated;
    f.name = res.name; f.savedName = res.name;
    f.customerName = res.customerName ?? null; f.savedCustomerName = customerNameToSave(res.customerName);
    if (res.rev) f.rev = res.rev;
    f.dirty = gkeyName(f) || customerNameDirty(f);
    // 되돌린 뒤의 되돌리기(↶)가 옛 초안으로 가지 않게 편집 기록을 비운다
    ED.undo.length = 0; ED.redo.length = 0;
    VS.confirm = null; VS.open = false;
    toast(`v${ver}${eulreul(ver)} 초안으로 되돌렸습니다. 운영 버전은 그대로입니다 — 확인한 뒤 [공개]하면 나갑니다.`);
  } catch (e) { VS.error = fail(e); }
  VS.busy = false; emit();
}
/** 이름만 바꾸고 저장하지 않았으면 여전히 「저장 안 됨」 */
const gkeyName = (f: { name: string; savedName: string }) => f.name !== f.savedName;
