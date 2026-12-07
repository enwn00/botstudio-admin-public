// 강조색 하나에서 채팅창의 자동 색을 만든다(챗봇 모양 v3). botstudio-chat 과 botstudio-admin 에 같은 사본이 있다(check-shared-code.sh).
// 고객 화면은 이 값으로 그리고, 관리자 스킨 화면은 같은 값으로 자동 값 · 대비 경고를 보여 준다.

/** 채팅창 바탕 · 글자 · 흰색 — 봇마다 바뀌지 않는 값 */
export const PAGE = '#FAFAF7';
export const INK = '#191919';
const WHITE = '#FFFFFF';
/** 강조색을 정하지 않은 봇의 기본값 */
export const DEFAULT_ACCENT = '#0A78C2';
/** 관리자 화면의 강조색 묶음 */
export const ACCENT_PRESETS: { name: string; hex: string }[] = [
  { name: '하늘', hex: '#0A78C2' }, { name: '코발트', hex: '#3B5BDB' }, { name: '숲', hex: '#1B7F4B' },
  { name: '산호', hex: '#E8590C' }, { name: '먹색', hex: '#191919' }, { name: '노랑', hex: '#FFD400' },
];

type RGB = [number, number, number];

/** #RGB · #RRGGBB 를 읽는다. 형식이 틀리면 null */
export function parseHex(hex: string): RGB | null {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec((hex || '').trim());
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].replace(/./g, (c) => c + c) : m[1];
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as RGB;
}

const toHex = (c: RGB) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase();

/** 상대 밝기(WCAG) */
function luminance([r, g, b]: RGB): number {
  const f = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

/** 두 색의 대비(1~21). 형식이 틀린 색이 있으면 1 */
export function contrast(a: string, b: string): number {
  const x = parseHex(a), y = parseHex(b);
  if (!x || !y) return 1;
  const [hi, lo] = [luminance(x), luminance(y)].sort((p, q) => q - p);
  return (hi + 0.05) / (lo + 0.05);
}

/** a 를 t 만큼, b 를 나머지만큼 섞는다(color-mix 와 같은 셈) */
function mix(a: RGB, b: RGB, t: number): RGB { return a.map((v, i) => v * t + b[i] * (1 - t)) as RGB; }

export interface AccentTokens {
  /** 강조색(형식이 틀리면 기본값) */
  acc: string;
  /** 강조색 위 글자 — 검정과 흰색 중 대비가 큰 쪽 */
  accInk: string;
  /** 바탕 위 강조 글자 — 4.5:1 이 될 때까지 검정 쪽으로 5%씩 섞은 색 */
  accText: string;
  /** 강조색이 바탕과 3:1 이 안 되면 주 버튼에 붙는 테두리, 되면 transparent */
  accEdge: string;
  /** 검은 AI 표시 위 글자 — 강조색이 4.5:1 이상이면 강조색, 아니면 흰색 */
  aiFg: string;
  /** 주 버튼 글자 대비 · 강조 글자 대비 · 강조색과 바탕의 대비 */
  inkRatio: number; textRatio: number; pageRatio: number;
}

/** 강조색에서 자동 값을 만든다 */
export function accentTokens(brand: string): AccentTokens {
  const base = parseHex(brand) ?? parseHex(DEFAULT_ACCENT)!;
  const acc = toHex(base);
  const accInk = contrast(acc, INK) >= contrast(acc, WHITE) ? INK : WHITE;
  let accText = acc;
  for (let k = 1; k <= 20 && contrast(accText, PAGE) < 4.5; k++) accText = toHex(mix(base, [0, 0, 0], 1 - k * 0.05));
  const pageRatio = contrast(acc, PAGE);
  return {
    acc, accInk, accText,
    accEdge: pageRatio < 3 ? INK : 'transparent',
    aiFg: contrast(acc, INK) >= 4.5 ? acc : WHITE,
    inkRatio: contrast(acc, accInk), textRatio: contrast(accText, PAGE), pageRatio,
  };
}

/** 채팅창 style 에 넣을 CSS 변수 */
export function accentVars(brand: string): Record<string, string> {
  const t = accentTokens(brand);
  return { '--acc': t.acc, '--acc-ink': t.accInk, '--acc-text': t.accText, '--acc-edge': t.accEdge, '--ai-fg': t.aiFg };
}

export interface AccentNote { level: 'error' | 'warn' | 'info'; text: string }
/**
 * 관리자 스킨 화면의 강조색 경고 — 형식 오류는 저장을 막고(error), 바탕과 3:1 이 안 되면 테두리를 붙인다고 알리고(warn),
 * 1.5:1 이 안 되는 옅은 색이면 얼굴 · 번짐이 잘 안 보인다고 알리기만 한다(info)
 */
export function accentNotes(brand: string): AccentNote[] {
  if (!parseHex(brand)) return [{ level: 'error', text: '#RRGGBB 형식으로 적어 주세요.' }];
  const t = accentTokens(brand), out: AccentNote[] = [];
  if (t.pageRatio < 3) out.push({ level: 'warn', text: `바탕과의 대비가 ${t.pageRatio.toFixed(1)}:1 이라 주 버튼에 검은 테두리를 자동으로 붙여요.` });
  if (t.pageRatio < 1.5) out.push({ level: 'info', text: '아주 옅은 색이라 봇 얼굴과 배경 번짐이 흐리게 보일 수 있어요.' });
  return out;
}

/* ── 관리자가 고른 스킨 색 8칸 · 둥글기(v3 전과 같은 동작) ──
   서버 기본값(BotSettings::defaults)에서 바꾼 칸만 덮어쓴다. 바꾸지 않은 칸은 강조색에서 만든 v3 자동 값이 그대로 쓰인다. */
export interface SkinColors { brand: string; headerBg: string; headerFg: string; sheetBg: string; botBg: string; botFg: string; meBg: string; meFg: string; radius: number }
/** 서버 기본 스킨의 색 · 둥글기 */
export const SKIN_DEFAULTS: SkinColors = { brand: '#0A78C2', headerBg: '#BCD7E4', headerFg: '#2F4A5A', sheetBg: '#FFFFFF', botBg: '#F1F3F5', botFg: '#16191D', meBg: '#0A78C2', meFg: '#FFFFFF', radius: 12 };
/** 봇 말풍선 배경을 기본값에서 바꾼 스킨만 봇 답을 말풍선으로 — 기본은 말풍선 없는 문서형(v3 전과 같은 규칙) */
export const isBubbled = (botBg: string) => (botBg || '').toUpperCase() !== SKIN_DEFAULTS.botBg;
/** 색 칸 → 덮어쓸 CSS 변수(chatskin.css 가 받는다) */
const SKIN_VARS: [Exclude<keyof SkinColors, 'brand' | 'radius'>, string][] = [
  ['headerBg', '--sk-header-bg'], ['headerFg', '--sk-header-fg'], ['sheetBg', '--sk-sheet-bg'],
  ['botBg', '--sk-bot-bg'], ['botFg', '--sk-bot-fg'], ['meBg', '--me-bg'], ['meFg', '--me-fg'],
];
/** 바꾼 칸인지 — 형식이 틀린 값은 바꾸지 않은 것으로 본다 */
export function changedColors(skin: Partial<SkinColors>): (keyof SkinColors)[] {
  return (Object.keys(SKIN_DEFAULTS) as (keyof SkinColors)[]).filter((k) => {
    const v = skin[k];
    if (k === 'radius') return typeof v === 'number' && v !== SKIN_DEFAULTS.radius;
    return typeof v === 'string' && !!parseHex(v) && v.toUpperCase() !== (SKIN_DEFAULTS[k] as string);
  });
}
/** 채팅창 style 에 넣을 변수 — 강조색 자동 값 위에 관리자가 바꾼 칸을 얹고, 둥글기(말풍선형 봇 답)는 늘 넣는다 */
export function skinVars(skin: Partial<SkinColors> & { brand: string }): Record<string, string> {
  const out = accentVars(skin.brand), changed = new Set(changedColors(skin));
  for (const [k, v] of SKIN_VARS) if (changed.has(k)) out[v] = (skin[k] as string).toUpperCase();
  out['--sk-radius'] = (typeof skin.radius === 'number' ? skin.radius : SKIN_DEFAULTS.radius) + 'px';
  return out;
}
