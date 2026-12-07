'use client';

// 노드 설정 창의 공통 껍데기 — 목록 · 웹 콘텐츠 · 입력 폼이 같이 쓴다(참고 대상의 「전체 모달」과 같은 짜임).
// 위: 제목 · 요약 · [변경 취소] · [편집 완료], 왼쪽: 설정 구역(children), 오른쪽: 고객 화면 미리보기 + 「저장되는 것」, 아래: 저장을 막는 오류.
// 포커스를 창 안에 가두고(Tab · Shift+Tab), Esc 는 변경 취소, 닫으면 연 자리로 포커스를 돌려준다.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { PreviewState } from '@/lib/nodePreview';
import { ListView } from '../rich/ListView';
import { WebView } from '../rich/WebView';
import { ChartView } from '../rich/ChartView';
import { FormView, type FormMessage } from '../form/FormView';

/** 열린 설정 창 차례 — 입력 폼 설정 창 위에 목록 설정 창을 겹쳐 열면 Esc · Tab 은 맨 위 창만 받는다 */
const openDialogs: HTMLElement[] = [];

/** 포커스 가두기 · Esc */
function useDialog(ref: React.RefObject<HTMLDivElement | null>, onCancel: () => void) {
  const cancel = useRef(onCancel);
  useEffect(() => { cancel.current = onCancel; }, [onCancel]);
  useEffect(() => {
    const el = ref.current;
    const before = document.activeElement as HTMLElement | null;
    el?.querySelector<HTMLElement>('h2')?.focus();
    if (el) openDialogs.push(el);
    const onKey = (e: KeyboardEvent) => {
      if (el && openDialogs[openDialogs.length - 1] !== el) return;
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancel.current(); return; }
      if (e.key !== 'Tab' || !el) return;
      const items = [...el.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex="0"]')].filter((x) => x.offsetParent !== null);
      if (!items.length) return;
      const first = items[0], last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey, true);
    return () => { document.removeEventListener('keydown', onKey, true); if (el) openDialogs.splice(openDialogs.indexOf(el), 1); before?.focus?.(); };
  }, [ref]);
}

const bytes = (v: unknown) => new TextEncoder().encode(JSON.stringify(v)).length;

export interface SettingsModalProps {
  /** 「목록 설정 · 노드 이름」 */
  title: string;
  /** 머리 아래의 요약 한 줄 */
  summary: string;
  onCancel: () => void;
  onDone: () => void;
  /** 왼쪽 설정 구역(lm-sec 들) */
  children: ReactNode;
  /** 오른쪽 위 미리보기(보통 PreviewPane) */
  preview: ReactNode;
  /** 「저장되는 것」 — 노드 설정 그대로 */
  saved: unknown;
  /** 설정 크기 상한(바이트) */
  limitBytes: number;
  /** 저장을 막는 오류(설계 서비스와 같은 규칙) */
  errors: string[];
  /** 다른 노드 · 다른 봇에서 복사한 「저장되는 것」 JSON 을 이 설정으로 넣는다. 받지 못하면 까닭 문장 */
  onImport?: (cfg: Record<string, unknown>) => string | null;
}

export default function SettingsModal({ title, summary, onCancel, onDone, children, preview, saved, limitBytes, errors, onImport }: SettingsModalProps) {
  const box = useRef<HTMLDivElement>(null);
  useDialog(box, onCancel);
  const size = bytes(saved);
  const [paste, setPaste] = useState('');
  const [note, setNote] = useState('');
  const copy = async () => {
    try { await navigator.clipboard.writeText(JSON.stringify(saved, null, 2)); setNote('복사했습니다. 다른 노드의 설정 창에서 붙여 넣을 수 있습니다.'); }
    catch { setNote('복사하지 못했습니다. 아래 글을 직접 골라 복사해 주세요.'); }
  };
  const apply = () => {
    let parsed: unknown;
    try { parsed = JSON.parse(paste); } catch { setNote('JSON 으로 읽을 수 없습니다.'); return; }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) { setNote('설정은 { … } 모양의 객체여야 합니다.'); return; }
    if (bytes(parsed) > limitBytes) { setNote(`설정이 ${limitBytes / 1024}KB 를 넘습니다.`); return; }
    const why = onImport!(parsed as Record<string, unknown>);
    setNote(why ?? '붙여 넣은 설정으로 바꿨습니다. [편집 완료] 전에는 노드가 바뀌지 않고, [변경 취소]로 되돌릴 수 있습니다.');
    if (!why) setPaste('');
  };
  return (
    <div className="lm-back" onMouseDown={(e) => { if (e.target === e.currentTarget) onCancel(); }}>
      <div className="lm" role="dialog" aria-modal="true" aria-labelledby="lm-title" ref={box}>
        <header className="lm-h">
          <div>
            <h2 id="lm-title" tabIndex={-1}>{title}</h2>
            <p>{summary} — [편집 완료] 뒤 편집기의 [저장]을 눌러야 서버에 남습니다</p>
          </div>
          <span className="sp" />
          <button type="button" className="btn sm" onClick={onCancel}>변경 취소</button>
          <button type="button" className="btn sm pri" onClick={onDone}>편집 완료</button>
        </header>
        <div className="lm-body">
          <div className="lm-left">{children}</div>
          <aside className="lm-right" aria-label="고객 화면 미리보기">
            {preview}
            <details className="lm-saved">
              <summary>저장되는 것 · {(size / 1024).toFixed(1)}KB / {limitBytes / 1024}KB</summary>
              <meter min={0} max={limitBytes} value={size} aria-label="설정 크기" />
              <div className="lm-inline"><button type="button" className="btn xs" onClick={() => void copy()}>설정 JSON 복사</button>{note && <span className="help" role="status">{note}</span>}</div>
              <pre>{JSON.stringify(saved, null, 2)}</pre>
              {onImport && (
                <div className="lm-sub">
                  <label className="f">다른 노드에서 복사한 설정 붙여 넣기 — 같은 종류의 노드에서 복사한 것만
                    <textarea className="ctl mono" rows={4} spellCheck={false} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder='{ "from": "manual", … }' />
                  </label>
                  <button type="button" className="btn xs" disabled={!paste.trim()} onClick={apply}>붙여 넣은 설정으로 바꾸기</button>
                </div>
              )}
            </details>
          </aside>
        </div>
        {errors.length > 0 && (
          <footer className="lm-f" role="alert">
            <b>고칠 것 {errors.length}개</b> — 이대로 [저장]하면 서버가 받지 않습니다.
            <ul>{errors.slice(0, 8).map((e) => <li key={e}>{e}</li>)}</ul>
          </footer>
        )}
      </div>
    </div>
  );
}

/**
 * 고객 화면 미리보기 — 실행 서비스가 실제로 그린 메시지(목록 · 봇 말 · 안내)를 그린다. 미리보기에서는 누를 수 없다.
 * 웹 콘텐츠는 시트로 열리는 것도 그 자리에 펼쳐 보인다. 입력 폼의 메시지 모양이 생기면 여기에 더한다
 */
export function PreviewPane({ state, empty, note, formStep }: { state: PreviewState; empty: string; note?: ReactNode; /** 단계형 폼 — 보일 단계(설정 창에서 펼친 단계) */ formStep?: number }) {
  return (
    <>
      <h3>고객 화면 미리보기 <span className="help" role="status">{state.busy ? '그리는 중…' : state.port ? `나간 출구 「${state.port}」` : ''}</span></h3>
      <div className="lm-phone">
        {state.error ? <p className="sysline err" role="alert">{state.error}</p> : state.messages.map((m) => (m.type === 'list'
          ? <ListView key={m.index} m={m} waiting={false} />
          : m.type === 'web' ? <WebView key={m.index} m={m} inline />
          : m.type === 'chart' ? <ChartView key={m.index} m={m} />
          : m.type === 'form' ? <PreviewForm key={m.index} m={m} step={formStep} />
          : m.type === 'bot' ? <div key={m.index} className="bot">{m.text}</div> : m.type === 'notice' ? <div key={m.index} className="sysline">{m.text}</div> : null))}
        {!state.error && !state.busy && !state.messages.length && <p className="help">{empty}</p>}
      </div>
      <p className="help">실행 서비스가 실제로 그린 결과입니다(이미지는 대신 받아 보여 줍니다). 미리보기에서는 누를 수 없습니다 — 고르는 동작은 테스트 탭에서 확인합니다.{note}</p>
    </>
  );
}

/** 설정 창의 폼 미리보기 — 고객 채팅창과 같은 부품으로 그리고, 친 값은 이 창에만 둔다(서버로 보내지 않는다) */
function PreviewForm({ m, step }: { m: FormMessage; step?: number }) {
  const [values, setValues] = useState<Record<string, string>>(() => ({ ...m.values }));
  const [codes, setCodes] = useState<Record<string, string>>({});
  return <FormView m={m} active inline previewStep={step} values={values} codes={codes} onValue={(k, v) => setValues((x) => ({ ...x, [k]: v }))} onCode={(k, c) => setCodes((x) => ({ ...x, [k]: c }))} />;
}
