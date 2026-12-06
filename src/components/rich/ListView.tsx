'use client';

// 목록 메시지를 그린다 — 고객 채팅창(botstudio-chat), 관리자 테스트 탭 · 대화 기록 · 목록 설정 창의 미리보기(botstudio-admin)가 같은 사본을 쓴다(check-shared-code.sh).
// 카드 모양 · 색은 관리자가 쓴 항목 틀과 CSS(실행 서비스가 범위를 묶어 보낸다)가 정한다. 여기에는 표시 방식의 틀(세로 · 가로로 넘기기 · 바둑판),
// 접기와 「더보기」, 누르기(키보드 포함)만 둔다.
import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { RichView, safeHref, type Rich } from './Rich';
import { isBlank } from './safe';
import './rich.css';

/** 카드에 보이는 글을 이어 붙인다(읽히는 이름) */
const textOf = (nodes: Rich[]): string => nodes.map((n) => (typeof n === 'string' ? n : n.t === 'img' ? '' : textOf(n.c ?? []))).join(' ').replace(/\s+/g, ' ').trim().slice(0, 200);

/** 실행 서비스의 목록 메시지(botstudio-runtime/src/conversation.ts 의 ViewMessage list) */
export interface ListMessage {
  index: number;
  type: 'list';
  title: string;
  layout: 'vertical' | 'carousel' | 'grid';
  cols: number;
  /** 처음에 보일 개수이자 「더보기」로 더 펼칠 개수. 0 이면 접지 않는다 */
  fold: number;
  pick: 'next' | 'none' | 'link';
  scope: string;
  css: string;
  cards: Rich[][];
  names: string[];
  links?: string[];
  chosen: number | null;
  done: boolean;
  compacted?: boolean;
}

/**
 * waiting 은 이 목록이 지금 고르기를 기다리는지(그때만 누를 수 있다), onPick 이 없으면 보기만 한다(대화 기록 · 미리보기).
 * fontScale 은 채팅창 글자 크기 배율(관리자 CSS 의 px 글자 크기에 곱한다)
 */
export function ListView({ m, waiting = false, busy = false, onPick, fontScale = 1 }: { m: ListMessage; waiting?: boolean; busy?: boolean; onPick?: (index: number) => void; fontScale?: number }): ReactNode {
  const total = m.cards.length;
  const folds = m.layout !== 'carousel' && m.fold > 0 && total > m.fold;
  const [shown, setShown] = useState(folds ? m.fold : total);
  const visible = folds ? Math.min(shown, total) : total;
  const canPick = m.pick === 'next' && waiting && !m.done && !!onPick;
  const track = useRef<HTMLUListElement>(null);
  const [edge, setEdge] = useState({ start: true, end: true });

  const measure = useCallback(() => {
    const el = track.current;
    if (!el || m.layout !== 'carousel') return;
    setEdge({ start: el.scrollLeft <= 2, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 2 });
  }, [m.layout]);
  useEffect(() => { measure(); }, [measure, total]);
  const slide = (dir: 1 | -1) => { const el = track.current; if (el) el.scrollBy({ left: dir * el.clientWidth * 0.8, behavior: 'smooth' }); };
  const pick = (j: number) => { if (canPick && !busy) onPick!(j); };

  const card = (nodes: Rich[], j: number): ReactNode => {
    const body = <RichView nodes={nodes} />;
    const name = m.names[j] || `${j + 1}번째 항목`;
    if (m.pick === 'link') {
      const href = safeHref(m.links?.[j]);
      return href
        ? <a className="lst-card is-link" href={href} target="_blank" rel="noopener noreferrer" title={`${name} — 새 창에서 열기`}>{body}<span className="lst-sr">(새 창)</span></a>
        : <div className="lst-card">{body}</div>;
    }
    // 고를 수 있을 때만 버튼이다(키보드 Enter · Space 로도 고른다). 읽히는 이름은 카드의 글 전부 — 이름 · 가격처럼 카드에 보이는 것
    if (canPick) {
      return (
        <div className="lst-card" role="button" tabIndex={0} aria-disabled={busy} aria-label={textOf(nodes) || name} aria-pressed={m.chosen === null ? undefined : m.chosen === j}
          onClick={() => pick(j)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(j); } }}>
          {body}
          {/* 입력 폼 안 목록은 고른 뒤에도 다시 고를 수 있다 — 고른 줄을 표시한다 */}
          {m.chosen === j && <span className="lst-check" aria-hidden="true">✓</span>}
        </div>
      );
    }
    return (
      <div className="lst-card">
        {body}
        {m.chosen === j && <><span className="lst-check" aria-hidden="true">✓</span><span className="lst-sr">(고른 항목)</span></>}
      </div>
    );
  };

  // 바깥 감싸개(lst-wrap)가 상자를 가둔다 — 관리자 CSS 는 모두 안쪽 [data-lst] 와 그 안으로만 묶이므로 감싸개에는 닿지 못한다.
  // 그래서 관리자 CSS 가 상자 자신에 position: fixed 를 줘도 채팅창을 덮지 못한다(contain: layout paint 가 감싸개 안에 가둔다)
  return (
    <div className="lst-wrap">
    <section className={`lstbox lst-${m.layout}`} data-lst={m.scope} style={{ '--lst-cols': m.cols, '--lst-fs': fontScale } as CSSProperties} aria-label={m.title || '목록'}>
      {m.css ? <style>{m.css}</style> : null}
      {m.title && <p className="lst-title">{m.title} <small>{total}건</small></p>}
      {m.compacted ? <p className="lst-note">대화가 길어 지난 목록의 카드는 줄여 두었어요.</p> : (
        <div className="lst-frame">
          {m.layout === 'carousel' && <button type="button" className="lst-nav prev" aria-label="이전 항목" disabled={edge.start} onClick={() => slide(-1)}>‹</button>}
          <ul className="lst-items" ref={track} onScroll={measure}>
            {m.cards.slice(0, visible).map((nodes, j) => isBlank(nodes) ? null : (
              <li key={j} className={'lst-li' + (m.chosen === j ? ' is-picked' : '') + (m.pick === 'next' && m.done && m.chosen !== j ? ' is-done' : '')}>{card(nodes, j)}</li>
            ))}
          </ul>
          {m.layout === 'carousel' && <button type="button" className="lst-nav next" aria-label="다음 항목" disabled={edge.end} onClick={() => slide(1)}>›</button>}
        </div>
      )}
      {folds && !m.compacted && (visible < total
        ? <button type="button" className="lst-more" aria-expanded={false} onClick={() => setShown((n) => n + m.fold)}>더보기 ({total - visible}개 더)</button>
        : <button type="button" className="lst-more" aria-expanded onClick={() => setShown(m.fold)}>접기</button>)}
    </section>
    </div>
  );
}
