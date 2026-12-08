// 관리자 화면에서 쓰는 작은 그림들. 모두 24×24 선 그림이고 색은 글자색을 따른다.
const P = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };

const PATHS: Record<string, React.ReactNode> = {
  // 메뉴
  home: <><path d="M4 11 12 4l8 7" /><path d="M6 10v9h12v-9" /></>,
  palette: <><path d="M12 3a9 9 0 1 0 0 18c1.2 0 1.8-.9 1.8-1.8 0-1.4-1-1.6-1-2.7 0-.8.7-1.5 1.6-1.5H17a4 4 0 0 0 4-4c0-4.4-4-8-9-8z" /><path d="M7.5 12h.01M9.5 8h.01M14 7h.01" /></>,
  flow: <><rect x="3" y="4" width="7" height="5" rx="1.5" /><rect x="14" y="15" width="7" height="5" rx="1.5" /><path d="M10 6.5h3.5a2 2 0 0 1 2 2V15" /></>,
  intent: <><path d="M5 5h14v10H10l-5 4V5z" /><path d="M9 9h6M9 12h3" /></>,
  tag: <><path d="M4 4h7l9 9-7 7-9-9V4z" /><path d="M8.5 8.5h.01" /></>,
  variable: <><path d="M8 4c-2 2-3 5-3 8s1 6 3 8M16 4c2 2 3 5 3 8s-1 6-3 8" /><path d="m9.5 9 5 6M14.5 9l-5 6" /></>,
  plug: <><path d="M9 3v5M15 3v5" /><path d="M6 8h12v3a6 6 0 0 1-12 0V8z" /><path d="M12 17v4" /></>,
  doc: <><path d="M6 3h8l4 4v14H6V3z" /><path d="M14 3v4h4M9 12h6M9 16h6" /></>,
  rocket: <><path d="M12 3c3 2 5 5.5 5 9l-2 3H9l-2-3c0-3.5 2-7 5-9z" /><circle cx="12" cy="10" r="1.6" /><path d="M9.5 18.5 12 21l2.5-2.5" /></>,
  log: <><path d="M4 6h16M4 12h16M4 18h10" /></>,
  stats: <path d="M5 20v-8M12 20V5M19 20v-5M3 20h18" />,
  book: <><path d="M5 4h9a4 4 0 0 1 4 4v12H9a4 4 0 0 1-4-4V4z" /><path d="M9 8h5M9 12h5" /></>,
  // 동작
  bot: <><rect x="5" y="8" width="14" height="11" rx="3" /><path d="M12 8V4M9.5 13h.01M14.5 13h.01M10 16h4" /></>,
  swap: <><path d="M7 4 3 8l4 4" /><path d="M3 8h14" /><path d="m17 12 4 4-4 4" /><path d="M21 16H7" /></>,
  external: <><path d="M14 4h6v6" /><path d="M20 4 11 13" /><path d="M18 14v6H4V6h6" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  back: <path d="m15 5-7 7 7 7" />,
  send: <path d="M21 3 10 14M21 3l-7 18-4-7-7-4 18-7z" />,
  up: <path d="m6 14 6-6 6 6" />,
  down: <path d="m6 10 6 6 6-6" />,
  trash: <><path d="M4 7h16M10 7V4h4v3M6 7l1 13h10l1-13" /></>,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8" /></>,
  moon: <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />,
  alert: <><circle cx="12" cy="12" r="9" /><path d="M12 7v6M12 16.5h.01" /></>,
  check: <path d="m5 12.5 4.5 4.5L19 7" />,
  // 챗봇 미리보기(빠른 메뉴 아이콘 — 이름은 서버의 MENU_ICONS 와 같다)
  calendar: <><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M4 10h16M8 3v4M16 3v4" /></>,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5.5M12 7.5h.01" /></>,
  receipt: <><path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3z" /><path d="M9 8h6M9 12h6" /></>,
  price: <><path d="M4 4h7l9 9-7 7-9-9V4z" /><path d="M8.5 8.5h.01" /></>,
  headset: <><path d="M5 13v-1a7 7 0 0 1 14 0v1" /><rect x="3" y="13" width="4" height="6" rx="1.5" /><rect x="17" y="13" width="4" height="6" rx="1.5" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5.5l3.5 2" /></>,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>,
  help: <><circle cx="12" cy="12" r="9" /><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7M12 17h.01" /></>,
};

export function Icon({ name, size = 18 }: { name: string; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" {...P}>{PATHS[name] ?? PATHS.help}</svg>;
}

/** 봇 프로필 — 챗봇 페이지와 같은 얼굴. 색은 넘겨받은 대표색을 쓴다. */
export function BotFace({ size = 34, color }: { size?: number; color: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <circle cx="24" cy="24" r="24" fill={color} />
      <rect x="11" y="15" width="26" height="20" rx="9" fill="#fff" />
      <circle cx="19" cy="24" r="2.4" fill={color} /><circle cx="29" cy="24" r="2.4" fill={color} />
      <path d="M20 29.5c2.5 2 5.5 2 8 0" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" />
      <path d="M24 15v-4" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" /><circle cx="24" cy="9.5" r="2.2" fill="#fff" />
    </svg>
  );
}
