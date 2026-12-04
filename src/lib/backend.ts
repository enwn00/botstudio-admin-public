// 레거시 이관 구성(PHP 판 ↔ Java 판)에서만 쓰는 「API 서버」 고르기와 응답한 판 표시.
// 이관 팀의 게이트웨이가 쿠키 lm_backend=php|java 로 판을 고르고, 모든 응답에 X-Served-By: php|java 를 붙인다
// (legacy-migration/docs/이관_계획.md 2-4절). 이 화면은 쿠키를 쓰고 새로 고치는 것, 받은 머리글을 보여 주는 것만 한다.
// 평소 운영 · 데모에서는 보이지 않는다 — 빌드할 때 NEXT_PUBLIC_LEGACY_SWITCH=1 을 줄 때만 켠다.

export type Backend = 'php' | 'java';
export const BACKENDS: { id: Backend; label: string }[] = [{ id: 'php', label: 'PHP' }, { id: 'java', label: 'Java' }];
export const BACKEND_COOKIE = 'lm_backend';

/** 환경 값이 켜는 값(1 · true · on)일 때만 보인다. 없거나 그 밖의 값이면 숨긴다 */
export function legacySwitchOn(value: string | undefined): boolean {
  return /^(1|true|on|yes)$/i.test((value ?? '').trim());
}
/** 이 화면이 이관 구성인지 — Next 가 빌드할 때 값을 박아 넣으므로 process.env.NEXT_PUBLIC_… 를 그대로 적는다 */
export const LEGACY_SWITCH = legacySwitchOn(process.env.NEXT_PUBLIC_LEGACY_SWITCH);

const asBackend = (v: string | null | undefined): Backend | null => {
  const s = (v ?? '').trim().toLowerCase();
  return s === 'php' || s === 'java' ? s : null;
};

/** 쿠키 문자열에서 고른 판을 꺼낸다. 고른 적이 없으면 null(게이트웨이 기본 — 경로별 판) */
export function backendFromCookie(cookie: string): Backend | null {
  const found = cookie.split(';').map((p) => p.trim()).find((p) => p.startsWith(BACKEND_COOKIE + '='));
  return found ? asBackend(found.slice(BACKEND_COOKIE.length + 1)) : null;
}

/** 판을 고르는 쿠키 한 줄 — 사이트 전체(/)에 1년, 같은 사이트 요청에만 */
export function backendCookie(b: Backend): string {
  return `${BACKEND_COOKIE}=${b}; Path=/; Max-Age=31536000; SameSite=Lax`;
}

/** 응답 머리글 X-Served-By 를 읽는다. php · java 가 아니면 null */
export const servedByOf = (value: string | null): Backend | null => asBackend(value);

// 마지막으로 받은 응답의 판 — api.ts 의 요청이 응답마다 알려 주고, 구석 표시가 구독한다
let lastServed: Backend | null = null;
const listeners = new Set<() => void>();
export function noteServedBy(res: { headers: { get(name: string): string | null } }) {
  if (!LEGACY_SWITCH) return;
  const b = servedByOf(res.headers.get('X-Served-By'));
  if (!b || b === lastServed) return;
  lastServed = b;
  listeners.forEach((l) => l());
}
export const servedBy = () => lastServed;
export const onServedBy = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
