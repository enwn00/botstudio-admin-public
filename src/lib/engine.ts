// 대화 실행 엔진. botstudio-admin(테스트 탭)과 botstudio-chat(채팅창)에 같은 사본이 있다 — 고칠 때는 두 곳을 같이 고친다.
// 시나리오 중간에 온 질문은 문서로 답하고 하던 단계로 돌아온다.
import { ENDABLE, partById, searchDocs, type Reservation } from './catalog';
import { edgeFrom, startOf } from './graph';
import { eulreul, eunneun, iga } from './josa';
import { branchTrue, classify, evalRow, type Branch } from './rules';
import { curBot, flowById } from './store';
import type { Flow, GNode, Graph } from './types';

export interface Msg {
  who: 'me' | 'bot' | 'sys' | 'form' | 'list';
  text?: string;
  via?: string;
  src?: string;
  tone?: 'warn' | 'err';
  replies?: string[];
  flow?: string;
  node?: string;
  values?: Record<string, string>;
  errors?: Record<string, string>;
  verify?: Record<string, { sent?: boolean; ok?: boolean; tries?: number; code?: string }>;
  items?: Reservation[];
  chosen?: number | null;
  done?: boolean;
  abandoned?: boolean;
}

export interface Session {
  id: 'test' | 'phone';
  msgs: Msg[];
  vars: Record<string, unknown>;
  wait: { type: 'choice' | 'form' | 'list'; flow: string; node: string; m: number } | null;
  at: { flow: string; node: string } | null;
  trace: { kind: string; text: string }[];
  ended: boolean;
  version: 'draft' | 'live';
  toolResults: Record<string, string>;
}

export function newSession(id: Session['id'], version: Session['version'], toolResults: Record<string, string>): Session {
  return { id, msgs: [], vars: {}, wait: null, at: null, trace: [], ended: false, version, toolResults };
}

const gOf = (s: Session, f: Flow): Graph => (s.version === 'live' && f.live ? f.live.graph : f.graph);
const say = (s: Session, who: Msg['who'], text: string, extra?: Partial<Msg>) => { s.msgs.push({ who, text, ...extra }); };
const tr = (s: Session, kind: string, text: string) => { s.trace.push({ kind, text }); };
const fill = (s: Session, t: unknown) => String(t || '').replace(/\{([a-z_][a-z0-9_]*)\}/g, (_m, k: string) => {
  const v = s.vars[k];
  return v == null || v === '' ? '(값 없음)' : Array.isArray(v) ? v.length + '건' : String(v);
});

export function sessStart(s: Session, flowId: string | null) {
  Object.assign(s, { msgs: [], vars: { sys_channel: '웹 채팅', sys_today: '2026-11-12' }, wait: null, at: null, trace: [], ended: false });
  const bot = curBot();
  const f = flowId ? flowById(flowId) : bot.flows.find((x) => x.kind === '시작' && x.active);
  if (!f) { say(s, 'sys', '시작 인사 흐름이 없어요.', { tone: 'warn' }); return; }
  if (s.version === 'live' && !f.live) say(s, 'sys', `「${f.name}」${eunneun(f.name)} 아직 공개 전이라 초안으로 실행해요.`, { tone: 'warn' });
  tr(s, '시작', `「${f.name}」`);
  const st = startOf(gOf(s, f));
  if (!st) { say(s, 'sys', '시작 노드가 없어요.', { tone: 'err' }); return; }
  run(s, f.id, st.id);
}

type StepResult = { port?: string; wait?: boolean; end?: boolean; jump?: string };

function run(s: Session, flowId: string, nodeId: string) {
  s.ended = false; // 새로 달리기 시작하면 「끝남」 표시를 지운다
  let flow = flowById(flowId)!;
  let g = gOf(s, flow);
  let node = g.nodes.find((n) => n.id === nodeId);
  let guard = 0;
  while (node) {
    if (++guard > 60) { say(s, 'sys', '60단계를 넘었어요. 같은 곳을 맴도는 연결이 없는지 확인해 주세요.', { tone: 'err' }); s.ended = true; return; }
    s.at = { flow: flow.id, node: node.id };
    const r: StepResult = step(s, flow, node);
    if (r.wait) return;
    if (r.end) { s.wait = null; s.ended = true; return; }
    if (r.jump) {
      const f2 = flowById(r.jump);
      if (!f2) { say(s, 'sys', '넘어갈 흐름이 없어요.', { tone: 'err' }); s.ended = true; return; }
      tr(s, '이동', `「${flow.name}」 → 「${f2.name}」`);
      flow = f2; g = gOf(s, flow); node = startOf(g); continue;
    }
    tr(s, '출구', `${node.title} → ${r.port}`);
    const e = edgeFrom(g, node.id, r.port!);
    if (!e) {
      if (!(ENDABLE[node.type] || []).includes(r.port!)) say(s, 'sys', `「${node.title}」의 「${r.port}」 출구가 비어 있어 대화가 끝났어요.`, { tone: 'warn' });
      s.wait = null; s.ended = true; return;
    }
    node = g.nodes.find((n) => n.id === e.to);
  }
}

function follow(s: Session, flowId: string, nodeId: string, port: string) {
  const flow = flowById(flowId)!, g = gOf(s, flow), node = g.nodes.find((n) => n.id === nodeId)!;
  tr(s, '출구', `${node.title} → ${port}`);
  const e = edgeFrom(g, nodeId, port);
  if (!e) { say(s, 'sys', `「${node.title}」의 「${port}」 출구가 비어 있어 대화가 끝났어요.`, { tone: 'warn' }); s.wait = null; s.ended = true; return; }
  run(s, flowId, e.to);
}

function step(s: Session, flow: Flow, n: GNode): StepResult {
  const c = n.cfg || {};
  const via = `${flow.name} › ${n.title}`;
  switch (n.type) {
    case 'start': return { port: '다음' };
    case 'message': say(s, 'bot', fill(s, c.text), { via }); return { port: '다음' };
    case 'choice':
      say(s, 'bot', fill(s, c.text), { via, replies: (c.options || []).map((o: { label: string }) => o.label) });
      s.wait = { type: 'choice', flow: flow.id, node: n.id, m: s.msgs.length - 1 }; return { wait: true };
    case 'form':
      s.msgs.push({ who: 'form', flow: flow.id, node: n.id, values: {}, errors: {}, verify: {}, done: false });
      s.wait = { type: 'form', flow: flow.id, node: n.id, m: s.msgs.length - 1 }; return { wait: true };
    case 'condition': {
      const b = (c.branches || []).find((x: Branch) => branchTrue(x, s.vars));
      tr(s, '조건', b ? `「${b.name}」 맞음` : '맞는 분기 없음 → 그 외');
      return { port: b ? b.name : '그 외' };
    }
    case 'tool': {
      const part = partById(c.part);
      if (!part) { say(s, 'sys', `「${n.title}」에 도구가 없어 실행할 수 없어요.`, { tone: 'err' }); return { end: true }; }
      const miss = part.inputs.find((i) => i.req && !(c.inputs || {})[i.label]);
      if (miss) { say(s, 'sys', `「${n.title}」의 입력 「${miss.label}」${iga(miss.label)} 연결되지 않아 부를 수 없어요(검사 오류).`, { tone: 'err' }); return { end: true }; }
      const res = s.toolResults[part.id] || '성공';
      const sent = part.inputs.filter((i) => (c.inputs || {})[i.label]).map((i) => `${i.label}=${s.vars[c.inputs[i.label]] ?? '(없음)'}`).join(', ');
      tr(s, '도구', `${part.name}(${sent}) → ${res}`);
      if (res === '성공') Object.assign(s.vars, part.mock(s.vars));
      else if (part.id === 'reservation_list' && res === '대상 없음') Object.assign(s.vars, { reservations: [], reservation_count: 0 });
      return { port: res };
    }
    case 'list': {
      const data = s.vars[c.source];
      if (!Array.isArray(data) || !data.length) return { port: '0건' };
      s.msgs.push({ who: 'list', flow: flow.id, node: n.id, items: data as Reservation[], chosen: null, done: false });
      s.wait = { type: 'list', flow: flow.id, node: n.id, m: s.msgs.length - 1 }; return { wait: true };
    }
    case 'doc': {
      const d = searchDocs(String(s.vars.sys_utterance || ''), Number(c.threshold) || 0.75, c.sources);
      if (d) { s.vars.rag_answer = d.answer; say(s, 'bot', d.answer, { src: `${d.name} ${d.where} · 유사도 ${d.score}`, via }); tr(s, '문서', `${d.name} (${d.score})`); return { port: '답함' }; }
      tr(s, '문서', `근거 없음(기준 ${c.threshold})`); return { port: '근거 없음' };
    }
    case 'handoff': {
      const res = s.toolResults.handoff || '연결됨';
      if (res === '연결됨') {
        say(s, 'bot', fill(s, c.message), { via });
        say(s, 'sys', '상담사 연결 · 넘긴 값: ' + (((c.pass || []) as string[]).map((k) => `${k}=${s.vars[k] ?? '(없음)'}`).join(', ') || '없음'));
      }
      return { port: res };
    }
    case 'set': s.vars[c.key] = fill(s, c.value); tr(s, '값', `${c.key} = ${s.vars[c.key]}`); return { port: '다음' };
    case 'jump': return { jump: c.flow };
    case 'end':
      if (c.text) say(s, 'bot', fill(s, c.text), { via });
      say(s, 'sys', `대화 끝 · 「${flow.name}」`); return { end: true };
  }
  return { end: true };
}

function resumePending(s: Session) {
  const w = s.wait; if (!w) return;
  if (w.type === 'choice') { const m = s.msgs[w.m]; say(s, 'bot', '이어서 골라 주세요.', { via: '하던 단계로', replies: m.replies }); w.m = s.msgs.length - 1; return; }
  const m = s.msgs[w.m];
  s.msgs.splice(w.m, 1);
  say(s, 'bot', w.type === 'form' ? '이어서 입력해 주세요.' : '이어서 골라 주세요.', { via: '하던 단계로' });
  s.msgs.push(m);
  w.m = s.msgs.length - 1;
}

function abandon(s: Session) {
  const w = s.wait; if (!w) return;
  const m = s.msgs[w.m];
  if (m && (m.who === 'form' || m.who === 'list')) { m.done = true; m.abandoned = true; }
  s.wait = null;
  tr(s, '중단', '다른 흐름으로 바뀜');
}

export function choose(s: Session, label: string, typed = false) {
  const w = s.wait; if (!w || w.type !== 'choice') return;
  const n = gOf(s, flowById(w.flow)!).nodes.find((x) => x.id === w.node)!;
  if (!typed) say(s, 'me', label);
  if (n.cfg.saveTo) s.vars[n.cfg.saveTo] = label;
  s.wait = null;
  follow(s, w.flow, w.node, label);
}

/** 고객이 글을 쳤을 때 — 보기 → 상담사 → 인텐트 → (대기 중이면) 문서 답 후 복귀 → (아니면) 「못 알아들었을 때」 흐름(kind '폴백'). */
export function userText(s: Session, raw: string) {
  const text = String(raw).trim(); if (!text) return;
  say(s, 'me', text);
  s.vars.sys_utterance = text;
  const bot = curBot(), w = s.wait;
  if (w && w.type === 'choice') {
    const n = gOf(s, flowById(w.flow)!).nodes.find((x) => x.id === w.node)!;
    const opt = (n.cfg.options || []).find((o: { label: string }) => o.label === text || text.includes(o.label));
    if (opt) { choose(s, opt.label, true); return; }
  }
  const c = classify(text, bot);
  tr(s, '나누기', `「${text}」 → ${c.label}`);
  if (c.kind === 'handoff') {
    const hf = bot.flows.find((f) => f.kind === '상담사' && f.active);
    if (w) abandon(s);
    if (hf) { run(s, hf.id, startOf(gOf(s, hf))!.id); return; }
    say(s, 'sys', '상담사 연결 흐름이 없어요.', { tone: 'warn' }); return;
  }
  if (c.kind === 'intent' && c.flow) {
    if (w && w.flow === c.flow.id) { say(s, 'bot', `지금 「${c.flow.name}」${eulreul(c.flow.name)} 진행하고 있어요.`, { via: '나누기' }); resumePending(s); return; }
    if (w) abandon(s);
    run(s, c.flow.id, startOf(gOf(s, c.flow))!.id); return;
  }
  if (w) {
    if (c.kind === 'doc') say(s, 'bot', c.doc.answer, { src: `${c.doc.name} ${c.doc.where} · 유사도 ${c.doc.score}`, via: '문서 검색 · 하던 단계는 그대로' });
    else if (w.type === 'choice') {
      if (edgeFrom(gOf(s, flowById(w.flow)!), w.node, '그 외')) { s.wait = null; follow(s, w.flow, w.node, '그 외'); return; }
      say(s, 'bot', '보기에서 골라 주세요.', { via: '나누기' });
    } else say(s, 'bot', '문서에서 근거를 찾지 못해서 답하지 않을게요. 하던 단계를 이어 가시거나 「상담사」라고 입력해 주세요.', { via: '근거 없음 · 답하지 않음' });
    resumePending(s); return;
  }
  const fb = bot.flows.find((f) => f.kind === '폴백' && f.active);
  if (fb) { run(s, fb.id, startOf(gOf(s, fb))!.id); return; }
  say(s, 'bot', '잘 이해하지 못했어요.');
}

/* ── 입력 폼 · 목록 ── */
const maskPhone = (p: string) => (p.length === 11 ? `${p.slice(0, 3)}-****-${p.slice(7)}` : p);
const maskBiz = (b: string) => (b.length === 10 ? `${b.slice(0, 3)}-${b.slice(3, 5)}-*****` : b);

export function formNodeOf(s: Session, m: Msg): GNode | undefined {
  const f = flowById(m.flow!); return f ? gOf(s, f).nodes.find((x) => x.id === m.node) : undefined;
}

export function fieldVisible(field: { visible?: { target: string; op: string; value: string } | null }, values: Record<string, string>, s: Session): boolean {
  if (!field.visible || !field.visible.target) return true;
  return evalRow({ target: field.visible.target, op: field.visible.op, value: field.visible.value }, { ...s.vars, ...values });
}

type Field = { key: string; label: string; type: string; required?: boolean; options?: string[]; visible?: { target: string; op: string; value: string } | null };

export function submitForm(s: Session, mi: number) {
  const m = s.msgs[mi], n = formNodeOf(s, m); if (!n) return;
  m.errors = {};
  const vis = (n.cfg.fields as Field[]).filter((f) => fieldVisible(f, m.values!, s));
  vis.forEach((f) => {
    const v = String(m.values![f.key] || '').trim();
    if (f.type === 'phone_verify') { if (!(m.verify![f.key] || {}).ok) m.errors![f.key] = '휴대폰 인증을 마쳐 주세요.'; return; }
    if (f.required && !v) { m.errors![f.key] = ['radio', 'select'].includes(f.type) ? '하나를 골라 주세요.' : `${f.label}${eulreul(f.label)} 입력해 주세요.`; return; }
    if (f.type === 'bizno' && v && !/^\d{10}$/.test(v.replace(/-/g, ''))) m.errors![f.key] = '숫자 10자리로 입력해 주세요.';
    if (f.type === 'number' && v && !/^\d+$/.test(v)) m.errors![f.key] = '숫자만 입력해 주세요.';
  });
  if (Object.keys(m.errors).length) return;
  const shown: string[] = [];
  vis.forEach((f) => {
    let v = String(m.values![f.key] || '').trim();
    if (f.type === 'phone_verify') { v = maskPhone(v.replace(/-/g, '')); s.vars[f.key + '_verified'] = '예'; }
    if (f.type === 'bizno') v = maskBiz(v.replace(/-/g, ''));
    s.vars[f.key] = v; shown.push(v);
  });
  tr(s, '저장', vis.map((f) => f.key).join(', ') + ' (개인정보는 가려서 저장)');
  m.done = true; say(s, 'me', shown.join(' · ')); s.wait = null;
  follow(s, m.flow!, m.node!, '완료');
}

export function exitForm(s: Session, mi: number) {
  const m = s.msgs[mi]; m.done = true; say(s, 'me', '나가기'); s.wait = null; follow(s, m.flow!, m.node!, '나가기');
}

export function sendCode(s: Session, mi: number, key: string) {
  const m = s.msgs[mi], v = String(m.values![key] || '').replace(/-/g, '');
  if (!/^010\d{8}$/.test(v)) m.errors![key] = '010으로 시작하는 11자리 번호를 넣어 주세요.';
  else { delete m.errors![key]; m.verify![key] = { sent: true, ok: false, tries: (m.verify![key] || {}).tries || 0, code: '' }; tr(s, '인증', '인증번호 발송(시험용)'); }
}

export function checkCode(s: Session, mi: number, key: string) {
  const m = s.msgs[mi], vs = m.verify![key];
  if (vs.code === '123456') { vs.ok = true; delete m.errors![key]; tr(s, '인증', '확인 완료'); return; }
  vs.tries = (vs.tries || 0) + 1; vs.code = '';
  if (vs.tries >= 3) { m.done = true; s.wait = null; tr(s, '인증', '3회 실패'); follow(s, m.flow!, m.node!, '인증 3회 실패'); }
  else m.errors![key] = '인증번호가 맞지 않아요.';
}

export function pickItem(s: Session, mi: number, j: number) {
  const m = s.msgs[mi], it = m.items![j];
  const n = gOf(s, flowById(m.flow!)!).nodes.find((x) => x.id === m.node)!;
  m.chosen = j; m.done = true;
  if (n.cfg.saveTo) s.vars[n.cfg.saveTo] = it.no;
  say(s, 'me', `${it.branch} ${it.room} · ${it.when}`);
  s.wait = null;
  follow(s, m.flow!, m.node!, '고름');
}
