'use client';

// 전체 화면 시트 틀 — 웹 콘텐츠 시트(WebView)와 입력 폼 시트(FormView)가 같이 쓴다. chat · admin 에 같은 사본(check-shared-code.sh).
// 문서 맨 끝(body)에 띄우고, 열려 있는 동안 뒤 화면은 굴러가지 않는다. 배경 · Esc · 닫기(×)로 onClose, 포커스는 시트 안에 가둔다.
// 처음 포커스는 제목(h2)에 둔다 — 화면 읽기 프로그램이 시트 제목부터 읽는다.
import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import './rich.css';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex="0"]';

export function SheetFrame({ labelledBy, scope, className = '', onClose, foot, children }: {
  labelledBy: string;
  /** 노드 CSS 범위(data-web) — 웹 콘텐츠만 */
  scope?: string;
  className?: string;
  onClose: () => void;
  /** 바닥에 붙는 버튼 줄 */
  foot: ReactNode;
  children: ReactNode;
}): ReactNode {
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; }, [onClose]);
  useEffect(() => {
    const el = box.current;
    el?.querySelector<HTMLElement>('h2')?.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close.current(); return; }
      if (e.key !== 'Tab' || !el) return;
      const items = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((x) => x.offsetParent !== null);
      if (!items.length) { e.preventDefault(); return; }
      const first = items[0], last = items[items.length - 1];
      if (!el.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
      else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey, true);
    return () => { document.removeEventListener('keydown', onKey, true); document.body.style.overflow = overflow; };
  }, []);
  return createPortal(
    <div className="web-sheet-back" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={'web-sheet' + (className ? ' ' + className : '')} data-web={scope} role="dialog" aria-modal="true" aria-labelledby={labelledBy} ref={box}>
        <button type="button" className="web-x" aria-label="닫기" onClick={onClose}>×</button>
        <div className="web-sheet-scroll">{children}</div>
        <div className="web-sheet-foot">{foot}</div>
      </div>
    </div>,
    document.body,
  );
}
