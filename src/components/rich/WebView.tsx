'use client';

// 웹 콘텐츠 메시지를 그린다 — 고객 채팅창(botstudio-chat), 관리자 테스트 탭 · 대화 기록 · 웹 콘텐츠 설정 창의 미리보기(botstudio-admin)가 같은 사본을 쓴다(check-shared-code.sh).
// 본문은 실행 서비스가 정리해 보낸 나무(Rich)라 그대로 RichView 로 그린다. 여기에는 카드 틀(출처 · 제목 · 설명 · 접기 · 원문 보기)과
// 전체 화면 시트(입구 카드 → [자세히 보기] → 시트: 닫기 버튼 · 배경 · Esc 로 닫고, 포커스를 시트 안에 가두고, 닫으면 입구 카드의 [자세히 보기]로 돌려준다)만 둔다.
// 노드 CSS 가 있으면(css · scope) 실행 서비스가 [data-web="scope"] 로 범위를 묶어 보낸다 — 카드 · 입구 · 시트 상자에 data-web 을 달고 <style> 로 넣는다.
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { RichView, mediaSrc, safeHref, type Rich } from './Rich';
import './rich.css';

/** 실행 서비스의 웹 콘텐츠 메시지(botstudio-runtime/src/conversation.ts 의 ViewMessage web) */
export interface WebMessage {
  index: number;
  type: 'web';
  ok: boolean;
  title: string;
  desc?: string;
  /** 출처(호스트) — 출처 표시를 켰을 때만 */
  site?: string;
  /** [원문 보기] 주소 */
  url?: string;
  body: Rich[];
  /** 길이 상한으로 앞부분만 담았다 */
  truncated: boolean;
  /** 대화창 카드에서 긴 글을 접는다 */
  fold: boolean;
  display: 'card' | 'sheet';
  open: 'button' | 'auto';
  /** 입구 카드의 섬네일(대신 받기 주소) */
  cover?: string;
  /** 본문 앞부분 */
  lead: string;
  failText?: string;
  compacted?: boolean;
  /** 노드 CSS 의 범위(카드 · 시트 상자의 data-web 값)와 범위를 묶은 CSS — 노드에 CSS 가 없으면 없다 */
  scope?: string;
  css?: string;
}

/** 접었을 때 보이는 높이(px) — rich.css 의 .web-body.is-folded 와 같다 */
const FOLD_PX = 250;
/** 자동으로 연 시트 — 같은 메시지를 다시 그려도(탭을 오갔다 돌아와도) 또 열지 않는다 */
const autoOpened = new Set<string>();

/**
 * autoKey 는 「도착하면 자동으로」 시트를 열어도 되는 새 메시지일 때만 준다(대화 ID + 순번). 대화 기록 · 미리보기는 주지 않는다.
 * inline 이면 시트를 화면 전체가 아니라 그 자리에 펼쳐 보인다(설정 창의 미리보기)
 */
export function WebView({ m, autoKey, inline = false }: { m: WebMessage; autoKey?: string; inline?: boolean }): ReactNode {
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLElement | null>(null);
  const entry = useRef<HTMLButtonElement>(null);
  const sheet = m.display === 'sheet' && m.ok && !m.compacted && m.body.length > 0;

  useEffect(() => {
    if (!sheet || inline || m.open !== 'auto' || !autoKey || autoOpened.has(autoKey)) return;
    opener.current = null;
    // 다음 틀에서 열고, 연 때에 「열었음」을 남긴다(개발 모드가 효과를 두 번 돌려 첫 번째를 취소해도 두 번째가 연다)
    const id = setTimeout(() => { autoOpened.add(autoKey); setOpen(true); }, 0);
    return () => clearTimeout(id);
  }, [sheet, inline, m.open, autoKey]);

  const style = m.css && m.scope ? <style>{m.css}</style> : null;
  if (!sheet) return <div className="web-wrap">{style}<WebCard m={m} /></div>;
  return (
    <div className="web-wrap">
      {style}
      <article className="webbox is-entry" data-web={m.scope} aria-label={m.title || '웹 콘텐츠'}>
        {/* eslint-disable-next-line @next/next/no-img-element -- 대신 받은 섬네일이라 Next 의 이미지 최적화를 쓰지 않는다 */}
        {m.cover && mediaSrc(m.cover) ? <img className="web-cover" src={mediaSrc(m.cover)} alt="" loading="lazy" decoding="async" /> : null}
        <div className="web-entry">
          {m.site && <p className="web-site">{m.site}</p>}
          <p className="web-title">{m.title}</p>
          {(m.desc || m.lead) && <p className="web-lead">{m.desc || m.lead}</p>}
          <button ref={entry} type="button" className="web-btn pri" aria-haspopup="dialog" disabled={inline} onClick={(e) => { opener.current = e.currentTarget; setOpen(true); }}>자세히 보기</button>
        </div>
      </article>
      {inline && <div className="web-inline-sheet" data-web={m.scope} aria-label="시트로 열렸을 때"><SheetBody m={m} /></div>}
      {open && !inline && <Sheet m={m} onClose={() => { setOpen(false); setTimeout(() => (opener.current ?? entry.current)?.focus(), 0); }} />}
    </div>
  );
}

/** 대화창 카드 — 긴 글은 250px 로 접고 [더보기] */
function WebCard({ m }: { m: WebMessage }): ReactNode {
  const body = useRef<HTMLDivElement>(null);
  const bodyId = useId();
  const [tall, setTall] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const measure = useCallback(() => { const el = body.current; if (el) setTall(el.scrollHeight > FOLD_PX + 24); }, []);
  // 같은 자리의 메시지가 바뀌어도(미리보기가 다시 그려도) 다시 잰다
  useEffect(() => {
    const el = body.current;
    if (!el || !m.fold) { setTall(false); return; }
    measure();
    // 이미지가 늦게 들어와 높이가 바뀌어도 다시 잰다
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    ro?.observe(el.firstElementChild ?? el);
    return () => ro?.disconnect();
  }, [m.fold, m.ok, m.compacted, m.body, measure]);
  const href = safeHref(m.url);
  const folded = m.fold && tall && !expanded;
  return (
    <article className={'webbox' + (m.ok ? '' : ' is-fail')} data-web={m.scope} aria-label={m.title || '웹 콘텐츠'}>
      {m.site && <p className="web-site">{m.site}</p>}
      {m.title && <p className="web-title">{m.title}</p>}
      {m.desc && <p className="web-desc">{m.desc}</p>}
      {!m.ok ? <p className="web-fail">{m.failText || '내용을 불러오지 못했어요.'}</p>
        : m.compacted ? <p className="web-note">대화가 길어 지난 본문은 줄여 두었어요.{m.lead ? ` — ${m.lead}` : ''}</p>
        : (
          <>
            <div className={'web-body' + (folded ? ' is-folded' : '')} id={bodyId} ref={body}><div><RichView nodes={m.body} /></div></div>
            {m.fold && tall && <button type="button" className="web-btn" aria-expanded={expanded} aria-controls={bodyId} onClick={() => setExpanded((x) => !x)}>{expanded ? '접기' : '더보기'}</button>}
            {m.truncated && <p className="web-note">내용이 길어 앞부분만 보여 드려요.</p>}
          </>
        )}
      {href && <a className="web-src" href={href} target="_blank" rel="noopener noreferrer">원문 보기<span className="lst-sr">(새 창)</span></a>}
    </article>
  );
}

function SheetBody({ m, titleId }: { m: WebMessage; titleId?: string }): ReactNode {
  return (
    <>
      {m.site && <p className="web-site">{m.site}</p>}
      <h2 className="web-sheet-title" id={titleId} tabIndex={-1}>{m.title}</h2>
      {m.desc && <p className="web-desc">{m.desc}</p>}
      <div className="web-body"><RichView nodes={m.body} /></div>
      {m.truncated && <p className="web-note">내용이 길어 앞부분만 보여 드려요.</p>}
    </>
  );
}

/** 전체 화면 시트 — 문서 맨 끝(body)에 띄운다. 열려 있는 동안 뒤 화면은 굴러가지 않는다 */
function Sheet({ m, onClose }: { m: WebMessage; onClose: () => void }): ReactNode {
  const box = useRef<HTMLDivElement>(null);
  const titleId = useId();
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
      const items = [...el.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), [tabindex="0"]')].filter((x) => x.offsetParent !== null);
      if (!items.length) { e.preventDefault(); return; }
      const first = items[0], last = items[items.length - 1];
      if (!el.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
      else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey, true);
    return () => { document.removeEventListener('keydown', onKey, true); document.body.style.overflow = overflow; };
  }, []);
  const href = safeHref(m.url);
  return createPortal(
    <div className="web-sheet-back" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="web-sheet" data-web={m.scope} role="dialog" aria-modal="true" aria-labelledby={titleId} ref={box}>
        <button type="button" className="web-x" aria-label="닫기" onClick={onClose}>×</button>
        <div className="web-sheet-scroll"><SheetBody m={m} titleId={titleId} /></div>
        <div className="web-sheet-foot">
          {href && <a className="web-btn" href={href} target="_blank" rel="noopener noreferrer">원문 보기<span className="lst-sr">(새 창)</span></a>}
          <button type="button" className="web-btn pri" onClick={onClose}>닫기</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
