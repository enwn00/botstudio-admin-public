'use client';

// 봇 테스트 모드(4-F B) — 위쪽 막대(입력값 · 시작 단추), 떠 있는 테스트 창(실제 챗봇 모양), 분석 로그 창, 컨텍스트 창.
import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { addExample, chat, go, settingsView } from '@/lib/actions';
import { BT, BT_INPUT, BT_LIMITS, ENDED_LINE, canType, closeBotTest, startBotTest } from '@/lib/botTest';
import { curBot, emit, toast } from '@/lib/store';
import type { TestSession, ViewMessage } from '@/lib/preview';
import { MsgView, QuickButtons } from './Chat';
import { isBubbled, skinVars } from './rich/accent';
import { RegressionSave } from './Regression';
import './rich/chatskin.css';

/** 위쪽 막대(B1) — 흐름 지도 · 편집기 머리에 둔다 */
export function BotTestBar({ fromMap = false }: { fromMap?: boolean }) {
  const set = (k: keyof typeof BT_INPUT) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => { BT_INPUT[k] = e.target.value; emit(); };
  return (
    <div className="bt-bar" role="group" aria-label="봇 테스트 입력값">
      <input className="ctl sm" placeholder="발신 번호" aria-label="발신 번호" maxLength={BT_LIMITS.input} value={BT_INPUT.caller} onChange={set('caller')} />
      <input className="ctl sm" placeholder="고객 식별값" aria-label="고객 식별값" maxLength={BT_LIMITS.input} value={BT_INPUT.customerId} onChange={set('customerId')} />
      <input className="ctl sm" placeholder="시작 코드" aria-label="시작 코드" maxLength={BT_LIMITS.input} value={BT_INPUT.startCode} onChange={set('startCode')} />
      <details className="bt-vars">
        <summary>시작 변수</summary>
        <textarea className="ctl sm mono" rows={3} placeholder={'member_no=M-1\n(한 줄에 이름=값)'} aria-label="시작 변수" value={BT_INPUT.vars} onChange={set('vars')} />
      </details>
      <button type="button" className="btn sm pri" onClick={() => void startBotTest(fromMap)}>테스트 대화 시작</button>
      {BT.inputErrors.length > 0 && <ul className="bt-errs" role="alert">{BT.inputErrors.map((e) => <li key={e}>{e}</li>)}</ul>}
    </div>
  );
}

/** 창 자리 — 화면 밖으로 나가지 않게 가둔다(B3) */
const clamp = (x: number, y: number, w: number, h: number) => ({
  x: Math.min(Math.max(0, x), Math.max(0, window.innerWidth - w)),
  y: Math.min(Math.max(0, y), Math.max(0, window.innerHeight - Math.min(h, 48))),
});

/** 떠 있는 테스트 창(B3~B7) · 로그(B8~B10) · 컨텍스트(B11~B14) */
export function BotTestWindow() {
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ dx: number; dy: number } | null>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const t = BT.t;
  const count = t?.view?.messages.length ?? 0;
  useEffect(() => { scroll.current?.scrollTo({ top: scroll.current.scrollHeight }); }, [count, t?.busy]);
  useEffect(() => {
    const keep = () => { const el = box.current; if (el) setPos((p) => (p ? clamp(p.x, p.y, el.offsetWidth, el.offsetHeight) : p)); };
    window.addEventListener('resize', keep);
    return () => window.removeEventListener('resize', keep);
  }, []);
  if (!BT.open || !t) return null;

  const st = settingsView(), skin = st?.skin;
  // 고객 화면과 같은 규칙 — 강조색 자동 값 위에 관리자가 바꾼 스킨 색 칸 · 둥글기를 얹고, 글자 크기는 스킨을 따른다
  const vars = skin ? { ...skinVars(skin), '--fs': ({ sm: 14, md: 15, lg: 16.5 } as Record<string, number>)[skin.fontSize] + 'px' } as React.CSSProperties : {};
  const name = skin?.title || curBot().name;
  // 봇 배경이 기본값이면 말풍선 없는 문서형, 봇 답마다 얼굴 · 이름(고객 화면과 같음)
  const bubbled = skin ? isBubbled(skin.botBg) : false;
  // 봇 얼굴 표정(고객 화면과 같음) — 못 찾음(miss) · 문서 근거로 답함(✓) · 그 밖 기본
  const who = (mood?: 'ok' | 'miss') => <div className="b-id"><span className={'orb' + (mood ? ' m-' + mood : '')} aria-hidden="true">{mood === 'ok' && <span className="ck" />}{mood === 'miss' && <span className="q">?</span>}</span><b>{name}</b></div>;

  const down = (e: RPointerEvent<HTMLElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    const r = box.current!.getBoundingClientRect();
    drag.current = { dx: e.clientX - r.left, dy: e.clientY - r.top };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const move = (e: RPointerEvent<HTMLElement>) => {
    const d = drag.current, el = box.current; if (!d || !el) return;
    setPos(clamp(e.clientX - d.dx, e.clientY - d.dy, el.offsetWidth, el.offsetHeight));
  };
  const copy = () => { if (t.id) void navigator.clipboard?.writeText(t.id).then(() => toast('대화 토큰을 복사했습니다'), () => toast('복사하지 못했습니다')); };

  return (
    <>
      <div ref={box} className="bt-win" role="dialog" aria-label="봇 테스트" style={pos ? { left: pos.x, top: pos.y, right: 'auto', bottom: 'auto' } : undefined}>
        <header className="bt-head" onPointerDown={down} onPointerMove={move} onPointerUp={() => { drag.current = null; }}>
          <b>봇 테스트</b>
          <button type="button" className="bt-token" title="누르면 복사됩니다" onClick={copy} disabled={!t.id}>{t.id ? t.id : '연결 중…'}</button>
          <span className="sp" />
          <button type="button" className={'btn xs' + (BT.logOpen ? ' on' : '')} aria-pressed={BT.logOpen} onClick={() => { BT.logOpen = !BT.logOpen; emit(); }}>로그</button>
          <button type="button" className={'btn xs' + (BT.ctxOpen ? ' on' : '')} aria-pressed={BT.ctxOpen} onClick={() => { BT.ctxOpen = !BT.ctxOpen; emit(); }}>컨텍스트</button>
          <button type="button" className="btn xs" title="새 대화(변수 초기화)" aria-label="새로고침" onClick={() => void startBotTest()}>↻</button>
          <button type="button" className="btn xs" aria-label="닫기" onClick={closeBotTest}>×</button>
        </header>
        <div className="cs bt-chat" style={vars}>
          <div className="sheet">
            <div className="scroll" ref={scroll}>
              {(t.view?.messages ?? []).map((m) => <Line key={m.index} t={t} m={m} who={who} bubbled={bubbled} />)}
              {t.busy && <div className="row bot"><div className="b-id"><span className="orb m-wait" aria-hidden="true" /></div><div className="bubble waiting"><span className="dots" aria-hidden="true"><i /><i /><i /></span>답을 준비하고 있어요</div></div>}
              {t.view?.ended && <p className="sysline">{ENDED_LINE}</p>}
              {t.error && <p className="sysline err" role="alert">{t.error}</p>}
            </div>
            <ChatBar t={t} />
          </div>
        </div>
      </div>
      {BT.logOpen && <TurnLog />}
      {BT.ctxOpen && <ContextPanel />}
    </>
  );

}

function Line({ t, m, who, bubbled }: { t: TestSession; m: ViewMessage; who: (mood?: 'ok' | 'miss') => React.ReactNode; bubbled: boolean }) {
  const w = t!.view?.wait;
  if (m.type === 'user') return <div className="row me"><div className="bubble">{m.text}</div></div>;
  if (m.type === 'notice') return <p className={'sysline ' + (m.tone || '')}>{m.text}</p>;
  if (m.type === 'bot') {
    const live = !!m.replies && !!w && w.index === m.index && (w.type === 'choice' || w.type === 'confirm');
    return (
      <div className={'row bot' + (bubbled ? ' bubbled' : '')}>
        {who(m.miss ? 'miss' : m.sources?.length || m.source ? 'ok' : undefined)}
        <div className="bubble">{m.text}{m.source && <span className="src">참고 · {(m.sources?.length ? m.sources : [m.source]).join(' · ')}</span>}</div>
        {m.replies && <div className={'replies' + (live ? '' : ' past')}>{m.replies.map((r) => <button key={r} type="button" className="obtn" disabled={!live || t!.busy} onClick={() => chat.choose(t!, r)}>{r}</button>)}</div>}
      </div>
    );
  }
  // 폼 · 목록 · 웹 콘텐츠 · 차트는 챗봇과 같은 공유 부품(MsgView 가 form · rich 사본으로 그린다)
  return <div className="row list"><MsgView t={t!} m={m} /></div>;
}

function ChatBar({ t }: { t: TestSession }) {
  const [text, setText] = useState('');
  const say = () => { if (text.trim()) { chat.say(t!, text); setText(''); } };
  return (
    <div className="dock">
      <QuickButtons t={t} skin onRestart={() => void startBotTest()} />
      <div className="inputbar">
        <input value={text} placeholder="메시지를 입력하세요" aria-label="테스트로 보낼 말" disabled={!canType(t)}
          onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); say(); } }} />
        <button type="button" className="send" aria-label="보내기" disabled={!text.trim() || t!.busy || !canType(t)} onClick={say}>➤</button>
      </div>
    </div>
  );
}


/** 분석 로그(B8~B10) — 턴마다 입력, 낱말 나누기, 인텐트 · 엔터티 · 패턴, 지나간 노드 · 출구 */
function TurnLog() {
  const bot = curBot();
  return (
    <aside className="bt-panel bt-log" aria-label="분석 로그">
      <h4>분석 로그 <small>{BT.turns.length}턴</small></h4>
      <RegressionSave busy={!!BT.t?.busy} />
      {!BT.turns.length && <p className="help">{BT.t?.id ? '아직 턴이 없습니다.' : '연결 전입니다.'}</p>}
      {BT.turns.map((tu, i) => (
        <section key={i} className="bt-turn">
          <b>{i + 1}. {tu.input ? `「${tu.input.text}」` : '대화 시작'}</b>
          {tu.nlu && (
            <dl>
              <dt>낱말</dt><dd>{tu.nlu.tokens.join(' · ') || '—'} <span className="help" title="형태소 분석기가 아니라, 조사 · 어미를 떼어 내는 간이 낱말 나누기로 나눈 결과입니다">(간이 분석)</span></dd>
              <dt>패턴</dt><dd>{tu.nlu.pattern || '—'}</dd>
              <dt>엔터티</dt><dd>{tu.nlu.entities.map((e) => `@${e.name}=${e.value}`).join(', ') || '—'}</dd>
              <dt>인텐트</dt><dd>{tu.nlu.intents.map((x) => `${x.intent} ${(x.conf * 100).toFixed(0)}%(${x.band})`).join(' · ') || '—'}</dd>
              <dt>결과</dt><dd>{tu.nlu.result.label} {(tu.nlu.result.conf * 100).toFixed(0)}%</dd>
            </dl>
          )}
          {/* B9: 분류 기준에 못 미치면 예문 추가 안내 → 우리 [예시로 넣기] */}
          {tu.nlu?.belowThreshold && tu.input && (
            <p className="bt-hint">기준에 못 미쳤습니다. 예문을 추가해 보세요.
              {tu.nlu.suggestIntent && bot.intents.some((x) => x.name === tu.nlu!.suggestIntent)
                ? <button type="button" className="btn xs" onClick={() => void addExample(tu.nlu!.suggestIntent!, tu.input!.text)}>「{tu.nlu.suggestIntent}」 예시로 넣기</button>
                : <button type="button" className="btn xs" onClick={() => go('intents')}>인텐트로</button>}
            </p>
          )}
          {tu.path.length > 0 && <ol className="bt-path">{tu.path.map((p, k) => <li key={k}><small>{p.flowName}</small> {p.title}{p.port && <em> → {p.port}</em>}</li>)}</ol>}
        </section>
      ))}
    </aside>
  );
}

/** 컨텍스트(B11~B14) — 열려 있으면 응답마다 BT.context 가 바뀌어 다시 그려진다 */
function ContextPanel() {
  const c = BT.context;
  const show = (v: unknown) => (typeof v === 'string' ? v : JSON.stringify(v));
  return (
    <aside className="bt-panel bt-ctx" aria-label="컨텍스트">
      <h4>컨텍스트</h4>
      {BT.error ? <p className="tag-err" role="alert">불러오지 못했습니다: {BT.error}</p>
        : !BT.t?.id ? <p className="help">연결 전입니다. 대화가 열리면 보입니다.</p>
          : !c || (!Object.keys(c.saved).length && !c.system.length) ? <p className="help">아직 저장된 값이 없습니다.</p>
            : (
              <>
                <h5>저장 변수</h5>
                {Object.keys(c.saved).length ? <table className="bt-kv"><tbody>{Object.entries(c.saved).map(([k, v]) => <tr key={k}><th className="mono">{k}</th><td>{show(v)}</td></tr>)}</tbody></table> : <p className="help">없음</p>}
                <h5>시스템 값 <small>(요청 시점 값, 저장 안 됨)</small></h5>
                <table className="bt-kv"><tbody>{c.system.map((x) => <tr key={x.key}><th className="mono" title={x.label}>{x.key}</th><td>{show(x.value)}<small> · {x.when}</small></td></tr>)}</tbody></table>
                <p className="help">{c.note}</p>
              </>
            )}
    </aside>
  );
}
