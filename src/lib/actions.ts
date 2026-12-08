// 화면에서 부르는 동작. 시나리오 편집은 화면에서만 바뀌고, [저장]·[공개]·흐름 추가·삭제·봇 설정은 서버(botstudio-api)로 보낸다.
import { freeSpot } from './placement';
import { AI_RECIPES, READ_LINE, applyAiAnswer, applyAiFix } from './ai';
import { api, toClientBot, toClientFlow, type ApiBot } from './api';
import { TYPES, allParts, defaultCfg, portsOf } from './catalog';
import { GB, NODE_W, TEMPLATES, autoLayout, gkey, nodeHeight, sameAsLive, normalizeGraph, setEdge, edgeFrom, startOf, systemFlowPayloads, type NewFlowPayload } from './graph';
import { eulreul, eunneun } from './josa';
import { classifyNow, expectOk, loadTestAddress, loadTestOptions, sayInput, sendTest, startTest, type PreviewInput, type TestSession } from './preview';
import { allVars, botVarUsage, isRegistered } from './rules';
import { RN, currentRename, renameUses, resetRenameTrack, trackRename } from './renameRefs';
import type { BotSettings } from './settings';
import { ED, RELEASES, REV, S, SESS, SETTINGS, curBot, curFlow, emit, flowById, selNode, toast, type RightTab, type Route } from './store';
import type { ApiTool, Bot, Entity, Flow, FlowKind, GNode, Graph, Intent, NodeType } from './types';
import { clone, newId } from './util';
import { customerNameDirty, customerNameToSave } from './customerName';
import { withRefuse } from './intentRefuse';
import { BT, closeBotTest } from './botTest';
import { KNOW, closeDoc, hasUnsavedDraft, saveDoc } from './knowledge';
import { openVersions } from './versions';
import { lastBot, parsePath, pathOf, rememberBot } from './url';
import { STATS, rangeFromSearch, rangeSearch } from './stats';

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/* ── 데이터 ── */
export async function loadBots() {
  try {
    const bots = await api.bots();
    S.bots = bots.map(toClientBot);
    SETTINGS.saved = Object.fromEntries(bots.map((b) => [b.id, b.settings]));
    SETTINGS.rev = Object.fromEntries(bots.map((b) => [b.id, b.settingsRev]));
    bots.forEach(noteRevs);
    // 처음 불러올 때는 마지막으로 연 봇을 「지금 봇」으로(새로 고침해도 그대로)
    const last = lastBot();
    if (S.route === 'bots' && last && S.bots.some((b) => b.id === last)) S.botId = last;
    if (!S.bots.some((b) => b.id === S.botId)) S.botId = S.bots[0]?.id || '';
    S.loadError = '';
  } catch (e) {
    S.loadError = message(e);
  }
  S.loading = false;
  emit();
  void refreshRelease();
}

/* ── 릴리스: 고객에게 나가는 내용이 대화 실행 서비스에 반영됐는지 ── */
/** 서버에 물어 지금 봇의 릴리스 상태를 다시 읽는다. 공개 · 학습 · 저장 뒤에 부른다. 못 읽어도 화면은 그대로 둔다. */
export async function refreshRelease(botId = S.botId) {
  if (!botId) return;
  try { RELEASES[botId] = await api.release(botId); emit(); } catch { /* 상태를 못 읽은 것은 저장 실패가 아니다 */ }
}
export async function redeliverRelease() {
  const id = S.botId;
  try {
    RELEASES[id] = await api.deliverRelease(id);
    toast(RELEASES[id].pending ? '아직 보내지 못했습니다: ' + RELEASES[id].error : '대화 실행 서비스에 반영했습니다');
  } catch (e) { toast('다시 보내지 못했습니다: ' + message(e)); }
  emit();
}

/** 「처음 데이터로 되돌리기」 — 먼저 무엇이 바뀌는지(다시 넣을 예시 봇 · 남는 봇)를 받아 확인 창에 보인다 */
export async function openReset() {
  try {
    S.modal = { kind: 'reset', plan: await api.resetPlan() };
  } catch (e) { toast('되돌릴 내용을 불러오지 못했습니다: ' + message(e)); }
  emit();
}

/** 예시 봇만 처음 데이터로 다시 넣는다 — 다른 봇은 남는다 */
export async function resetDemo(): Promise<string | null> {
  try {
    const done = await api.resetDemo();
    Object.assign(S, { route: 'bots', flowId: null, botId: 'b1', modal: null });
    SESS.test = null; SETTINGS.draft = {}; S.settingsError = '';
    await loadBots();
    toast(`예시 봇 ${done.reset.length}개를 처음 데이터로 되돌렸습니다` + (done.kept ? ` · 다른 봇 ${done.kept}개는 그대로` : ''));
    return null;
  } catch (e) { return '되돌리지 못했습니다: ' + message(e); }
}

/* ── 이동 ── */
export function go(route: Route, flowId?: string) {
  const leaving = route !== S.route || (route === 'editor' && !!flowId && flowId !== S.flowId);
  if (leaving) guardLeave(() => goNow(route, flowId)); else goNow(route, flowId);
}
function goNow(route: Route, flowId?: string) {
  S.route = route;
  if (flowId) S.flowId = flowId;
  if (route === 'editor') {
    Object.assign(ED, { sel: null, undo: [], redo: [], tab: 'props', fitPending: true, aiLog: [], fixMsg: '', fixText: '' });
    SESS.test = null;
  }
  emit();
}

/** 주소대로 화면을 연다 — 처음 열 때(first)는 묻지 않고 그 자리로, 뒤로 · 앞으로 가기는 저장 안 한 변경이 있으면 먼저 묻는다 */
export function openPath(path: string, first: boolean, search = '') {
  const p = parsePath(path);
  const bot = p?.botId ? S.bots.find((b) => b.id === p.botId) : undefined;
  let place = p;
  if (!p) { toast('없는 주소라 봇 목록으로 왔습니다'); place = { route: 'bots' }; }
  else if (p.botId && !bot) { toast(`「${p.botId}」 봇을 찾을 수 없어 봇 목록으로 왔습니다`); place = { route: 'bots' }; }
  else if (p.route === 'editor' && !bot!.flows.some((f) => f.id === p.flowId)) { toast('그 시나리오를 찾을 수 없어 시나리오 목록으로 왔습니다'); place = { route: 'flows', botId: p.botId }; }
  const to = place!;
  const apply = () => {
    if (to.botId && to.botId !== S.botId) switchBot(to.botId);
    // 통계 — 주소의 기간(?from=…&to=…)대로 연다. 없거나 틀리면 최근 7일
    if (to.route === 'stats') STATS.range = rangeFromSearch(search);
    goNow(to.route, to.flowId);
    // ?versions=1 — 그 시나리오의 판 비교 창까지 연다(AI 봇 만들기 끝 보고의 링크)
    if (to.route === 'editor' && to.flowId && new URLSearchParams(search).get('versions') === '1') void openVersions(to.flowId);
  };
  if (first) { apply(); const want = currentPath(); if (want !== window.location.pathname + window.location.search) window.history.replaceState(null, '', want); }
  else guardLeave(apply);
}
/** 화면 안 링크(「/b/봇/flows/키?versions=1」 같은 것)를 연다 — 뒤로 가기 기록은 Studio 가 쌓는다 */
export function openLink(link: string) {
  const u = new URL(link, window.location.origin);
  openPath(u.pathname, false, u.search);
}
/** 지금 화면의 주소 */
export const currentPath = () => pathOf({ route: S.route, botId: S.botId, flowId: S.flowId ?? undefined }) + (S.route === 'stats' ? rangeSearch(STATS.range) : '');

/** 봇을 바꾼다 — 앞 봇의 화면 상태(검색어 · 열어 둔 문서 초안 · 테스트 대화)는 새 봇으로 가져가지 않는다 */
export function switchBot(id: string) {
  if (id !== S.botId) {
    Object.assign(KNOW, { open: '', chunks: null, draft: { title: '', body: '' }, probe: null });
    if (BT.open || BT.t) closeBotTest();
  }
  Object.assign(S, { botId: id, flowSearch: '', flowFilter: '전체', confirmDel: null, intentQ: '', intentOpen: '', entityOpen: '', knowledgeQ: '', settingsError: '' });
  rememberBot(id);
  void refreshRelease(id);
}

/* ── 저장하지 않은 변경 — 편집기 · 스킨 · 지식 문서 모두 같은 창(계속 편집 · 버리기 · 저장)으로 묻는다 ── */
export type UnsavedWhat = 'flow' | 'skin' | 'doc';
/** 지금 화면을 떠나면 잃는 것 */
export function unsavedHere(): { what: UnsavedWhat; name: string } | null {
  const f = curFlow();
  if (S.route === 'editor' && f?.dirty) return { what: 'flow', name: f.name };
  if (S.route === 'skin' && settingsDirty()) return { what: 'skin', name: '스킨 · 인트로' };
  if (S.route === 'knowledge' && hasUnsavedDraft()) return { what: 'doc', name: KNOW.draft.title.trim() || '새 문서' };
  return null;
}
/** 잃을 것이 있으면 창으로 묻고, 없으면 바로 then */
export function guardLeave(then: () => void, u = unsavedHere()) {
  if (!u) { then(); return; }
  S.modal = { kind: 'leave', ...u, then }; emit();
}
/** 지식 화면 안에서 다른 문서를 열거나 닫을 때 */
export const guardDoc = (then: () => void) => guardLeave(then, hasUnsavedDraft() ? { what: 'doc', name: KNOW.draft.title.trim() || '새 문서' } : null);
const stillUnsaved = (what: UnsavedWhat) => (what === 'flow' ? !!curFlow()?.dirty : what === 'skin' ? settingsDirty() : hasUnsavedDraft());

/* ── 편집: 되돌리기 · 저장 안 됨 ── */
export function markDirty() { const f = curFlow(); if (f) { markDirtyOf(f); trackRename(f, curBot()); } }
export function pushUndo() { const f = curFlow(); if (!f) return; ED.undo.push(JSON.stringify(f.graph)); if (ED.undo.length > 80) ED.undo.shift(); ED.redo = []; }
/** 글자 칸은 칸에 들어갈 때 한 번만 되돌리기 지점을 남긴다(한 칸에서 친 글자를 한 단계로). */
export function armUndo() { if (ED.undoArmed) { pushUndo(); ED.undoArmed = false; } }
export function undo() {
  const f = curFlow(); if (!f) return;
  if (!ED.undo.length) { toast('되돌릴 것이 없습니다'); return; }
  ED.redo.push(JSON.stringify(f.graph)); f.graph = JSON.parse(ED.undo.pop()!); afterGraphReplace();
}
export function redo() {
  const f = curFlow(); if (!f) return;
  if (!ED.redo.length) { toast('다시 할 것이 없습니다'); return; }
  ED.undo.push(JSON.stringify(f.graph)); f.graph = JSON.parse(ED.redo.pop()!); afterGraphReplace();
}
function afterGraphReplace() {
  const f = curFlow()!;
  if (ED.sel?.kind === 'node' && !f.graph.nodes.some((n) => n.id === ED.sel!.id)) ED.sel = null;
  if (ED.sel?.kind === 'edge' && !f.graph.edges.some((e) => e.id === ED.sel!.id)) ED.sel = null;
  resetRenameTrack(f, curBot());
  markDirty(); emit();
}
/** 저장 이름을 바꾼 뒤 [쓰는 곳도 바꾸기] — 같은 흐름에서 옛 이름을 쓰는 곳을 새 이름으로(한 번에 되돌릴 수 있음) */
export function applyRename() {
  const f = curFlow(); if (!f) return;
  const r = currentRename(f, curBot()); if (!r) return;
  const nodes = new Set(r.places.map((p) => p.node));
  mutate((g) => g.graph.nodes.filter((n) => nodes.has(n.id)).forEach((n) => renameUses(n, r.map)));
  RN.pending = null;
  toast(`쓰는 곳 ${r.places.length}곳을 새 이름으로 바꿨습니다`);
  emit();
}
/** [그대로 두기] — 묻기를 닫는다(쓰는 곳은 문제 탭에 「변수가 없습니다」로 남는다) */
export function dismissRename() { RN.pending = null; emit(); }
/** 그래프를 바꾸는 한 번의 동작 — 되돌리기 지점, 변경, 저장 안 됨 계산, 다시 그리기. */
export function mutate(fn: (f: Flow) => void) { const f = curFlow(); if (!f) return; pushUndo(); fn(f); markDirty(); emit(); }

/* ── 캔버스 보기 ── */
let canvasEl: HTMLDivElement | null = null;
export const setCanvasEl = (el: HTMLDivElement | null) => { canvasEl = el; };
export function toWorld(cx: number, cy: number) {
  const r = canvasEl!.getBoundingClientRect();
  return { x: (cx - r.left - ED.panX) / ED.zoom, y: (cy - r.top - ED.panY) / ED.zoom };
}
export function zoomAt(z: number, cx?: number, cy?: number) {
  if (!canvasEl) return;
  const r = canvasEl.getBoundingClientRect();
  const px = cx ?? r.left + r.width / 2, py = cy ?? r.top + r.height / 2;
  const w = toWorld(px, py);
  ED.zoom = Math.min(1.6, Math.max(0.35, z));
  ED.panX = px - r.left - w.x * ED.zoom; ED.panY = py - r.top - w.y * ED.zoom;
  emit();
}
/** all=true 는 [맞춤] — 전체. 처음 열 때는 글자가 읽히는 크기(60%)를 지키고 시작 노드 쪽을 보여 준다. */
const FIT_MIN_ZOOM = 0.15;
export function fitView(all = false) {
  const f = curFlow(); if (!f || !canvasEl || !f.graph.nodes.length) return;
  const ns = f.graph.nodes;
  const minX = Math.min(...ns.map((n) => n.x)), minY = Math.min(...ns.map((n) => n.y));
  const maxX = Math.max(...ns.map((n) => n.x + NODE_W)), maxY = Math.max(...ns.map((n) => n.y + nodeHeight(n)));
  const W = canvasEl.clientWidth, H = canvasEl.clientHeight;
  if (!W || !H) return;
  const fit = Math.min(1, (W - 60) / (maxX - minX), (H - 60) / (maxY - minY));
  // [맞춤]은 전체가 들어올 때까지 줄인다(손으로 줄일 수 있는 것보다 조금 더). 그래도 안 들어오는 큰 그래프는 시작 쪽(왼쪽 위)부터 보여 준다
  if ((all && fit >= FIT_MIN_ZOOM) || fit >= 0.6) {
    ED.zoom = fit;
    ED.panX = (W - (maxX - minX) * ED.zoom) / 2 - minX * ED.zoom; ED.panY = (H - (maxY - minY) * ED.zoom) / 2 - minY * ED.zoom;
  } else { ED.zoom = all ? FIT_MIN_ZOOM : 0.6; ED.panX = 30 - minX * ED.zoom; ED.panY = 30 - minY * ED.zoom; }
  emit();
}
export function centerOn(nodeId: string) {
  const f = curFlow(), n = f?.graph.nodes.find((x) => x.id === nodeId); if (!n || !canvasEl) return;
  ED.panX = canvasEl.clientWidth / 2 - (n.x + NODE_W / 2) * ED.zoom; ED.panY = canvasEl.clientHeight / 2 - (n.y + 50) * ED.zoom;
  emit();
}

/* ── 노드 ── */
export function addNode(type: NodeType, x: number, y: number, autoLink: boolean) {
  const from = selNode();
  mutate((f) => {
    const n: GNode = { id: newId('n'), type, title: TYPES[type].label, cfg: defaultCfg(type), x: Math.round(x), y: Math.round(y) };
    if (autoLink && from) {
      const free = portsOf(from).find((p) => !edgeFrom(f.graph, from.id, p));
      if (free) { n.x = from.x + 270; n.y = from.y + portsOf(from).indexOf(free) * 60; setEdge(f.graph, from.id, free, n.id); }
    }
    // 다른 노드 위에 겹쳐 놓지 않는다(가운데에 놓거나 출구 옆에 이어 붙일 때)
    Object.assign(n, freeSpot(f.graph.nodes, n.x, n.y, nodeHeight(n)));
    f.graph.nodes.push(n);
    ED.sel = { kind: 'node', id: n.id }; ED.tab = 'props';
  });
}
export function addNodeAtCenter(type: NodeType) {
  if (!canvasEl) return;
  const r = canvasEl.getBoundingClientRect();
  const p = toWorld(r.left + r.width / 2, r.top + r.height / 2);
  addNode(type, p.x - NODE_W / 2, p.y - 40, true);
}
export function deleteSel() {
  const f = curFlow(); if (!f || !ED.sel) return;
  if (ED.sel.kind === 'edge') { const id = ED.sel.id; mutate((fl) => { fl.graph.edges = fl.graph.edges.filter((e) => e.id !== id); ED.sel = null; }); return; }
  const n = selNode(); if (!n) return;
  if (n.type === 'start') { toast('시작 노드는 지울 수 없습니다'); return; }
  mutate((fl) => { fl.graph.nodes = fl.graph.nodes.filter((x) => x.id !== n.id); fl.graph.edges = fl.graph.edges.filter((e) => e.from !== n.id && e.to !== n.id); ED.sel = null; });
  toast(`「${n.title}」${eulreul(n.title)} 지웠습니다. ⌘/Ctrl+Z로 되돌립니다`);
}
export function dupNode() {
  const n = selNode(); if (!n) return;
  if (n.type === 'start') { toast('시작 노드는 복제할 수 없습니다'); return; }
  mutate((f) => { const c: GNode = { ...clone(n), id: newId('n'), x: n.x + 30, y: n.y + 40, title: n.title + ' 복사' }; f.graph.nodes.push(c); ED.sel = { kind: 'node', id: c.id }; });
}
/** 자동 정렬 — ELK 를 이때 불러와 자리를 계산하고, 한 번에 옮겨 실행 취소 한 번으로 되돌린다 */
export async function layout() {
  const f = curFlow(); if (!f || ED.layoutBusy) return;
  const before = gkey(f.graph);
  ED.layoutBusy = true; emit();
  try {
    const { elkLayout } = await import('./layout');
    const pos = await elkLayout(f.graph, (n) => portsOf(n));
    // 계산하는 동안 다른 흐름으로 갔거나 그래프가 바뀌었으면 놓지 않는다
    if (curFlow() !== f || gkey(f.graph) !== before) return;
    mutate((fl) => fl.graph.nodes.forEach((n) => { const p = pos[n.id]; if (p) { n.x = p.x; n.y = p.y; } }));
    requestAnimationFrame(() => fitView());
  } catch (e) {
    toast('자동 정렬을 하지 못했습니다: ' + message(e));
  } finally {
    ED.layoutBusy = false; emit();
  }
}
export function select(sel: typeof ED.sel, tab?: RightTab) { ED.sel = sel; if (tab) ED.tab = tab; emit(); }
export function gotoNode(id: string | undefined) { if (!id) return; ED.sel = { kind: 'node', id }; ED.tab = 'props'; centerOn(id); }

/* ── 저장 · 공개 ── */
function unregistered(f: Flow) {
  const bot = curBot();
  return Object.values(allVars(f)).filter((v) => !v.sys && !v.outer && !isRegistered(bot, v.key)).map((v) => ({ name: v.key, desc: v.label, group: '새로 등록' }));
}
/** 응답에 실린 판을 남긴다 */
function noteRevs(b: ApiBot) {
  if (b.nluRev !== undefined) REV.nlu[b.id] = b.nluRev;
  if (b.contextsRev !== undefined) REV.contexts[b.id] = b.contextsRev;
}
/** 서버의 지금 봇 하나 — 다른 탭이 먼저 저장했을 때 그 값을 받아 와 합친다 */
async function freshBot(id: string): Promise<ApiBot | undefined> { return (await api.bots()).find((b) => b.id === id); }
const contextsBase = (id: string) => (REV.contexts[id] ? { contextsBaseRev: REV.contexts[id] } : {});

async function registerContexts(f: Flow): Promise<number> {
  const add = unregistered(f); if (!add.length) return 0;
  const bot = curBot();
  try {
    const res = await api.patchBot(bot.id, { contexts: [...bot.contexts, ...add], ...contextsBase(bot.id) });
    bot.contexts = res.contexts; noteRevs(res);
  } catch (e) {
    // 다른 탭이 먼저 변수 목록을 저장했으면 그 목록을 받아 와 새 변수만 더해 한 번 더 보낸다(등록은 더하기라 덮어쓸 일이 없다)
    if (!isConflict(e)) throw e;
    const fresh = await freshBot(bot.id); if (!fresh) throw e;
    noteRevs(fresh);
    const more = add.filter((a) => !fresh.contexts.some((c) => c.name === a.name));
    const res = await api.patchBot(bot.id, { contexts: [...fresh.contexts, ...more], ...contextsBase(bot.id) });
    bot.contexts = res.contexts; noteRevs(res);
  }
  return add.length;
}

/** 다른 탭 · 다른 사람이 먼저 저장해 서버가 409 로 막았는가 — 저장할 때 불러온 판(rev)을 함께 보내므로 서버가 가린다 */
const isConflict = (e: unknown) => (e as { status?: number }).status === 409;
/** 다른 곳에서 먼저 저장했을 때 — 덮어쓸지 묻는다 */
export function askOverwrite(what: string, name: string, overwrite: () => void) { S.modal = { kind: 'conflict', what, name, then: overwrite }; emit(); }

export async function saveFlow(force = false) {
  const f = curFlow(), bot = curBot(); if (!f || S.saving) return;
  S.saving = true; emit();
  try {
    const added = await registerContexts(f);
    const sent = clone(f.graph);
    const res = await api.saveFlow(bot.id, f.id, { name: f.name, customerName: customerNameToSave(f.customerName), active: f.active, graph: sent, ...(force || !f.rev ? {} : { baseRev: f.rev }) });
    f.saved = sent; f.savedName = res.name; f.customerName = res.customerName ?? null; f.savedCustomerName = customerNameToSave(res.customerName); f.updated = res.updated; f.rev = res.rev; markDirty();
    const label = !f.live ? '초안 v1' : sameAsLive(f) ? '초안' : `초안 v${f.live.ver + 1}`;
    toast(`${label}${eulreul(label)} 저장했습니다.${f.live ? ` 운영 중인 v${f.live.ver}는 그대로입니다.` : ''}${added ? ` 변수 ${added}개를 함께 등록했습니다.` : ''}`);
  } catch (e) {
    if (isConflict(e)) { S.saving = false; askOverwrite('시나리오', f.name, () => void saveFlow(true)); return; }
    toast('저장하지 못했습니다: ' + message(e));
  }
  S.saving = false; emit();
}

export async function publishFlow(flowId: string, memo: string) {
  const f = flowById(flowId), bot = curBot(); if (!f || S.saving) return;
  S.saving = true; emit();
  try {
    await registerContexts(f);
    const sent = clone(f.graph);
    const res = await api.publishFlow(bot.id, f.id, { graph: sent, memo });
    const nf = toClientFlow(res.flow);
    f.live = nf.live; f.saved = sent; f.savedName = nf.name; f.savedCustomerName = nf.savedCustomerName; f.updated = nf.updated; f.rev = nf.rev; markDirtyOf(f);
    bot.history.unshift(res.publish);
    S.modal = null;
    toast(`「${f.name}」 v${res.publish.ver}${eulreul(String(res.publish.ver))} 공개했습니다. 이제 운영 중입니다.`);
    void refreshRelease();
  } catch (e) { toast('공개하지 못했습니다: ' + message(e)); }
  S.saving = false; emit();
}
function markDirtyOf(f: Flow) { f.dirty = gkey(f.graph) !== gkey(f.saved) || f.name !== f.savedName || customerNameDirty(f); }

export async function leave(saveFirst: boolean) {
  const m = S.modal; if (!m || m.kind !== 'leave' || m.busy) return;
  const what = m.what as UnsavedWhat, then = m.then as () => void;
  if (saveFirst) {
    m.busy = true; emit();
    await (what === 'flow' ? saveFlow() : what === 'skin' ? saveSettings() : saveDoc());
    m.busy = false;
    // 저장 대신 「다른 곳에서 먼저 저장」 창이 떴으면 그 창에 맡긴다
    if (S.modal !== m) return;
    // 저장하지 못했으면(서버 거절 · 검사 오류) 창을 닫지 않고 그 자리에 남는다 — 오류는 토스트 · 화면에 나온다
    if (stillUnsaved(what)) { m.error = '저장하지 못했습니다. 화면의 오류를 확인하세요.'; emit(); return; }
  } else if (what === 'flow') {
    const f = curFlow(); if (f) { f.graph = clone(f.saved); f.name = f.savedName; f.customerName = f.savedCustomerName || null; f.dirty = false; }
  } else if (what === 'skin') revertSettings();
  else closeDoc();
  S.modal = null; emit();
  then();
}

/* ── 흐름 목록 ── */
export async function createFlow(m: Record<string, string | number | null | undefined>): Promise<string | null> {
  const bot = curBot();
  let graph: Graph, name = String(m.name || '').trim(), aiPrompt: string | null = null;
  const kind: FlowKind = m.how === 'module' ? '모듈' : '일반';
  if (m.how === 'blank') { if (!name) return '이름을 넣어 주세요.'; const b = GB(); b.n('start', name, { intent: m.intent || '' }, 40, 60); graph = b.g; }
  else if (m.how === 'module') {
    // 모듈은 인텐트 없이 시작하고, 종료 노드의 결과 이름이 부르는 쪽의 출구가 된다
    if (!name) return '이름을 넣어 주세요.';
    const b = GB(), st = b.n('start', name, {}, 40, 60), end = b.n('end', '완료', { text: '', result: '완료' }, 320, 60);
    b.e(st, '다음', end); graph = b.g;
  }
  else if (m.how === 'tpl') { if (m.tpl == null) return '템플릿을 고르세요.'; const t = TEMPLATES[Number(m.tpl)]; graph = t.build(); startOf(graph)!.cfg.intent = m.intent || ''; name = name || t.name; }
  else if (m.how === 'ai') {
    const prompt = String(m.prompt || '').trim(); if (!prompt) return '요청 문장을 적어 주세요.';
    const r = AI_RECIPES.find((x) => x.test(prompt));
    name = name || (r ? r.name : '새 흐름') + ' (AI 초안)';
    const b = GB(); b.n('start', name, { intent: m.intent || '' }, 40, 60); graph = b.g; aiPrompt = prompt;
  } else if (m.how === 'import') {
    let o: { name?: string; graph?: Graph } & Partial<Graph>;
    try { o = JSON.parse(String(m.json || '')); } catch { return 'JSON 형식이 아닙니다. 내보낸 내용을 그대로 붙여 넣으세요.'; }
    const g = (o.graph || o) as Graph;
    if (!g || !Array.isArray(g.nodes) || !Array.isArray(g.edges)) return 'nodes·edges 가 있는 시나리오 JSON이 아닙니다.';
    if (!g.nodes.some((n) => n.type === 'start')) return '시작 노드가 없습니다.';
    const bad = g.nodes.find((n) => !TYPES[n.type]); if (bad) return `알 수 없는 노드 종류: ${bad.type}`;
    const map: Record<string, string> = {}; g.nodes.forEach((n) => { map[n.id] = newId('n'); });
    graph = { nodes: g.nodes.map((n) => ({ ...clone(n), id: map[n.id] })), edges: g.edges.filter((e) => map[e.from] && map[e.to]).map((e) => ({ id: newId('e'), from: map[e.from], port: e.port, to: map[e.to] })) };
    name = name || (o.name ? o.name + ' (가져옴)' : '가져온 흐름');
  } else return '시작 방법을 고르세요.';
  if (bot.flows.some((f) => f.name === name)) name += ' 2';
  try {
    const res = await api.createFlow(bot.id, { id: newId('f'), name, kind, active: true, graph });
    bot.flows.push(toClientFlow(res));
    S.modal = null;
    go('editor', res.id);
    if (aiPrompt) { ED.aiPrompt = aiPrompt; void aiGenerate(aiPrompt); }
    return null;
  } catch (e) { return message(e); }
}

export async function copyFlow(flowId: string) {
  const bot = curBot(), f = flowById(flowId); if (!f) return;
  const g = clone(f.saved), map: Record<string, string> = {};
  g.nodes.forEach((n) => { map[n.id] = newId('n'); n.id = map[n.id]; });
  g.edges.forEach((e) => { e.id = newId('e'); e.from = map[e.from]; e.to = map[e.to]; });
  try {
    const res = await api.createFlow(bot.id, { id: newId('f'), name: f.name + ' 복사본', kind: '일반', active: true, graph: g });
    bot.flows.push(toClientFlow(res)); toast(`「${res.name}」${eulreul(res.name)} 만들었습니다`);
  } catch (e) { toast('복사하지 못했습니다: ' + message(e)); }
}

export async function deleteFlow(flowId: string) {
  const bot = curBot(), f = flowById(flowId); if (!f) return;
  try { await api.deleteFlow(bot.id, f.id); bot.flows = bot.flows.filter((x) => x.id !== f.id); S.confirmDel = null; toast(`「${f.name}」${eulreul(f.name)} 지웠습니다`); void refreshRelease(); }
  catch (e) { toast('지우지 못했습니다: ' + message(e)); }
}

export async function toggleFlow(flowId: string, active: boolean) {
  const bot = curBot(), f = flowById(flowId); if (!f) return;
  f.active = active; emit();
  try {
    const saved = await api.saveFlow(bot.id, f.id, { active });
    f.updated = saved.updated; f.rev = saved.rev;
    // 끄는 것은 막지 않는다(급할 때 쓰는 것이라). 다만 공개된 다른 시나리오가 이리로 넘어오고 있으면 그 길이 어떻게 되는지 알려 준다
    const comers = active ? [] : bot.flows.filter((x) => x.id !== f.id && x.active && x.live && x.live.graph.nodes.some((n) => n.type === 'jump' && n.cfg.flow === f.id));
    toast(comers.length ? `「${f.name}」${eulreul(f.name)} 껐습니다. 「${comers.map((x) => x.name).join('」 · 「')}」에서 이리로 넘어오는 대화는 안내 문구로 끝납니다` : `「${f.name}」${eulreul(f.name)} ${active ? '켰' : '껐'}습니다`);
    emit(); void refreshRelease();
  } catch (e) { f.active = !active; emit(); toast('바꾸지 못했습니다: ' + message(e)); }
}

/** 보관 · 복원 — 보관하면 서버가 끄고, 복원해도 꺼진 채로 돌아온다(켜는 것은 [사용]으로) */
export async function archiveFlow(flowId: string, archived: boolean) {
  const bot = curBot(), f = flowById(flowId); if (!f) return;
  try {
    const saved = await api.saveFlow(bot.id, f.id, { archived });
    Object.assign(f, { archived: !!saved.archived, active: saved.active, updated: saved.updated, rev: saved.rev });
    toast(archived ? `「${f.name}」${eulreul(f.name)} 보관했습니다. 목록의 「보관」에서 복원할 수 있습니다` : `「${f.name}」${eulreul(f.name)} 복원했습니다. 꺼진 채이니 쓰려면 [사용]을 켜세요`);
    emit(); void refreshRelease();
  } catch (e) { toast((archived ? '보관하지' : '복원하지') + ' 못했습니다: ' + message(e)); }
}

/* ── 봇 ── */
export async function createBot(m: Record<string, unknown>): Promise<string | null> {
  const name = String(m.name || '').trim();
  if (!m.how) return '시작 방식을 고르세요.';
  if (!name) return '이름을 넣어 주세요.';
  const channels = (m.ch as string[] | undefined)?.length ? (m.ch as string[]) : ['웹 채팅'];
  let payload: Record<string, unknown>;
  if (m.how === 'copy') {
    const src = S.bots.find((b) => b.id === 'b1') || curBot();
    payload = {
      intents: src.intents, entities: src.entities, contexts: src.contexts, evals: src.evals,
      flows: src.flows.map((f): NewFlowPayload => ({ id: f.id, name: f.name, kind: f.kind, active: f.active, archived: f.archived, graph: f.saved, live: f.live ? { ver: f.live.ver, graph: f.live.graph } : undefined })),
    };
  } else {
    const flows = systemFlowPayloads(`안녕하세요, ${name}예요. 무엇을 도와드릴까요?`);
    if (m.how === 'cs') flows.push({ id: newId('f'), name: '본인 확인', kind: '일반' as FlowKind, active: true, graph: TEMPLATES[0].build() });
    payload = { intents: [], entities: [], contexts: [], evals: [], flows };
  }
  try {
    const res = await api.createBot({ name, desc: String(m.desc || '').trim(), channels, ...payload });
    S.bots.push(toClientBot(res));
    SETTINGS.saved[res.id] = res.settings;
    switchBot(res.id);
    S.modal = null; S.route = 'flows';
    toast(`「${name}」 봇을 만들었습니다`);
    return null;
  } catch (e) { return message(e); }
}

/** 변수 목록 저장 — 불러온 판을 실어 보내고, 다른 곳에서 먼저 저장했으면(409) 덮어쓸지 묻는다 */
async function patchContexts(contexts: Bot['contexts'], done: string, force = false) {
  const bot = curBot();
  try { const res = await api.patchBot(bot.id, { contexts, ...(force ? {} : contextsBase(bot.id)) }); noteRevs(res); toast(done); }
  catch (e) {
    if (isConflict(e)) { askOverwrite('변수 목록', bot.name, () => void patchContexts(contexts, done, true)); return; }
    toast('저장하지 못했습니다: ' + message(e));
  }
  emit();
}

/* ── 스킨 · 인트로(챗봇 페이지에 보이는 설정) ── */
export const savedSettings = (botId = S.botId): BotSettings | undefined => SETTINGS.saved[botId];
export const settingsDirty = (botId = S.botId) => !!SETTINGS.draft[botId] && JSON.stringify(SETTINGS.draft[botId]) !== JSON.stringify(SETTINGS.saved[botId]);
/** 지금 화면에 보여 줄 값 — 고치는 중이면 그 값, 아니면 저장된 값 */
export const settingsView = (botId = S.botId): BotSettings | undefined => SETTINGS.draft[botId] || SETTINGS.saved[botId];
export function editSettings(fn: (d: BotSettings) => void) {
  const id = S.botId, saved = SETTINGS.saved[id]; if (!saved) return;
  if (!SETTINGS.draft[id]) SETTINGS.draft[id] = clone(saved);
  fn(SETTINGS.draft[id]);
  emit();
}
export function revertSettings() { delete SETTINGS.draft[S.botId]; S.settingsError = ''; emit(); }
export async function saveSettings(force = false) {
  const id = S.botId, draft = SETTINGS.draft[id]; if (!draft || S.saving) return;
  S.saving = true; S.settingsError = ''; emit();
  try {
    const res = await api.patchBot(id, { settings: draft, ...(force || !SETTINGS.rev[id] ? {} : { settingsBaseRev: SETTINGS.rev[id] }) });
    SETTINGS.saved[id] = res.settings; SETTINGS.rev[id] = res.settingsRev; delete SETTINGS.draft[id];
    await refreshRelease(id);
    // 저장은 설계 서비스에 된 것이고, 고객 화면에 나가려면 대화 실행 서비스가 릴리스를 받아야 한다 — 못 받았으면 저장한 자리에서 알려 준다
    toast(RELEASES[id]?.pending ? '저장했습니다. 다만 대화 실행 서비스에 아직 반영되지 않았습니다 — 화면 위의 안내를 확인하세요.' : '스킨 · 인트로를 저장했습니다. 챗봇 페이지를 새로 열면 바뀐 모습으로 보입니다.');
  } catch (e) {
    if (isConflict(e)) { S.saving = false; askOverwrite('스킨 · 인트로', curBot().name, () => void saveSettings(true)); return; }
    S.settingsError = message(e);
  }
  S.saving = false; emit();
}

/**
 * 로고 올리기(file) · 지우기(null) — 스킨 저장과 따로 바로 저장된다. 고치던 다른 칸(draft)은 그대로 두고
 * 서버가 돌려준 로고와 새 판만 받아 넣는다. 판이 틀리면(409) 덮어쓸지 묻는다. 실패 문장(422 등)을 돌려준다
 */
export async function changeLogo(file: File | null, force = false): Promise<string> {
  const id = S.botId;
  try {
    const rev = force ? undefined : SETTINGS.rev[id];
    const res = file ? await api.uploadLogo(id, file, rev) : await api.deleteLogo(id, rev);
    const logo = res.settings.skin.logo;
    const draft = SETTINGS.draft[id];
    if (draft) { if (logo) draft.skin.logo = logo; else delete draft.skin.logo; }
    SETTINGS.saved[id] = res.settings; SETTINGS.rev[id] = res.settingsRev;
    await refreshRelease(id);
    toast(file ? '로고를 올렸습니다. 챗봇 페이지를 새로 열면 보입니다.' : '로고를 지웠습니다. 챗봇 머리글에는 봇 이름만 보입니다.');
    emit();
    return '';
  } catch (e) {
    if (isConflict(e)) { askOverwrite('로고', curBot().name, () => void changeLogo(file, true)); return ''; }
    return message(e);
  }
}

/* ── 인텐트 · 엔터티 · 추론 기준 ──
   화면에서 먼저 바꾸지 않고, 서버가 받아 준 값으로 바꾼다 — 새 예시가 「학습 전」인지 같은 것은 서버가 정한다. */
async function saveNlu(patch: Parameters<typeof api.patchBot>[1], done: string, force = false): Promise<boolean> {
  const bot = curBot();
  try {
    const res = await api.patchBot(bot.id, { ...patch, ...(force || !REV.nlu[bot.id] ? {} : { nluBaseRev: REV.nlu[bot.id] }) });
    Object.assign(bot, { intents: res.intents, entities: res.entities, nlu: res.nlu }); noteRevs(res);
    if (bot.evalRun) void runEval();
    toast(done);
    void refreshRelease();
    return true;
  } catch (e) {
    // 다른 탭 · 다른 사람이 먼저 인텐트 · 엔터티를 저장했다 — 이 탭의 목록으로 덮어쓸지 묻는다
    if (isConflict(e)) { askOverwrite('인텐트 · 엔터티', bot.name, () => void saveNlu(patch, done, true)); return false; }
    toast('저장하지 못했습니다: ' + message(e)); return false;
  }
}
const withIntent = (name: string, fn: (it: Intent) => void): Intent[] => clone(curBot().intents).map((it) => { if (it.name === name) fn(it); return it; });

export const untrainedCount = (intents: Intent[] = curBot().intents) => intents.reduce((a, i) => a + i.examples.filter((e) => !e.trained).length, 0);

export function addIntent(name: string, desc: string): Promise<boolean> {
  const n = name.trim();
  return saveNlu({ intents: [...curBot().intents, { name: n, desc: desc.trim(), examples: [], slots: [], answer: '' }] }, `「${n}」 인텐트를 만들었습니다`);
}
export function removeIntent(name: string): Promise<boolean> {
  return saveNlu({ intents: curBot().intents.filter((i) => i.name !== name) }, `「${name}」 인텐트를 지웠습니다`);
}
export function addExample(intentName: string, text: string): Promise<boolean> {
  const t = text.trim(), it = curBot().intents.find((i) => i.name === intentName);
  if (!it || !t) return Promise.resolve(false);
  if (it.examples.some((e) => e.text === t)) { toast('이미 있는 예시입니다'); return Promise.resolve(false); }
  return saveNlu({ intents: withIntent(intentName, (x) => { x.examples.push({ text: t, trained: false }); }) }, `「${t}」${eulreul(t)} 「${intentName}」 예시로 넣었습니다. [학습]을 눌러야 반영됩니다`);
}
export function removeExample(intentName: string, text: string): Promise<boolean> {
  return saveNlu({ intents: withIntent(intentName, (x) => { x.examples = x.examples.filter((e) => e.text !== text); }) }, '예시를 지웠습니다');
}
export function updateIntent(intentName: string, change: Partial<Pick<Intent, 'desc' | 'slots' | 'answer'>>, done: string): Promise<boolean> {
  return saveNlu({ intents: withIntent(intentName, (x) => { Object.assign(x, change); }) }, done);
}
/** 거절 · 범위 밖 표시 켜기 · 끄기 — 켤 때는 지금 칸의 간편 답변과 함께 저장한다(서버가 답 없는 거절을 받지 않으므로) */
export function setIntentRefuse(intentName: string, on: boolean, answer: string): Promise<boolean> {
  return saveNlu({ intents: withIntent(intentName, (x) => { withRefuse(x, on); if (on) x.answer = answer; }) }, on ? '거절 · 범위 밖으로 표시했습니다' : '거절 · 범위 밖 표시를 껐습니다');
}
export function saveEntities(entities: Entity[], done: string): Promise<boolean> { return saveNlu({ entities }, done); }
export function saveThresholds(ok: number, ask: number): Promise<boolean> { return saveNlu({ nlu: { ok, ask } }, '추론 기준을 저장했습니다'); }

/** [학습] — 서버가 예시 문장을 모두 학습된 것으로 바꾼다. 그 뒤로 테스트와 챗봇 페이지에 반영된다. */
export async function trainBot() {
  const bot = curBot(); if (S.saving) return;
  const n = untrainedCount(bot.intents);
  S.saving = true; emit();
  try {
    const res = await api.trainBot(bot.id);
    Object.assign(bot, { intents: res.intents, entities: res.entities, nlu: res.nlu }); noteRevs(res);
    if (bot.evalRun) void runEval();
    SESS.test = null;
    toast(n ? `학습했습니다 — 예시 ${n}개가 새로 반영됐습니다` : '학습했습니다');
    void refreshRelease();
  } catch (e) { toast('학습하지 못했습니다: ' + message(e)); }
  S.saving = false; emit();
}

export function registerContext(key: string) {
  const bot = curBot();
  if (!isRegistered(bot, key)) bot.contexts.push({ name: key, desc: botVarUsage(bot)[key]?.label || key, group: '새로 등록' });
  void patchContexts(bot.contexts, `「${key}」를 변수 목록에 등록했습니다`);
}
export function registerAllContexts() {
  const bot = curBot(), use = botVarUsage(bot);
  Object.keys(use).filter((k) => !isRegistered(bot, k) && use[k].made.length).forEach((k) => bot.contexts.push({ name: k, desc: use[k].label, group: '새로 등록' }));
  void patchContexts(bot.contexts, '모두 등록했습니다');
}
export function registerFlowContexts() {
  const f = curFlow(); if (!f) return;
  const bot = curBot(), add = unregistered(f);
  bot.contexts.push(...add);
  void patchContexts(bot.contexts, `변수 ${add.length}개를 등록했습니다`);
}

/** 평가 세트를 대화 실행 서비스의 엔진으로 돌린다. 실패하면 그 이유를 알리고 지난 결과는 그대로 둔다 */
export async function runEval(): Promise<boolean> {
  const bot = curBot();
  try {
    const results = await classifyNow(bot.evals.map(([q]) => q), bot);
    bot.evalRun = bot.evals.map(([q, expect], i) => ({ q, expect, ok: expectOk(results[i], expect), got: results[i].label }));
    emit();
    return true;
  } catch (e) {
    toast('평가를 돌리지 못했습니다: ' + message(e));
    return false;
  }
}

/* ── 말로 만들기 ── */
let aiTimers: ReturnType<typeof setTimeout>[] = [];
/**
 * 문장으로 시나리오 초안을 만든다. 설계 서비스가 언어 모델로 만들고 공개 검사로 본 뒤(막히면 오류를 넣어 다시 만듦) 돌려준다.
 * 언어 모델 키가 없으면(503) 정해 둔 예시(AI_RECIPES)로 만든다 — 그때는 기록 첫 줄에 그렇다고 적는다.
 */
export async function aiGenerate(prompt: string) {
  aiTimers.forEach(clearTimeout); aiTimers = [];
  const f = curFlow(), botId = S.botId;
  ED.aiBusy = true; ED.aiLog = [['ok', '언어 모델에게 요청했습니다 — 만들고 검사하는 데 수십 초 걸릴 수 있습니다']]; ED.tab = 'ai'; emit();
  try {
    const tools = allParts().map((p) => ({ id: p.id, name: p.name, desc: p.desc, inputs: p.inputs, outputs: p.outputs, results: p.results }));
    const draft = await api.aiDraft(botId, { prompt, tools });
    ED.aiLog = [...draft.log, ['ok', `만든 모델: ${draft.model}`]];
    if (f && curFlow() === f) {
      pushUndo();
      const g = normalizeGraph(draft.graph);
      autoLayout(g);
      f.graph = g;
      markDirty();
    }
  } catch (e) {
    if ((e as { status?: number }).status === 503) { aiRecipe(prompt); return; }
    ED.aiLog.push(['err', '만들지 못했습니다: ' + message(e)]);
  }
  ED.aiBusy = false; ED.sel = null; SESS.test = null; ED.fitPending = true;
  emit();
}

/** 언어 모델 키가 없을 때 — 정해 둔 예시 문장만 동작하는 레시피로 만든다(예전 동작) */
function aiRecipe(prompt: string) {
  const recipe = AI_RECIPES.find((r) => r.test(prompt));
  const counts = (text: string) => text.replace('{tools}', String(allParts().length)).replace('{intents}', String(curBot().intents.length));
  const lines: [string, string][] = [['warn', '언어 모델 키가 없어 정해 둔 예시로 만듭니다(실제 언어 모델이 아님)'], ...(recipe ? recipe.log : [['ok', READ_LINE], ['warn', '지금은 예시 문장(예약 변경·환불)만 실제로 만듭니다. 시작 노드만 남겼습니다']] as [string, string][]).map(([tone, text]): [string, string] => [tone, counts(text)])];
  ED.aiLog = [];
  lines.forEach((l, i) => aiTimers.push(setTimeout(() => {
    ED.aiLog.push(l);
    if (i === lines.length - 1) {
      const f = curFlow();
      if (f) {
        pushUndo();
        if (recipe) f.graph = recipe.build();
        else { const b = GB(); b.n('start', f.name, { intent: startOf(f.graph)?.cfg.intent || '' }, 40, 60); f.graph = b.g; }
        markDirty();
      }
      ED.aiBusy = false; ED.sel = null; SESS.test = null; ED.fitPending = true;
    }
    emit();
  }, 320 * (i + 1))));
}
export function aiAnswer(nodeId: string, port: string, how: string) {
  if (!how) return;
  let fellBack = false;
  mutate((f) => { fellBack = !applyAiAnswer(f, nodeId, port, how as 'handoff' | 'retry' | 'end'); });
  if (fellBack) toast('앞에 입력 폼이 없어 「안내하고 끝내기」로 처리했습니다');
}
export function aiFix() {
  const f = curFlow(), n = selNode(); if (!f || !n) return;
  pushUndo();
  const msg = applyAiFix(f, n, ED.fixText);
  if (msg) { ED.fixMsg = msg; markDirty(); }
  else { ED.undo.pop(); ED.fixMsg = '지금은 「법인이면 담당자 휴대폰도 받아 줘」(입력 폼), 「취소 수수료 안내를 넣어 줘」(출구가 있는 노드)만 동작합니다.'; }
  emit();
}
export function missingToHandoff() {
  const n = selNode(); if (!n || !n.missing) return;
  const missing = n.missing;
  mutate((f) => {
    n.type = 'handoff';
    n.cfg = { message: `「${missing}」${eunneun(missing)} 상담사가 처리해 드릴게요. 고르신 내용을 함께 넘겨 드려요.`, pass: Object.keys(allVars(f)).filter((k) => ['member_no', 'selected_reservation_no'].includes(k)) };
    n.title = '상담사 연결'; n.aiNote = `「${missing}」 도구가 없어 상담사 연결로 바꿨습니다`; delete n.missing;
  });
}

/* ── 테스트 대화 — 대화 실행 서비스의 미리보기 세션(R4). 화면은 보낸 것과 받은 것만 그린다 ── */
export function testSession(): TestSession {
  return SESS.test && SESS.test.botId === S.botId ? SESS.test : startTest(ED.testFrom === 'flow' ? S.flowId : null, ED.toolResults);
}
export function restartTest(from?: 'flow' | 'bot') { if (from) ED.testFrom = from; SESS.test = null; testSession(); emit(); }
/** 시험 상황 — 다음 입력부터 쓴다 */
export function setToolResult(part: string, value: string) { ED.toolResults[part] = value; emit(); }

export const chat = {
  say(t: TestSession, text: string) { if (text.trim()) void sendTest(t, sayInput(t, text), ED.toolResults); },
  choose(t: TestSession, label: string) { void sendTest(t, { type: 'choice', label }, ED.toolResults); },
  submit(t: TestSession, values: Record<string, string>) { void sendTest(t, { type: 'form', values }, ED.toolResults); },
  step(t: TestSession, step: number, values: Record<string, string>) { void sendTest(t, { type: 'form_step', step, values }, ED.toolResults); },
  exit(t: TestSession) { void sendTest(t, { type: 'form_exit' }, ED.toolResults); },
  sendCode(t: TestSession, field: string, phone: string) { void sendTest(t, { type: 'send_code', field, phone }, ED.toolResults); },
  checkCode(t: TestSession, field: string, code: string) { void sendTest(t, { type: 'check_code', field, code }, ED.toolResults); },
  /** 입력 폼의 목록 줄 고르기 · 본인인증 시작 · 상태 알림 */
  formInput(t: TestSession, input: Extract<PreviewInput, { type: 'form_pick' | 'idv_start' | 'idv_status' }>) { void sendTest(t, input, ED.toolResults); },
  pick(t: TestSession, index: number) { void sendTest(t, { type: 'pick', index }, ED.toolResults); },
  /** 입력 폼 API 항목의 보기 조회 — 반영되면 true */
  options(t: TestSession, field: string, values: Record<string, string>) { return loadTestOptions(t, field, values, ED.toolResults); },
  address(t: TestSession, field: string, query: string) { return loadTestAddress(t, field, query, ED.toolResults); },
};

/**
 * 등록 API 도구를 저장한다(봇 설정의 tools). 스킨 · 인트로는 저장된 값 그대로 함께 보낸다.
 * 저장하면 새 릴리스가 생겨 대화 실행 서비스가 새 정의로 부른다. 실패하면 사람이 읽을 문장을 돌려준다.
 */
export async function saveTools(tools: ApiTool[], retried = false): Promise<string | null> {
  const id = S.botId, saved = SETTINGS.saved[id];
  if (!saved) return '설정을 아직 불러오지 못했습니다.';
  try {
    // 스킨 · 인트로는 서버가 통째로 바꾸므로 불러온 판을 실어 보낸다 — 다른 탭이 먼저 스킨을 저장했으면 409 로 막혀 되돌리지 않는다
    const res = await api.patchBot(id, { settings: { skin: saved.skin, intro: saved.intro, tools }, ...(SETTINGS.rev[id] ? { settingsBaseRev: SETTINGS.rev[id] } : {}) });
    SETTINGS.saved[id] = res.settings; SETTINGS.rev[id] = res.settingsRev;
    curBot().tools = res.settings.tools ?? [];
    await refreshRelease(id);
    toast('API 도구를 저장했습니다. 시나리오의 「도구 호출」 노드에서 고를 수 있습니다.');
    emit();
    return null;
  } catch (e) {
    // 그때는 서버의 지금 스킨 · 인트로를 받아 와 도구만 얹어 한 번 더 보낸다(도구 칸은 이 화면만 고친다)
    if (isConflict(e) && !retried) {
      const fresh = await freshBot(id).catch(() => undefined);
      if (fresh) { SETTINGS.saved[id] = fresh.settings; SETTINGS.rev[id] = fresh.settingsRev; return saveTools(tools, true); }
    }
    return message(e);
  }
}
