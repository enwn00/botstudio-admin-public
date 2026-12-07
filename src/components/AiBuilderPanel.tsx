'use client';

// AI 봇 만들기 대화 창(AIB-D) — 오른쪽에 붙는 칸. 흐름 지도 · 편집기 어디서든 위쪽 막대의 [AI 봇 만들기]로 연다.
// 계획 카드([이대로 만들기] · [고쳐 줘]) → 진행 줄 → 끝 보고(판 비교 링크 · 정답률 · 토큰). 공개 단추는 없고 테스트 · 배포 화면으로 보낸다.
import { useEffect, useRef, useState } from 'react';
import { go, openLink } from '@/lib/actions';
import {
  AB, KIND_LABEL, MATERIALS_MAX, PROMPT_MAX, addMaterial, closeAiBuilder, confirmPlan, countsLine, dropMaterial, isLivePlan,
  evalLine, infoLine, isDone, reportTitle, newConversation, openAiBuilder, openReportFlow, reportFlowLink, sendText, stopRun, toggleAiBuilder, usageLine, type AbEvent, type AbPlan, type AbReport, type AbRun,
} from '@/lib/aiBuilder';
import { S, emit, useStudio } from '@/lib/store';
import './ai-builder.css';

export function AiBuilderButton() {
  useStudio();
  return <button type="button" className={'btn sm' + (AB.open ? ' on' : '')} aria-expanded={AB.open} aria-controls="ab-panel" onClick={toggleAiBuilder} title="말로 설명하면 AI 가 인텐트 · 엔터티 · 시나리오 · 문서를 만들어 줍니다">AI 봇 만들기</button>;
}

/** 링크 — 화면 안에서 연다(새로 고치지 않게) */
function InLink({ href, children }: { href: string; children: React.ReactNode }) {
  return <a href={href} onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); void openReportFlow(href, openLink); }}>{children}</a>;
}

function PlanCard({ plan, live }: { plan: AbPlan; live: boolean }) {
  const kinds = (Object.keys(KIND_LABEL) as (keyof typeof KIND_LABEL)[]).filter((k) => plan.items.some((i) => i.kind === k));
  return (
    <section className={'ab-card ab-plan' + (live ? ' live' : '')} aria-label="만들 계획">
      <h3>만들 계획</h3>
      {plan.summary && <p>{plan.summary}</p>}
      <p className="ab-counts">{countsLine(plan)}</p>
      {kinds.length > 0 && (
        <dl>{kinds.map((k) => <div key={k}><dt>{KIND_LABEL[k]}</dt><dd>{plan.items.filter((i) => i.kind === k).map((i) => i.name).join(', ')}</dd></div>)}</dl>
      )}
      {live && (
        <div className="ab-acts">
          <button type="button" className="btn sm pri" disabled={AB.busy} onClick={() => void confirmPlan()}>이대로 만들기</button>
          <button type="button" className="btn sm" disabled={AB.busy} onClick={() => { AB.revising = true; emit(); document.getElementById('ab-input')?.focus(); }}>고쳐 줘</button>
        </div>
      )}
      {live && <p className="help">확인하기 전에는 아무것도 저장하지 않습니다.</p>}
    </section>
  );
}

function ReportCard({ r, run }: { r: AbReport; run: AbRun }) {
  const ev = r.evals;
  return (
    <section className="ab-card ab-report" aria-label="끝 보고">
      <h3>{reportTitle(run)}</h3>
      {r.summary && <p style={{ whiteSpace: 'pre-line' }}>{r.summary}</p>}
      {r.flows.length > 0 && (
        <div><b>시나리오</b><ul>{r.flows.map((f) => { const l = reportFlowLink(f); return <li key={f.key}><InLink href={l.href}>{f.name}</InLink> <span className="chip">{f.liveVersion ? `운영 v${f.liveVersion} · 초안 바뀜` : '초안(아직 공개 안 함)'}</span> <small>— {l.note}</small></li>; })}</ul></div>
      )}
      {r.docs.length > 0 && (
        <div><b>지식 문서</b><ul>{r.docs.map((d) => <li key={d.key}><InLink href={d.link}>{d.title}</InLink> <span className={'chip' + (d.live ? ' ok' : '')}>{d.live ? '고객에게 보임' : '초안'}</span></li>)}</ul></div>
      )}
      {(r.intents.added.length > 0 || r.intents.extended.length > 0) && (
        <p><b>인텐트</b> {r.intents.added.length > 0 && <>새로 {r.intents.added.join(', ')}</>}{r.intents.added.length > 0 && r.intents.extended.length > 0 && ' · '}{r.intents.extended.length > 0 && <>예문 보탬 {r.intents.extended.join(', ')}</>}</p>
      )}
      {r.entities.length > 0 && <p><b>엔터티</b> {r.entities.join(', ')}</p>}
      {ev ? (
        <div className="ab-eval">
          {(() => { const e = evalLine(ev); return <p><b>평가</b> <span className={e.tone ? `tag-${e.tone}` : undefined}>{e.text}</span></p>; })()}
          {ev.wrong.length > 0 && <ul className="ab-wrong">{ev.wrong.map((w, i) => <li key={i}>「{w.q}」 → 기대 {w.expect}, 실제 {w.got || '못 찾음'}</li>)}</ul>}
        </div>
      ) : <p className="help">평가는 돌리지 않았습니다.</p>}
      {r.unresolved.length > 0 && <div className="ab-unres"><b>고치지 못한 것</b><ul>{r.unresolved.map((u, i) => <li key={i}>{u}</li>)}</ul></div>}
      <p className="help">쓴 토큰 · {usageLine(r.usage, run.limits)}</p>
      <p className="help">고객에게 내보내기 전에 테스트 · 배포 화면에서 확인하고 공개하세요.</p>
      <div className="ab-acts"><button type="button" className="btn sm pri" onClick={() => go('release')}>테스트 · 배포 화면으로</button></div>
    </section>
  );
}

const USER_KIND: Record<string, string> = { prompt: '', revise: '고쳐 줘 · ', reply: '', confirm: '' };

function Line({ e, run }: { e: AbEvent; run: AbRun }) {
  switch (e.type) {
    case 'user':
      if (e.kind === 'confirm') return <p className="ab-note">[이대로 만들기]를 눌렀습니다</p>;
      return (
        <div className="ab-me">
          <p>{USER_KIND[e.kind]}{e.text}</p>
          {!!e.materials?.length && <p className="ab-mats">{e.materials.map((m) => <span key={m.docKey} className="chip">{m.title}</span>)}</p>}
        </div>
      );
    case 'assistant': return <div className="ab-ai"><p>{e.text}</p></div>;
    case 'plan': return <PlanCard plan={e.plan} live={isLivePlan(run, e.seq)} />;
    case 'tool': return <p className={'ab-tool' + (e.ok ? '' : ' bad')}><span aria-hidden="true">{e.ok ? '✓' : '✕'}</span> {e.line}</p>;
    case 'report': return <ReportCard r={e.report} run={run} />;
    case 'stopped': return <p className="ab-stop" role="status">{e.stop.message || '멈췄습니다'}{e.stop.reason === 'cancelled' ? ' — 이미 저장한 초안은 남아 있습니다.' : ''}</p>;
    default: return null;
  }
}

/** 자료 넣기 — 파일 · 주소 · 붙여 넣은 글 */
function Materials() {
  const [mode, setMode] = useState<'' | 'url' | 'text'>('');
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const full = AB.materials.length >= MATERIALS_MAX;
  const done = (ok: boolean) => { if (ok) { setMode(''); setUrl(''); setTitle(''); setBody(''); } };
  return (
    <div className="ab-mat">
      {AB.materials.length > 0 && (
        <ul className="ab-chips" aria-label="같이 보낼 자료">
          {AB.materials.map((m) => <li key={m.docKey} className="chip">{m.title}<small> · 조각 {m.chunks}</small><button type="button" className="x" aria-label={`${m.title} 빼기`} onClick={() => dropMaterial(m.docKey)}>×</button></li>)}
        </ul>
      )}
      <div className="ab-mat-btns">
        <span className="help">자료</span>
        <button type="button" className="btn xs ghost" disabled={AB.adding || full} onClick={() => file.current?.click()}>파일</button>
        <button type="button" className="btn xs ghost" disabled={AB.adding || full} aria-pressed={mode === 'url'} onClick={() => setMode(mode === 'url' ? '' : 'url')}>웹 주소</button>
        <button type="button" className="btn xs ghost" disabled={AB.adding || full} aria-pressed={mode === 'text'} onClick={() => setMode(mode === 'text' ? '' : 'text')}>글 붙여 넣기</button>
        {AB.adding && <span className="help" role="status">넣는 중…</span>}
        <input ref={file} type="file" hidden accept=".md,.txt,.pdf,text/markdown,text/plain,application/pdf" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void addMaterial(f); }} />
      </div>
      {mode === 'url' && (
        <form className="ab-mat-form" onSubmit={(e) => { e.preventDefault(); if (url.trim()) void addMaterial({ type: 'url', url: url.trim() }).then(done); }}>
          <input className="ctl" type="url" placeholder="https://…" value={url} onChange={(e) => setUrl(e.target.value)} aria-label="자료 웹 주소" />
          <button type="submit" className="btn xs" disabled={!url.trim() || AB.adding}>넣기</button>
        </form>
      )}
      {mode === 'text' && (
        <form className="ab-mat-form col" onSubmit={(e) => { e.preventDefault(); if (title.trim() && body.trim()) void addMaterial({ type: 'text', title: title.trim(), body }).then(done); }}>
          <input className="ctl" placeholder="제목" value={title} onChange={(e) => setTitle(e.target.value)} aria-label="자료 제목" />
          <textarea className="ctl" rows={4} placeholder="붙여 넣을 글" value={body} onChange={(e) => setBody(e.target.value)} aria-label="자료 본문" />
          <button type="submit" className="btn xs" disabled={!title.trim() || !body.trim() || AB.adding}>넣기</button>
        </form>
      )}
      <p className="help">넣은 자료는 지식 문서 초안이 됩니다(고객에게는 아직 보이지 않음). 한 번에 {MATERIALS_MAX}개까지.</p>
    </div>
  );
}

export default function AiBuilderPanel() {
  useStudio();
  const run = AB.run;
  const log = useRef<HTMLDivElement>(null);
  const seq = run?.lastSeq ?? 0;
  useEffect(() => { log.current?.scrollTo({ top: log.current.scrollHeight }); }, [seq, run?.status]);
  // 다른 봇으로 옮기면 앞 봇의 대화는 들고 가지 않고 새 봇의 것을 불러온다
  useEffect(() => { if (AB.open && AB.botId && AB.botId !== S.botId) void openAiBuilder(); });
  useEffect(() => {
    if (!AB.open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && (e.target as HTMLElement | null)?.closest('#ab-panel')) closeAiBuilder(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [AB.open]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!AB.open) return null;

  const running = run?.status === 'running';
  // 끝났거나 끝 보고까지 낸 실행 — 다음 말은 새 실행으로 간다
  const ended = isDone(run);
  const waitingFor = run?.status === 'waiting' && !ended ? run.waitingFor : null;
  // 계획을 기다릴 때 입력란은 [고쳐 줘]를 누른 뒤에만 연다 — 그냥 말을 보내도 서버는 「고쳐 줘」로 받는다
  const canType = !running && !AB.busy && (ended || waitingFor === 'reply' || (waitingFor === 'confirm' && AB.revising));
  const placeholder = ended ? '어떤 봇을 만들까요? 예: 반품 · 교환을 안내하는 시나리오와 FAQ 문서를 만들어 줘'
    : waitingFor === 'reply' ? '답을 적어 주세요' : waitingFor === 'confirm' ? (AB.revising ? '계획에서 고칠 점을 적어 주세요' : '계획을 확인하거나 [고쳐 줘]를 누르세요') : '만드는 중입니다…';
  const over = AB.text.length > PROMPT_MAX;

  return (
    <aside id="ab-panel" className="ab-panel" aria-label="AI 봇 만들기">
      <header className="ab-head">
        <b>AI 봇 만들기</b>
        {(run?.modeLabel || AB.info?.label) && <span className="chip" title="AI 설정에서 바꿉니다">{run?.modeLabel || AB.info?.label}</span>}
        <span className="sp" />
        {run && !running && <button type="button" className="btn xs ghost" disabled={AB.busy} onClick={newConversation} title="지금 대화를 치우고 새로 시작합니다. 이미 만든 초안은 남습니다">새 대화</button>}
        <button type="button" className="x" aria-label="AI 봇 만들기 닫기" onClick={closeAiBuilder}>×</button>
      </header>

      <div ref={log} className="ab-log" aria-live="polite">
        {!run && (
          <div className="ab-empty">
            <p>만들고 싶은 봇을 말로 설명하세요. AI 가 먼저 계획을 보여 주고, [이대로 만들기]를 누르면 인텐트 · 엔터티 · 시나리오 · 지식 문서를 초안으로 만듭니다.</p>
            <p className="help">공개는 하지 않습니다. 다 만든 뒤 테스트 · 배포 화면에서 확인하고 공개하세요. 멈추기를 눌러도 이미 만든 초안은 남습니다.</p>
            {AB.info && <p className="help">{infoLine(AB.info)}</p>}
          </div>
        )}
        {run?.events.map((e) => <Line key={e.seq} e={e} run={run} />)}
        {running && <p className="ab-run" role="status"><span className="ab-dot" aria-hidden="true" />{run.phase === 'planning' ? '계획을 세우는 중…' : '만드는 중…'}</p>}
      </div>

      {run && !ended && (
        <div className="ab-bar">
          <span className="help">{usageLine(run.usage, run.limits)}</span>
          <span className="sp" />
          <button type="button" className="btn xs danger" disabled={AB.busy} onClick={() => void stopRun()} title="지금 하는 일이 끝나면 멈춥니다. 이미 저장한 초안은 남습니다">멈추기</button>
        </div>
      )}

      <div className="ab-foot">
        {AB.error && <p className="tag-err" role="alert">{AB.error}</p>}
        {(ended || waitingFor === 'reply') && <Materials />}
        <form onSubmit={(e) => { e.preventDefault(); if (!over) void sendText(); }}>
          <textarea id="ab-input" className="ctl" rows={3} value={AB.text} disabled={!canType} placeholder={placeholder} aria-invalid={over}
            onChange={(e) => { AB.text = e.target.value; emit(); }}
            onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); if (!over) void sendText(); } }} />
          <div className="ab-send">
            <small className={over ? 'tag-err' : 'help'}>{AB.text.length.toLocaleString()} / {PROMPT_MAX.toLocaleString()}</small>
            <span className="sp" />
            {AB.revising && waitingFor === 'confirm' && <button type="button" className="btn xs ghost" onClick={() => { AB.revising = false; AB.text = ''; emit(); }}>그만두기</button>}
            <button type="submit" className="btn sm pri" disabled={!canType || !AB.text.trim() || over} aria-busy={AB.busy}>{waitingFor === 'confirm' ? '고쳐 달라고 보내기' : '보내기'}</button>
          </div>
        </form>
      </div>
    </aside>
  );
}
