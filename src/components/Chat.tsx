'use client';

// 테스트 대화 화면 조각 — 편집기의 테스트 탭이 쓴다(고객이 보는 채팅창은 botstudio-chat 에 있다).
// 대화는 대화 실행 서비스의 미리보기 세션이 돌린다. 여기서는 받은 메시지를 그리고, 친 것을 보낸다.
import { Fragment, useLayoutEffect, useRef } from 'react';
import { chat, setToolResult } from '@/lib/actions';
import { FIELD_HINTS, partById } from '@/lib/catalog';
import type { FieldSpec, TestSession, ViewMessage } from '@/lib/preview';
import { evalRow } from '@/lib/rules';
import { ED, emit } from '@/lib/store';

export const CheckIcon = () => <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10" /></svg>;
export const AlertIcon = () => <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v6M12 16.5h.01" /></svg>;
export const ErrLine = ({ text }: { text?: string }) => (text ? <p className="err" role="alert"><AlertIcon /><span>{text}</span></p> : null);

/** 「앞 항목이 ○○일 때만 보인다」 — 엔진과 같은 조건 비교(evalRow)로, 치는 중인 값과 변수를 함께 본다 */
const fieldVisible = (field: FieldSpec, values: Record<string, string>, vars: Record<string, unknown>) =>
  !field.visible || !field.visible.target || evalRow({ target: field.visible.target, op: field.visible.op, value: field.visible.value }, { ...vars, ...values });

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

function MsgView({ t, m }: { t: TestSession; m: ViewMessage }) {
  const w = t.view?.wait;
  switch (m.type) {
    case 'user': return <div className="me">{m.text}</div>;
    case 'notice': return <div className={'sysline ' + (m.tone || '')}>{m.text}</div>;
    case 'form': return <FormCard t={t} m={m} />;
    case 'list': return <ListCard t={t} m={m} />;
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

function FormCard({ t, m }: { t: TestSession; m: Extract<ViewMessage, { type: 'form' }> }) {
  if (m.done) return <div className="fcard"><h3>{m.title}</h3><div className="done"><CheckIcon />{m.abandoned ? '다른 흐름으로 넘어가 닫았어요' : '입력을 마쳤어요'}</div></div>;
  // 치는 값은 낼 때까지 화면에 둔다. 처음 그릴 때만 서버가 돌려준 값(가린 값일 수 있음)으로 채운다
  const values = (t.drafts[m.index] ||= { ...m.values });
  const set = (key: string, v: string) => { values[key] = v; emit(); };
  const codeKey = (field: string) => `${m.index}:${field}`;
  const fields = m.fields.filter((fl) => fieldVisible(fl, values, t.view?.debug.vars || {}));
  return (
    <div className="fcard">
      <h3>{m.title}</h3>
      {m.desc && <p className="p">{m.desc}</p>}
      {fields.map((fl) => {
        const v = values[fl.key] || '';
        const error = m.errors[fl.key];
        const lab = <span className="lab">{fl.label}{fl.required && <> <span className="req">필수</span></>}</span>;
        if (fl.type === 'radio') {
          const group = `r${m.index}${fl.key}`;
          return (
            <div key={fl.key} className="f-field">{lab}
              <div className="f-opts">{(fl.options || []).map((o) => <label key={o} className={v === o ? 'on' : ''}><input type="radio" name={group} value={o} checked={v === o} onChange={() => set(fl.key, o)} />{o}</label>)}</div>
              <ErrLine text={error} />
            </div>
          );
        }
        if (fl.type === 'select') {
          return (
            <div key={fl.key} className="f-field">{lab}
              <select className="f-in" aria-label={fl.label} value={v} onChange={(e) => set(fl.key, e.target.value)}><option value="">고르세요</option>{(fl.options || []).map((o) => <option key={o}>{o}</option>)}</select>
              <ErrLine text={error} />
            </div>
          );
        }
        if (fl.type === 'phone_verify') {
          const vs = m.verify[fl.key] || { sent: false, ok: false };
          const code = t.codes[codeKey(fl.key)] || '';
          const check = () => { chat.checkCode(t, fl.key, code); t.codes[codeKey(fl.key)] = ''; };
          return (
            <div key={fl.key} className="f-field">{lab}
              <div className="f-inline">
                <input className="f-in" inputMode="numeric" placeholder="01012345678" aria-label={fl.label} value={v} readOnly={vs.ok} onChange={(e) => set(fl.key, e.target.value)} />
                {!vs.ok && <button type="button" disabled={t.busy} onClick={() => chat.sendCode(t, fl.key, v)}>{vs.sent ? '다시 받기' : '인증번호 받기'}</button>}
              </div>
              {vs.ok ? <div className="done"><CheckIcon />인증을 마쳤어요</div> : vs.sent && (
                <>
                  <div className="f-inline">
                    <input className="f-in" inputMode="numeric" maxLength={6} placeholder="인증번호 6자리" aria-label="인증번호" value={code}
                      onChange={(e) => { t.codes[codeKey(fl.key)] = e.target.value; emit(); }}
                      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); check(); } }} />
                    <button type="button" disabled={t.busy} onClick={check}>확인</button>
                  </div>
                  <p className="help">{vs.testCode ? <>문자를 보내지 않고 여기 보여 줍니다 — 인증번호 <b>{vs.testCode}</b>(3분) · </> : '인증번호가 만료됐습니다. 다시 받으세요 · '}틀린 횟수 {vs.tries || 0}/3</p>
                </>
              )}
              <ErrLine text={error} />
            </div>
          );
        }
        return (
          <div key={fl.key} className="f-field">{lab}
            <input className="f-in" aria-label={fl.label} value={v} onChange={(e) => set(fl.key, e.target.value)}
              inputMode={fl.type === 'bizno' || fl.type === 'number' ? 'numeric' : undefined} placeholder={FIELD_HINTS[fl.type]} />
            <ErrLine text={error} />
          </div>
        );
      })}
      <div className="fbtns">
        <button type="button" className="fbtn sec2" disabled={t.busy} onClick={() => chat.exit(t)}>나가기</button>
        <button type="button" className="fbtn pri" disabled={t.busy} onClick={() => chat.submit(t, { ...values })}>확인</button>
      </div>
    </div>
  );
}

function ListCard({ t, m }: { t: TestSession; m: Extract<ViewMessage, { type: 'list' }> }) {
  const cols = m.columns;
  return (
    <div className="lcard">
      <h3>{m.title} · {m.items.length}건</h3>
      {m.items.map((it, j) => (
        <button key={it.no} type="button" className={'litem' + (m.chosen === j ? ' on' : '')} disabled={m.done || t.busy} onClick={() => chat.pick(t, j)}>
          <span>{cols.slice(0, 2).map((c) => it[c.key]).join(' · ') || '(칸 없음)'}</span>
          {cols.length > 2 && <span className="s">{cols.slice(2).map((c) => `${c.label} ${it[c.key]}`).join(' · ')}</span>}
        </button>
      ))}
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
