'use client';

import { useEffect, useRef } from 'react';
import { createBot, createFlow, leave, publishFlow, resetDemo } from '@/lib/actions';
import { AI_EXAMPLES, AI_RECIPES } from '@/lib/ai';
import { TEMPLATES } from '@/lib/graph';
import { classified, expectOk } from '@/lib/preview';
import { moduleUsers, problems } from '@/lib/rules';
import { S, curBot, curFlow, emit, flowById, toast, type ModalState } from '@/lib/store';
import type { Flow, GNode } from '@/lib/types';
import { ErrLine } from './Chat';
import { channelLabel } from '@/lib/links';
import { customerNameChange, customerNameToSave } from '@/lib/customerName';

const close = () => { S.modal = null; emit(); };
const setM = (patch: Record<string, unknown>) => { if (S.modal) { Object.assign(S.modal, patch); emit(); } };

/** 운영 중 버전과 지금 그래프의 차이 — 위치만 바뀐 노드는 바뀐 것으로 세지 않는다. */
function diffOf(f: Flow) {
  const a = f.live ? f.live.graph : { nodes: [], edges: [] }, b = f.graph;
  const strip = (n: GNode) => JSON.stringify({ ...n, x: 0, y: 0 });
  const added = b.nodes.filter((n) => !a.nodes.some((x) => x.id === n.id));
  const removed = a.nodes.filter((n) => !b.nodes.some((x) => x.id === n.id));
  const changed = b.nodes.filter((n) => { const o = a.nodes.find((x) => x.id === n.id); return o && strip(o) !== strip(n); });
  const ek = (e: { from: string; port: string; to: string }) => `${e.from}|${e.port}|${e.to}`;
  const edges = b.edges.filter((e) => !a.edges.some((x) => ek(x) === ek(e))).length + a.edges.filter((e) => !b.edges.some((x) => ek(x) === ek(e))).length;
  return { added, removed, changed, edges };
}

export default function Modals() {
  const m = S.modal;
  const box = useRef<HTMLDivElement>(null);
  const kind = m?.kind;
  // 창이 열리면 포커스를 창 안으로(입력 칸이 있으면 첫 칸, 아니면 아래 단추 줄의 첫 단추 — 「계속 편집」 · 「취소」), 닫히면 연 단추로 돌려 놓는다
  useEffect(() => {
    if (!kind) return;
    const back = document.activeElement as HTMLElement | null;
    const el = box.current;
    const first = el?.querySelector<HTMLElement>('.modal-b input:not([disabled]), .modal-b textarea:not([disabled]), .modal-b select:not([disabled])') ?? el?.querySelector<HTMLElement>('.modal-f button:not([disabled])') ?? el?.querySelector<HTMLElement>('button');
    first?.focus();
    return () => { if (back && document.contains(back)) back.focus(); };
  }, [kind]);
  /** Tab 은 창 안에서만 돈다 */
  const trap = (e: React.KeyboardEvent) => {
    if (e.key !== 'Tab' || !box.current) return;
    const items = [...box.current.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), a[href], [tabindex="0"]')];
    if (!items.length) return;
    const i = items.indexOf(document.activeElement as HTMLElement), last = items.length - 1;
    if (e.shiftKey && i <= 0) { e.preventDefault(); items[last].focus(); }
    else if (!e.shiftKey && i === last) { e.preventDefault(); items[0].focus(); }
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && S.modal && !S.modal.busy) { e.stopImmediatePropagation(); close(); } };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, []);
  if (!m) return null;

  let view: { head: React.ReactNode; body: React.ReactNode; foot: React.ReactNode; wide?: boolean } | null = null;
  if (m.kind === 'newbot') view = newBot(m);
  else if (m.kind === 'newflow') view = newFlow(m);
  else if (m.kind === 'publish') view = publish(m);
  else if (m.kind === 'leave') view = leaveView(m);
  else if (m.kind === 'export') view = exportView();
  else if (m.kind === 'reset') view = resetView(m);
  else if (m.kind === 'conflict') view = conflictView(m);
  if (!view) return null;

  return (
    <div className="modal-back" onMouseDown={(e) => { if (e.target === e.currentTarget && !m.busy) close(); }}>
      <div ref={box} className={'modal' + (view.wide ? ' wide' : '')} role="dialog" aria-modal="true" aria-labelledby="modal-title" onKeyDown={trap}>
        <div className="modal-h"><div id="modal-title">{view.head}</div><button className="x" aria-label="닫기" onClick={close}>×</button></div>
        <div className="modal-b">{view.body}</div>
        {view.foot && <div className="modal-f">{view.foot}</div>}
      </div>
    </div>
  );
}

/** 만들기 단추 공통 — 서버를 부르는 동안 두 번 누르지 못하게 한다. */
async function submit(fn: () => Promise<string | null>) {
  if (!S.modal || S.modal.busy) return;
  const m = S.modal;
  m.busy = true; m.err = ''; emit();
  const err = await fn();
  m.busy = false;
  if (err && S.modal === m) m.err = err;
  emit();
}

function newBot(m: NonNullable<ModalState>) {
  const ways: [string, string, string][] = [['blank', '빈 봇', '기본 흐름 3개(시작 인사 · 못 알아들었을 때 · 상담사 연결)만 들어 있습니다'], ['cs', '고객센터 기본', '기본 흐름 + 본인 확인 템플릿 시나리오'], ['copy', '샘플 복사', '「공유오피스 고객센터」를 그대로 복사합니다']];
  const ch: string[] = m.ch || [];
  return {
    head: <><h2>새 봇 만들기</h2><p>빈 봇 · 기본 틀 · 샘플 복사 중에서 시작합니다</p></>,
    body: (
      <>
        <div className="pick">{ways.map(([k, t, d]) => <button key={k} type="button" aria-pressed={m.how === k} onClick={() => setM({ how: k, err: '' })}><b>{t}</b><span>{d}</span></button>)}</div>
        <div className="row2" style={{ gridTemplateColumns: '1fr 1fr' }}>
          <label className="f">이름<input className="ctl" value={m.name || ''} placeholder="예: 매장 예약 봇" autoFocus onChange={(e) => setM({ name: e.target.value })} /></label>
          <label className="f">설명<input className="ctl" value={m.desc || ''} placeholder="무엇을 도와주는 봇인가요" onChange={(e) => setM({ desc: e.target.value })} /></label>
        </div>
        <div><span className="help" style={{ fontWeight: 600 }}>채널</span>
          <div className="checks">{['웹 채팅', '카카오톡', 'MS Teams', '콜봇(음성)'].map((c) => <label key={c}><input type="checkbox" checked={ch.includes(c)} onChange={(e) => setM({ ch: e.target.checked ? [...ch, c] : ch.filter((x) => x !== c) })} /> {channelLabel(c)}</label>)}</div>
        </div>
        <ErrLine text={m.err} />
      </>
    ),
    foot: <><button className="btn ghost" onClick={close}>취소</button><button className="btn pri" disabled={m.busy} onClick={() => void submit(() => createBot(m))}>{m.busy ? '만드는 중…' : '만들기'}</button></>,
  };
}

function newFlow(m: NonNullable<ModalState>) {
  const bot = curBot();
  const ways: [string, string, string][] = [['blank', '빈 시나리오', '시작 노드만 놓고 직접 그립니다'], ['tpl', '템플릿', '자주 쓰는 모양에서 시작합니다'], ['ai', '말로 만들기', '문장으로 적으면 등록된 API 도구로 초안을 만듭니다'], ['import', '가져오기', '내보낸 JSON을 붙여 넣습니다'], ['module', '모듈', '다른 시나리오가 불러 쓰는 흐름 — 본인 확인처럼 여러 곳에서 되풀이되는 단계']];
  const nameIntent = (
    <div className="row2" style={{ gridTemplateColumns: '1fr 1fr' }}>
      <label className="f">이름<input className="ctl" value={m.name || ''} placeholder="예: 예약 변경" onChange={(e) => setM({ name: e.target.value })} /></label>
      <label className="f">시작 인텐트
        <select className="ctl" value={m.intent || ''} onChange={(e) => setM({ intent: e.target.value })}>
          <option value="">(나중에 고르기)</option>{bot.intents.map((i) => <option key={i.name}>{i.name}</option>)}
        </select>
      </label>
    </div>
  );
  return {
    wide: true,
    head: <><h2>새 시나리오</h2><p>시작하는 방법을 고르세요. 무엇으로 시작해도 같은 캔버스에서 고칩니다</p></>,
    body: (
      <>
        <div className="pick">{ways.map(([k, t, d]) => <button key={k} type="button" className={k === 'ai' ? 'mark' : undefined} aria-pressed={m.how === k} onClick={() => setM({ how: k, err: '' })}><b>{t}{k === 'ai' && <> <span className="chip new">AI</span></>}</b><span>{d}</span></button>)}</div>
        {m.how === 'blank' && nameIntent}
        {m.how === 'module' && (
          <>
            <label className="f">모듈 이름<input className="ctl" style={{ maxWidth: 360 }} value={m.name || ''} placeholder="예: 본인 확인" onChange={(e) => setM({ name: e.target.value })} /></label>
            <p className="help">모듈은 인텐트로 시작하지 않습니다. 시나리오에서 「모듈 호출」 노드로 부르고, 모듈의 종료 노드에 적은 「결과 이름」이 부른 쪽의 출구가 됩니다.</p>
          </>
        )}
        {m.how === 'tpl' && <><div className="pick">{TEMPLATES.map((t, i) => <button key={t.name} type="button" aria-pressed={m.tpl === i} onClick={() => setM({ tpl: i })}><b>{t.name}</b><span>{t.desc}</span></button>)}</div>{nameIntent}</>}
        {m.how === 'ai' && (
          <>
            <label className="f">요청 문장<textarea className="ctl" rows={4} value={m.prompt || ''} placeholder="입력 항목·조회·보여 줄 것을 함께 적으면 질문이 줄어듭니다" onChange={(e) => setM({ prompt: e.target.value })} /></label>
            <div className="var-chips">{AI_EXAMPLES.map(([label, text]) => <button key={label} type="button" onClick={() => {
              const r = AI_RECIPES.find((x) => x.test(text));
              setM({ prompt: text, ...(r && bot.intents.some((i) => i.name === r.name) ? { intent: r.name } : {}) });
            }}>{label}</button>)}</div>
            {nameIntent}
            <p className="help">만들기를 누르면 편집기가 열리고 오른쪽 「AI」 탭에서 만드는 과정이 보입니다.</p>
          </>
        )}
        {m.how === 'import' && <><label className="f">JSON<textarea className="ctl mono" rows={8} value={m.json || ''} placeholder="편집기의 [JSON 내보내기]로 받은 내용을 붙여 넣으세요" onChange={(e) => setM({ json: e.target.value })} /></label>{nameIntent}</>}
        <ErrLine text={m.err} />
      </>
    ),
    foot: <><button className="btn ghost" onClick={close}>취소</button><button className="btn pri" disabled={!m.how || m.busy} onClick={() => void submit(() => createFlow(m))}>{m.busy ? '만드는 중…' : '만들기'}</button></>,
  };
}

function publish(m: NonNullable<ModalState>) {
  const f = flowById(m.flow);
  if (!f) return null;
  const bot = curBot(), ps = problems(f, bot), errs = ps.filter((p) => p.level === 'err'), warns = ps.filter((p) => p.level === 'warn');
  const d = diffOf(f), ver = f.live ? f.live.ver + 1 : 1;
  // 평가 세트는 대화 실행 서비스의 엔진으로 나눈다. 다 오기 전에는 「확인하는 중」, 실패하면 그 이유를 보여 준다
  const checked = bot.evals.map(([q, e]) => { const c = classified(q, bot); return { ok: c.result ? expectOk(c.result, e) : null, error: c.error }; });
  const evalError = checked.find((x) => x.error)?.error || '';
  const res = checked.every((x) => x.ok !== null) ? checked.map((x) => x.ok!) : null;
  const rate = !bot.evals.length ? null : res ? Math.round((res.filter(Boolean).length / res.length) * 100) : undefined;
  const names = (xs: GNode[]) => xs.map((n) => n.title).join(', ') || '-';
  const callers = f.kind === '모듈' ? moduleUsers(bot, f.id) : [];
  // 고객용 이름도 공개된다 — 운영 판 값을 알면 바뀐 것만, 처음 공개면 넣은 값을 보인다
  const nameChange = f.live ? customerNameChange(f.live.customerName, f.customerName, f.name) : customerNameToSave(f.customerName) ? { before: '', after: customerNameToSave(f.customerName) } : null;
  return {
    head: <><h2>「{f.name}」 v{ver} 공개</h2><p>{f.live ? `운영 중인 v${f.live.ver}를 바꿉니다` : '처음 공개합니다'}. 공개하면 고객 대화에 바로 쓰입니다</p></>,
    body: (
      <>
        <div className="diff">
          <div><b>{d.added.length}</b>추가된 노드<br /><small>{names(d.added)}</small></div>
          <div><b>{d.changed.length}</b>바뀐 노드<br /><small>{names(d.changed)}</small></div>
          <div><b>{d.removed.length}</b>지운 노드 · {f.live ? `연결 변경 ${d.edges}` : `연결 ${f.graph.edges.length}개(처음 공개라 견줄 것이 없음)`}<br /><small>{names(d.removed)}</small></div>
        </div>
        <table className="out"><tbody>
          {nameChange && <tr><td>고객용 이름</td><td>{nameChange.before ? <>{nameChange.before} → </> : null}<b>{nameChange.after}</b></td></tr>}
          <tr><td>검사 오류</td><td>{errs.length ? <><span className="tag-err">{errs.length}건 — 고쳐야 공개할 수 있습니다</span><br /><small>{errs.slice(0, 3).map((p) => p.text).join(' / ')}</small></> : <span className="tag-ok">0건</span>}</td></tr>
          <tr><td>확인</td><td>{warns.length ? <><span className="tag-warn">{warns.length}건</span> <small>공개는 되지만 그 자리에서 대화가 끝날 수 있습니다</small></> : <span className="tag-ok">0건</span>}</td></tr>
          <tr><td>평가 세트</td><td>{rate === null ? <small>평가 세트 없음</small> : rate === undefined ? (evalError ? <span className="tag-warn">확인하지 못함 — {evalError}</span> : <small>확인하는 중…</small>) : <><span className={rate >= 90 ? 'tag-ok' : 'tag-warn'}>정답률 {rate}%</span> <small>({bot.evals.length}문장 · 기준 90%)</small></>}</td></tr>
          {f.kind === '모듈' && <tr><td>영향 범위</td><td>{callers.length ? <><b>{callers.map((x) => x.name).join(', ')}</b> <small>— 이 모듈을 부르는 시나리오에 바로 반영됩니다(따로 공개하지 않아도)</small></> : <small>아직 이 모듈을 부르는 시나리오가 없습니다</small>}</td></tr>}
          <tr><td>저장</td><td>{f.dirty ? <span className="tag-warn">저장 안 된 변경이 있어 공개하면서 함께 저장합니다</span> : <span className="tag-ok">저장됨</span>}</td></tr>
        </tbody></table>
        <label className="f">공개 메모<input className="ctl" value={m.memo || ''} placeholder="무엇을 바꿨는지 한 줄로" onChange={(e) => setM({ memo: e.target.value })} /></label>
      </>
    ),
    foot: <><button className="btn ghost" onClick={close}>취소</button><button className="btn pri" disabled={errs.length > 0 || S.saving} onClick={() => void publishFlow(f.id, String(m.memo || '').trim())}>{S.saving ? '공개 중…' : `v${ver} 공개`}</button></>,
  };
}

/** 저장하지 않은 변경 — 편집기 · 스킨 · 지식 문서가 같은 창을 쓴다 */
const LEAVE_WHAT: Record<string, string> = { flow: '시나리오', skin: '스킨 · 인트로', doc: '지식 문서' };
function leaveView(m: NonNullable<ModalState>) {
  const busy = !!m.busy;
  return {
    head: <><h2>저장하지 않은 변경이 있어요</h2><p>저장하지 않고 나가면 고친 내용이 사라집니다</p></>,
    body: <><p>{LEAVE_WHAT[m.what] && LEAVE_WHAT[m.what] !== m.name ? LEAVE_WHAT[m.what] + ' ' : ''}「{m.name}」에 저장하지 않은 변경이 있습니다.</p>{m.error && <p className="tag-err" role="alert">{m.error}</p>}</>,
    foot: <><button className="btn ghost" onClick={close} disabled={busy}>계속 편집</button><button className="btn danger" disabled={busy} onClick={() => void leave(false)}>버리고 나가기</button><button className="btn pri" disabled={busy} aria-busy={busy} onClick={() => void leave(true)}>{busy ? '저장 중…' : '저장하고 나가기'}</button></>,
  };
}

/** 다른 탭 · 다른 사람이 먼저 저장했을 때 — 덮어쓰면 그쪽 변경이 사라진다 */
function conflictView(m: NonNullable<ModalState>) {
  return {
    head: <><h2>다른 곳에서 먼저 저장했어요</h2><p>{m.what} 「{m.name}」 — 이 화면을 연 뒤 다른 탭이나 다른 사람이 먼저 저장했습니다</p></>,
    body: <><p>지금 저장하면 「{m.name}」에 그쪽에서 저장한 변경이 사라지고 이 화면의 내용으로 바뀝니다.</p><p className="help">그쪽 변경을 보려면 [취소]한 뒤 페이지를 새로 고침하세요(이 화면에서 고친 내용은 사라집니다).</p></>,
    foot: <><button className="btn ghost" onClick={close}>취소</button><button className="btn danger" onClick={() => { const then = m.then as () => void; S.modal = null; emit(); then(); }}>내 내용으로 덮어쓰기</button></>,
  };
}

/** 처음 데이터로 되돌리기 — 다시 넣을 예시 봇과 그대로 남는 봇을 이름으로 보여 주고 확인받는다 */
function resetView(m: NonNullable<ModalState>) {
  const plan = m.plan as { examples: { id: string; name: string; now: string | null }[]; kept: { id: string; name: string }[] };
  return {
    head: <><h2>예시 봇을 처음 데이터로 되돌릴까요?</h2><p>개발용 — 예시 봇만 지우고 다시 넣습니다. 다른 봇은 지우지 않습니다</p></>,
    body: (
      <div className="reset-plan">
        <section>
          <h3>다시 넣을 예시 봇 {plan.examples.length}개</h3>
          <ul>{plan.examples.map((b) => <li key={b.id}><b>{b.now ?? b.name}</b>{b.now === null ? ' (지금 없음 — 새로 넣습니다)' : b.now !== b.name ? ` → 「${b.name}」로 돌아갑니다` : ''}</li>)}</ul>
          <p className="help">이 봇들에 저장 · 공개한 시나리오 · 인텐트 · 문서 · 설정은 사라지고 처음 데이터로 바뀝니다.</p>
        </section>
        <section>
          <h3>그대로 남는 봇 {plan.kept.length}개</h3>
          {plan.kept.length ? <ul>{plan.kept.map((b) => <li key={b.id}><b>{b.name}</b></li>)}</ul> : <p className="help">예시 봇 말고는 봇이 없습니다.</p>}
        </section>
        <ErrLine text={m.err} />
      </div>
    ),
    foot: <><button className="btn ghost" onClick={close} disabled={m.busy}>취소</button><button className="btn danger" disabled={m.busy} onClick={() => void submit(resetDemo)}>{m.busy ? '되돌리는 중…' : `예시 봇 ${plan.examples.length}개 되돌리기`}</button></>,
  };
}

function exportView() {
  return { wide: true, head: <><h2>JSON 내보내기</h2><p>다른 봇에 [가져오기]로 붙여 넣을 수 있습니다</p></>, body: <ExportView />, foot: null as React.ReactNode };
}

function ExportView() {
  const f = curFlow(), ref = useRef<HTMLTextAreaElement>(null);
  if (!f) return null;
  const json = JSON.stringify({ name: f.name, kind: f.kind, graph: f.graph }, null, 2);
  const copy = () => {
    const ta = ref.current; if (!ta) return;
    const fallback = () => { ta.select(); toast('선택했습니다. ⌘/Ctrl+C로 복사하세요'); };
    if (navigator.clipboard) navigator.clipboard.writeText(json).then(() => toast('복사했습니다'), fallback); else fallback();
  };
  return (
    <>
      <textarea ref={ref} className="ctl mono" rows={16} readOnly aria-label="내보낸 JSON" value={json} />
      <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}><button className="btn" onClick={copy}>복사</button><button className="btn pri" onClick={close}>닫기</button></div>
    </>
  );
}
