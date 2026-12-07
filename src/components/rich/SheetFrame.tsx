'use client';

// 전체 화면 시트 틀 — 웹 콘텐츠 시트(WebView)와 입력 폼 시트(FormView)가 같이 쓴다. chat · admin 에 같은 사본(check-shared-code.sh).
// 문서 맨 끝(body)에 띄우고, 열려 있는 동안 뒤 화면은 굴러가지 않는다. 배경 · Esc · 닫기(×)로 onClose, 포커스는 시트 안에 가둔다.
// 처음 포커스는 제목(h2)에 둔다 — 화면 읽기 프로그램이 시트 제목부터 읽는다.
// body 에 띄우면 채팅창(.cs)의 강조색 변수가 닿지 않으므로, 여는 자리의 .cs 에서 그 값을 읽어 시트에 옮기고 .cs 규칙을 같이 받게 한다.
import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import './rich.css';

/** 채팅창에서 시트로 옮기는 값 — 강조색과 그 자동 값, 글자 크기(chatskin.css 의 .cs) */
const CARRY = ['--acc', '--acc-ink', '--acc-text', '--acc-edge', '--ai-fg', '--fs'];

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
  const back = useRef<HTMLDivElement>(null);
  const anchor = useRef<HTMLSpanElement>(null);
  // 여는 자리가 채팅창 안이면 그 강조색으로 그린다(관리자 편집기처럼 채팅창 밖에서 열면 예전 기본 색 그대로)
  useLayoutEffect(() => {
    const from = anchor.current?.closest<HTMLElement>('.cs'), to = back.current;
    if (!from || !to) return;
    const cs = getComputedStyle(from);
    for (const k of CARRY) { const v = cs.getPropertyValue(k).trim(); if (v) to.style.setProperty(k, v); }
    to.classList.add('cs');
  }, []);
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
  return <><span ref={anchor} hidden />{createPortal(
    <div className="web-sheet-back" ref={back} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={'web-sheet' + (className ? ' ' + className : '')} data-web={scope} role="dialog" aria-modal="true" aria-labelledby={labelledBy} ref={box}>
        <button type="button" className="web-x" aria-label="닫기" onClick={onClose}>×</button>
        <div className="web-sheet-scroll">{children}</div>
        <div className="web-sheet-foot">{foot}</div>
      </div>
    </div>,
    document.body,
  )}</>;
}
