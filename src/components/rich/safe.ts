// 그리기 전에 한 번 더 거르는 규칙 — 정리된 나무(Rich)의 태그 · 이미지 주소 · 링크 · class. botstudio-chat 과 botstudio-admin 에 같은 사본이 있다(check-shared-code.sh).
// 실행 서비스가 이미 걸러 보내지만, 화면도 이 목록 밖의 것은 그리지 않는다.
import type { Rich } from './Rich';

/** 그리는 태그. 그 밖의 태그는 벗기고 내용만 그린다. yt 는 유튜브 섬네일 */
export const RICH_TAGS = new Set(['div', 'span', 'p', 'br', 'b', 'strong', 'em', 'i', 'u', 'small', 'img', 'ul', 'ol', 'li', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'hr', 'h1', 'h2', 'h3', 'h4', 'a', 'blockquote', 'pre', 'code', 'yt']);

/** 이미지 주소 — 실행 서비스가 서명한 대신 받기 주소만 쓴다(다른 주소는 그리지 않는다) */
export const mediaSrc = (src?: string): string | undefined => (src && /^\/runtime\/v1\/media\?u=[A-Za-z0-9_-]+&s=[0-9a-f]{32}$/.test(src) ? src : undefined);

/** 링크 주소 — http(s) 절대 주소만(메시지 링크 버튼 · 목록 링크 · 웹 콘텐츠 원문 보기와 같은 규칙, 1,000자까지) */
export const safeHref = (href?: string): string | undefined => (href && href.length <= 1000 && /^https?:\/\/[^\s"'<>\\`]+$/i.test(href) ? href : undefined);

/** class — 이름 꼴(영문 · 숫자 · _ · -)만, 10개까지 */
export const classOf = (v?: string): string | undefined => (v ? v.split(/\s+/).filter((x) => /^[A-Za-z_][A-Za-z0-9_-]{0,40}$/.test(x)).slice(0, 10).join(' ') || undefined : undefined);

/** 유튜브 영상 ID 꼴 */
export const youtubeId = (id?: string): string | undefined => (id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : undefined);

/** 내용 없는 카드(빈 틀) — 그리지 않는다. 글자가 없어도 그림 · 버튼 같은 요소가 있으면 내용으로 본다 */
export function isBlank(nodes: Rich[]): boolean {
  return nodes.every((n) => (typeof n === 'string' ? !n.trim() : !/^(img|yt|button|a|input|hr|svg)$/.test(n.t) && (!n.c || isBlank(n.c))));
}
