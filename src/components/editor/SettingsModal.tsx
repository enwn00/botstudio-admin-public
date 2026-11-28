'use client';

// 노드 설정 창의 공통 껍데기 — 목록 · 웹 콘텐츠 · 입력 폼이 같이 쓴다(참고 대상의 「전체 모달」과 같은 짜임).
// 위: 제목 · 요약 · [변경 취소] · [편집 완료], 왼쪽: 설정 구역(children), 오른쪽: 고객 화면 미리보기 + 「저장되는 것」, 아래: 저장을 막는 오류.
// 포커스를 창 안에 가두고(Tab · Shift+Tab), Esc 는 변경 취소, 닫으면 연 자리로 포커스를 돌려준다.
import { useEffect, useRef, type ReactNode } from 'react';
import type { PreviewState } from '@/lib/nodePreview';
import { ListView } from '../rich/ListView';
import { WebView } from '../rich/WebView';

/** 포커스 가두기 · Esc */
function useDialog(ref: React.RefObject<HTMLDivElement | null>, onCancel: () => void) {
  const cancel = useRef(onCancel);
  useEffect(() => { cancel.current = onCancel; }, [onCancel]);
  useEffect(() => {
    const el = ref.current;
    const before = document.activeElement as HTMLElement | null;
    el?.querySelector<HTMLElement>('h2')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancel.current(); return; }
      if (e.key !== 'Tab' || !el) return;
      const items = [...el.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex="0"]')].filter((x) => x.offsetParent !== null);
      if (!items.length) return;
      const first = items[0], last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey, true);
    return () => { document.removeEventListener('keydown', onKey, true); before?.focus?.(); };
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
}

export default function SettingsModal({ title, summary, onCancel, onDone, children, preview, saved, limitBytes, errors }: SettingsModalProps) {
  const box = useRef<HTMLDivElement>(null);
  useDialog(box, onCancel);
  const size = bytes(saved);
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
              <pre>{JSON.stringify(saved, null, 2)}</pre>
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
export function PreviewPane({ state, empty, note }: { state: PreviewState; empty: string; note?: ReactNode }) {
  return (
    <>
      <h3>고객 화면 미리보기 <span className="help" role="status">{state.busy ? '그리는 중…' : state.port ? `나간 출구 「${state.port}」` : ''}</span></h3>
      <div className="lm-phone">
        {state.error ? <p className="sysline err" role="alert">{state.error}</p> : state.messages.map((m) => (m.type === 'list'
          ? <ListView key={m.index} m={m} waiting={false} />
          : m.type === 'web' ? <WebView key={m.index} m={m} inline />
          : m.type === 'bot' ? <div key={m.index} className="bot">{m.text}</div> : m.type === 'notice' ? <div key={m.index} className="sysline">{m.text}</div> : null))}
        {!state.error && !state.busy && !state.messages.length && <p className="help">{empty}</p>}
      </div>
      <p className="help">실행 서비스가 실제로 그린 결과입니다(이미지는 대신 받아 보여 줍니다). 미리보기에서는 누를 수 없습니다 — 고르는 동작은 테스트 탭에서 확인합니다.{note}</p>
    </>
  );
}
