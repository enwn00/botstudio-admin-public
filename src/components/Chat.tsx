'use client';

// 테스트 대화 화면 조각 — 편집기의 테스트 탭이 쓴다(고객이 보는 채팅창은 botstudio-chat 에 있다).
// 대화는 대화 실행 서비스의 미리보기 세션이 돌린다. 여기서는 받은 메시지를 그리고, 친 것을 보낸다.
import { Fragment, useLayoutEffect, useRef } from 'react';
import { chat, setToolResult } from '@/lib/actions';
import { partById } from '@/lib/catalog';
import type { TestSession, ViewMessage } from '@/lib/preview';
import { ListView } from './rich/ListView';
import { FormView, type FormInput } from './form/FormView';
import { WebView } from './rich/WebView';
import { ChartView } from './rich/ChartView';
import { ED, emit } from '@/lib/store';
import { HANDOFF_SAY, RESTART_ASK, needsRestartAsk, quickBlocked } from '@/lib/quickButtons';
import { Icon } from './icons';

export const CheckIcon = () => <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10" /></svg>;
export const AlertIcon = () => <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v6M12 16.5h.01" /></svg>;
export const ErrLine = ({ text }: { text?: string }) => (text ? <p className="err" role="alert"><AlertIcon /><span>{text}</span></p> : null);


/** 메시지 목록. 메시지가 늘 때만 맨 아래로 내린다(폼에 글자를 칠 때는 그대로). */
export function ChatLog({ t }: { t: TestSession }) {
  const ref = useRef<HTMLDivElement>(null);
  const messages = t.view?.messages || [];
  const count = messages.length;
  useLayoutEffect(() => { const el = ref.current; if (el) el.scrollTop = el.scrollHeight; }, [count, t]);
  return (
    <div className="chat" ref={ref} aria-live="polite" aria-busy={t.busy}>
      {messages.map((m) => <Fragment key={m.index}><MsgView t={t} m={m} /></Fragment>)}
      {t.busy && <div className="sysline">{t.view ? '답을 기다리는 중…' : '대화 실행 서비스에서 시작하는 중…'}</div>}
      {t.error && <div className="sysline err" role="alert">{t.error}</div>}
    </div>
  );
}

export function MsgView({ t, m }: { t: TestSession; m: ViewMessage }) {
  const w = t.view?.wait;
  switch (m.type) {
    case 'user': return <div className="me">{m.text}</div>;
    case 'notice': return <div className={'sysline ' + (m.tone || '')}>{m.text}</div>;
    case 'form': return <FormCard t={t} m={m} />;
    case 'chart': return <div className="lwrap"><ChartView m={m} /></div>;
    case 'web': return <div className="lwrap"><WebView m={m} autoKey={t.id ? `${t.id}:${m.index}` : undefined} /></div>;
    case 'list': return <div className="lwrap"><ListView m={m} waiting={!!w && w.type === 'list' && w.index === m.index} busy={t.busy} onPick={(j) => chat.pick(t, j)} /></div>;
    case 'bot': {
      const showReplies = m.replies && w && w.index === m.index && (w.type === 'choice' || w.type === 'confirm');
      return (
        <>
          <div className="bot">{m.text}{m.source && <span className="src">근거: {m.source}{m.sources && m.sources.length > 1 ? ` 외 ${m.sources.slice(1).join(' · ')}` : ''}</span>}{m.via && <span className="via">{m.via}</span>}</div>
          {showReplies && <div className="qr">{m.replies!.map((r) => <button key={r} type="button" disabled={t.busy} onClick={() => chat.choose(t, r)}>{r}</button>)}</div>}
        </>
      );
    }
  }
}

/** 입력 폼 — 고객 채팅창과 같은 부품(components/form/FormView)으로 그린다. 치는 값 · 인증번호는 낼 때까지 테스트 대화(t)에 둔다 */
function FormCard({ t, m }: { t: TestSession; m: Extract<ViewMessage, { type: 'form' }> }) {
  const w = t.view?.wait;
  const active = !!w && w.type === 'form' && w.index === m.index;
  // 처음 그릴 때만 서버가 돌려준 값(미리 채운 값 · 가린 값일 수 있음)으로 채운다
  const values = (t.drafts[m.index] ||= { ...m.values });
  const codes = Object.fromEntries(m.fields.map((f) => [f.key, t.codes[`${m.index}:${f.key}`] || '']));
  const send = (input: FormInput) => {
    if (input.type === 'form') chat.submit(t, input.values);
    else if (input.type === 'form_step') chat.step(t, input.step, input.values);
    else if (input.type === 'form_exit') chat.exit(t);
    else if (input.type === 'send_code') chat.sendCode(t, input.field, input.phone);
    else if (input.type === 'form_pick' || input.type === 'idv_start' || input.type === 'idv_status') chat.formInput(t, input);
    else { chat.checkCode(t, input.field, input.code); t.codes[`${m.index}:${input.field}`] = ''; }
  };
  return (
    <div className="lwrap">
      {/* 치는 값은 고쳐 쓰는 객체라 그릴 때마다 사본으로 넘긴다 — 같은 객체면 폼 안에서 값이 바뀐 줄 모른다(보이는 조건 · 보기 조회) */}
      <FormView m={m} active={active} busy={t.busy} values={{ ...values }} codes={codes} send={send} loadOptions={(field, v) => chat.options(t, field, v)} searchAddress={(field, q) => chat.address(t, field, q)} autoKey={t.id ? `${t.id}:${m.index}` : undefined}
        onValue={(key, v) => { values[key] = v; emit(); }} onCode={(key, c) => { t.codes[`${m.index}:${key}`] = c; emit(); }} />
    </div>
  );
}

/** 빠른 단추 [상담사 연결] · [처음으로] — 고객 화면과 같은 규칙(quickButtons.ts). skin 이면 고객 화면 모양(.quick · .qbtn), 아니면 작은 단추 */
export function QuickButtons({ t, onRestart, skin }: { t: TestSession; onRestart: () => void; skin?: boolean }) {
  const blocked = quickBlocked(t);
  const restart = () => { if (!needsRestartAsk(t.view?.messages) || window.confirm(RESTART_ASK)) onRestart(); };
  if (skin) return (
    <div className="quick">
      <button type="button" className="qbtn brand" disabled={blocked.handoff} onClick={() => chat.say(t, HANDOFF_SAY)}><Icon name="headset" size={16} />상담사 연결</button>
      <button type="button" className="qbtn" disabled={blocked.restart} onClick={restart}><Icon name="home" size={16} />처음으로</button>
    </div>
  );
  return (
    <div className="rowline" style={{ justifyContent: 'flex-end', padding: '6px 8px 0' }}>
      <button type="button" className="btn xs" disabled={blocked.handoff} onClick={() => chat.say(t, HANDOFF_SAY)}>상담사 연결</button>
      <button type="button" className="btn xs" disabled={blocked.restart} onClick={restart}>처음으로</button>
    </div>
  );
}

/** 입력 줄. 글자를 칠 때마다 화면 전체를 다시 그리지 않게 비제어 입력으로 둔다. */
export function ChatInput({ t, placeholder, label }: { t: TestSession; placeholder: string; label: string }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <form className="chat-in" onSubmit={(e) => {
      e.preventDefault();
      const el = ref.current; if (!el || t.busy || !t.id) return;
      const v = el.value; el.value = '';
      chat.say(t, v);
      requestAnimationFrame(() => el.focus());
    }}>
      <input ref={ref} placeholder={placeholder} aria-label={label} autoComplete="off" />
      <button type="submit" disabled={t.busy || !t.id}>보내기</button>
    </form>
  );
}

/** 시험 상황 — API 도구가 돌려줄 결과를 고른다. 다음 입력부터 쓴다. */
export function ToolSegs({ parts, withHandoff }: { parts: string[]; withHandoff: boolean }) {
  const seg = (key: string, label: string, results: string[], fallback: string) => (
    <div key={key} style={{ display: 'grid', gap: 3 }}>
      <span className="help">{label}</span>
      <div className="seg">{results.map((r) => <button key={r} type="button" aria-pressed={(ED.toolResults[key] || fallback) === r} onClick={() => setToolResult(key, r)}>{r}</button>)}</div>
    </div>
  );
  return (
    <>
      {parts.map((id) => { const p = partById(id); return p ? seg(id, p.name, p.results, '성공') : null; })}
      {withHandoff && seg('handoff', '상담사 연결', ['연결됨', '상담 시간 아님'], '연결됨')}
    </>
  );
}

/** 지나온 길 — 새 줄이 생기면 아래로 내린다. */
export function Trace({ t }: { t: TestSession }) {
  const ref = useRef<HTMLOListElement>(null);
  const trace = t.view?.debug.trace || [];
  const count = trace.length;
  useLayoutEffect(() => { const el = ref.current; if (el) el.scrollTop = el.scrollHeight; }, [count, t]);
  return <ol className="trace" ref={ref}>{trace.map((x, k) => <li key={k}><b>{x.kind}</b><span>{x.text}</span></li>)}</ol>;
}
