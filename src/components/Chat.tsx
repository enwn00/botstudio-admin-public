'use client';

// 테스트 대화 화면 조각 — 편집기의 테스트 탭이 쓴다(고객이 보는 채팅창은 botstudio-chat 에 있다).
import { Fragment, useLayoutEffect, useRef } from 'react';
import { chat, setToolResult } from '@/lib/actions';
import { LIST_COLUMNS, partById } from '@/lib/catalog';
import { fieldVisible, formNodeOf, type Msg, type Session } from '@/lib/engine';
import { emit } from '@/lib/store';

type Field = { key: string; label: string; type: string; required?: boolean; options?: string[]; visible?: { target: string; op: string; value: string } | null };

export const CheckIcon = () => <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10" /></svg>;
export const AlertIcon = () => <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v6M12 16.5h.01" /></svg>;
export const ErrLine = ({ text }: { text?: string }) => (text ? <p className="err" role="alert"><AlertIcon /><span>{text}</span></p> : null);

/** 메시지 목록. 메시지가 늘 때만 맨 아래로 내린다(폼에 글자를 칠 때는 그대로). */
export function ChatLog({ s }: { s: Session }) {
  const ref = useRef<HTMLDivElement>(null);
  const count = s.msgs.length;
  useLayoutEffect(() => { const el = ref.current; if (el) el.scrollTop = el.scrollHeight; }, [count, s]);
  const lastWait = s.wait ? s.wait.m : -1;
  return (
    <div className="chat" ref={ref} aria-live="polite">
      {s.msgs.map((m, i) => <Fragment key={i}><MsgView s={s} m={m} i={i} lastWait={lastWait} /></Fragment>)}
    </div>
  );
}

function MsgView({ s, m, i, lastWait }: { s: Session; m: Msg; i: number; lastWait: number }) {
  if (m.who === 'me') return <div className="me">{m.text}</div>;
  if (m.who === 'sys') return <div className={'sysline ' + (m.tone || '')}>{m.text}</div>;
  if (m.who === 'form') return <FormCard s={s} m={m} i={i} />;
  if (m.who === 'list') return <ListCard s={s} m={m} i={i} />;
  const showReplies = m.replies && i === lastWait && (s.wait?.type === 'choice' || s.wait?.type === 'confirm');
  return (
    <>
      <div className="bot">{m.text}{m.src && <span className="src">근거: {m.src}</span>}{m.via && <span className="via">{m.via}</span>}</div>
      {showReplies && <div className="qr">{m.replies!.map((r) => <button key={r} type="button" onClick={() => chat.choose(s, r)}>{r}</button>)}</div>}
    </>
  );
}

function FormCard({ s, m, i }: { s: Session; m: Msg; i: number }) {
  const n = formNodeOf(s, m);
  if (!n) return null;
  const c = n.cfg, values = m.values!, errors = m.errors!, verify = m.verify!;
  if (m.done) return <div className="fcard"><h3>{c.title}</h3><div className="done"><CheckIcon />{m.abandoned ? '다른 흐름으로 넘어가 닫았어요' : '입력을 마쳤어요'}</div></div>;
  const set = (key: string, v: string) => { values[key] = v; emit(); };
  const fields = (c.fields as Field[]).filter((fl) => fieldVisible(fl, values, s));
  return (
    <div className="fcard">
      <h3>{c.title}</h3>
      {c.desc && <p className="p">{c.desc}</p>}
      {fields.map((fl) => {
        const v = values[fl.key] || '';
        const lab = <span className="lab">{fl.label}{fl.required && <> <span className="req">필수</span></>}</span>;
        if (fl.type === 'radio') {
          const group = `r${s.id}${i}${fl.key}`;
          return (
            <div key={fl.key} className="f-field">{lab}
              <div className="f-opts">{(fl.options || []).map((o) => <label key={o} className={v === o ? 'on' : ''}><input type="radio" name={group} value={o} checked={v === o} onChange={() => set(fl.key, o)} />{o}</label>)}</div>
              <ErrLine text={errors[fl.key]} />
            </div>
          );
        }
        if (fl.type === 'select') {
          return (
            <div key={fl.key} className="f-field">{lab}
              <select className="f-in" aria-label={fl.label} value={v} onChange={(e) => set(fl.key, e.target.value)}><option value="">고르세요</option>{(fl.options || []).map((o) => <option key={o}>{o}</option>)}</select>
              <ErrLine text={errors[fl.key]} />
            </div>
          );
        }
        if (fl.type === 'phone_verify') {
          const vs = verify[fl.key] || {};
          return (
            <div key={fl.key} className="f-field">{lab}
              <div className="f-inline">
                <input className="f-in" inputMode="numeric" placeholder="01012345678" aria-label={fl.label} value={v} readOnly={vs.ok} onChange={(e) => set(fl.key, e.target.value)} />
                {!vs.ok && <button type="button" onClick={() => chat.sendCode(s, i, fl.key)}>{vs.sent ? '다시 받기' : '인증번호 받기'}</button>}
              </div>
              {vs.ok ? <div className="done"><CheckIcon />인증을 마쳤어요</div> : vs.sent && (
                <>
                  <div className="f-inline">
                    <input className="f-in" inputMode="numeric" maxLength={6} placeholder="인증번호 6자리" aria-label="인증번호" value={vs.code || ''}
                      onChange={(e) => { vs.code = e.target.value; emit(); }}
                      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); chat.checkCode(s, i, fl.key); } }} />
                    <button type="button" onClick={() => chat.checkCode(s, i, fl.key)}>확인</button>
                  </div>
                  <p className="help">시험 인증번호 123456 · 틀린 횟수 {vs.tries || 0}/3</p>
                </>
              )}
              <ErrLine text={errors[fl.key]} />
            </div>
          );
        }
        return (
          <div key={fl.key} className="f-field">{lab}
            <input className="f-in" aria-label={fl.label} value={v} onChange={(e) => set(fl.key, e.target.value)}
              inputMode={fl.type === 'bizno' || fl.type === 'number' ? 'numeric' : undefined} placeholder={fl.type === 'bizno' ? '숫자 10자리' : undefined} />
            <ErrLine text={errors[fl.key]} />
          </div>
        );
      })}
      <div className="fbtns">
        <button type="button" className="fbtn sec2" onClick={() => chat.exit(s, i)}>나가기</button>
        <button type="button" className="fbtn pri" onClick={() => chat.submit(s, i)}>확인</button>
      </div>
    </div>
  );
}

function ListCard({ s, m, i }: { s: Session; m: Msg; i: number }) {
  const n = formNodeOf(s, m);
  if (!n) return null;
  const cols = (LIST_COLUMNS[n.cfg.source] || []).filter(([k]) => (n.cfg.columns || []).includes(k));
  const items = m.items || [];
  return (
    <div className="lcard">
      <h3>{n.cfg.title} · {items.length}건</h3>
      {items.map((it, j) => (
        <button key={it.no} type="button" className={'litem' + (m.chosen === j ? ' on' : '')} disabled={m.done} onClick={() => chat.pick(s, i, j)}>
          <span>{cols.slice(0, 2).map(([k]) => it[k]).join(' · ') || '(칸 없음)'}</span>
          {cols.length > 2 && <span className="s">{cols.slice(2).map(([k, l]) => `${l} ${it[k]}`).join(' · ')}</span>}
        </button>
      ))}
    </div>
  );
}

/** 입력 줄. 글자를 칠 때마다 화면 전체를 다시 그리지 않게 비제어 입력으로 둔다. */
export function ChatInput({ s, placeholder, label }: { s: Session; placeholder: string; label: string }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <form className="chat-in" onSubmit={(e) => {
      e.preventDefault();
      const el = ref.current; if (!el) return;
      const v = el.value; el.value = '';
      chat.say(s, v);
      requestAnimationFrame(() => el.focus());
    }}>
      <input ref={ref} placeholder={placeholder} aria-label={label} autoComplete="off" />
      <button type="submit">보내기</button>
    </form>
  );
}

/** 시험 상황 — API 도구가 돌려줄 결과를 고른다. */
export function ToolSegs({ s, parts, withHandoff }: { s: Session; parts: string[]; withHandoff: boolean }) {
  const seg = (key: string, label: string, results: string[], fallback: string) => (
    <div key={key} style={{ display: 'grid', gap: 3 }}>
      <span className="help">{label}</span>
      <div className="seg">{results.map((r) => <button key={r} type="button" aria-pressed={(s.toolResults[key] || fallback) === r} onClick={() => setToolResult(s, key, r)}>{r}</button>)}</div>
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
export function Trace({ s }: { s: Session }) {
  const ref = useRef<HTMLOListElement>(null);
  const count = s.trace.length;
  useLayoutEffect(() => { const el = ref.current; if (el) el.scrollTop = el.scrollHeight; }, [count, s]);
  return <ol className="trace" ref={ref}>{s.trace.map((t, k) => <li key={k}><b>{t.kind}</b><span>{t.text}</span></li>)}</ol>;
}
