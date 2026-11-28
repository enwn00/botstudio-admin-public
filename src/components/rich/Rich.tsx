'use client';

// 정리된 나무(Rich)를 React 요소로 그린다 — 목록 카드 · 웹 콘텐츠 본문. botstudio-chat 과 botstudio-admin 에 같은 사본이 있다(check-shared-code.sh).
// innerHTML 을 쓰지 않는다. 실행 서비스가 이미 걸러 보냈지만 여기서도 태그 · 속성을 한 번 더 거른다:
// 이미지는 실행 서비스의 대신 받기 주소(/runtime/v1/media)만, 링크는 http(s) 만 새 창으로, class 는 이름 꼴만.
import { createElement, useState, type ReactNode } from 'react';
import { RICH_TAGS, classOf, mediaSrc, safeHref, youtubeId } from './safe';

export { mediaSrc, safeHref } from './safe';

/** 글자이거나 요소. 유튜브는 { t: 'yt', a: { id, thumb } } */
export type Rich = string | { t: string; a?: Record<string, string>; c?: Rich[] };

export function RichView({ nodes }: { nodes: Rich[] }): ReactNode {
  return nodes.map((n, i) => <RichNode key={i} n={n} />);
}

function RichNode({ n }: { n: Rich }): ReactNode {
  if (typeof n === 'string') return n;
  const kids = n.c?.length ? <RichView nodes={n.c} /> : null;
  if (!RICH_TAGS.has(n.t)) return kids;
  const a = n.a ?? {};
  const className = classOf(a.class);
  switch (n.t) {
    case 'yt': return <YouTube id={a.id} thumb={a.thumb} />;
    // eslint-disable-next-line @next/next/no-img-element -- 바깥 이미지를 대신 받은 주소라 Next 의 이미지 최적화를 쓰지 않는다
    case 'img': { const src = mediaSrc(a.src); return <img className={className} src={src} alt={src ? a.alt ?? '' : ''} loading="lazy" decoding="async" />; }
    case 'a': {
      const href = safeHref(a.href);
      return href ? <a className={className} href={href} target="_blank" rel="noopener noreferrer">{kids}</a> : kids;
    }
    case 'br': return <br />;
    case 'hr': return <hr className={className} />;
    default: return createElement(n.t, { className }, kids);
  }
}

/** 유튜브 — 섬네일을 보여 주고, 누르면 그 자리에서 youtube-nocookie 로 재생한다(누르기 전에는 틀(iframe)을 만들지 않는다) */
function YouTube({ id, thumb }: { id?: string; thumb?: string }): ReactNode {
  const [playing, setPlaying] = useState(false);
  const vid = youtubeId(id);
  if (!vid) return null;
  if (playing) return <span className="rich-yt"><iframe src={`https://www.youtube-nocookie.com/embed/${vid}?autoplay=1&rel=0`} title="동영상" allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" /></span>;
  const src = mediaSrc(thumb);
  return (
    <button type="button" className="rich-yt" onClick={() => setPlaying(true)} aria-label="동영상 재생">
      {/* eslint-disable-next-line @next/next/no-img-element -- 대신 받은 섬네일 */}
      {src ? <img src={src} alt="" loading="lazy" /> : null}
      <span className="rich-play" aria-hidden="true">▶</span>
    </button>
  );
}
