import type { ApiTool } from './types';
// 챗봇 페이지에 보이는 설정(스킨 · 인트로).
// 모양과 기본값, 저장할 때의 검사는 서버(botstudio-api 의 App\Support\BotSettings)가 정한다.
// 여기에는 관리자 화면에서 고칠 때 필요한 것만 둔다: 타입, 색 묶음(프리셋), 대비 계산.

/** 올린 로고 — url 은 관리자 화면에서 그림을 받는 주소(?v=해시) */
export interface BotLogo { hash: string; type: string; width: number; height: number; bytes: number; url: string }
export interface Skin {
  preset: string;
  brand: string; headerBg: string; headerFg: string; sheetBg: string;
  botBg: string; botFg: string; meBg: string; meFg: string;
  radius: number;
  fontSize: 'sm' | 'md' | 'lg';
  avatar: string;
  title: string;
  showTime: boolean;
  placeholder: string;
  /** 머리글 로고 — 서버가 올리기 · 지우기로만 바꾼다(스킨 저장에 실어 보내도 서버 값이 남는다). 없으면 봇 얼굴 + 이름 */
  logo?: BotLogo;
  /** 대화 이어 보기 범위(CH-1) — 없으면 「탭마다 새 대화」. 스킨은 통째로 저장되므로 함께 보내야 남는다 */
  resume?: SkinResume;
}
/** tab: 탭마다 새 대화(지금 동작) · browser: 이 브라우저에서 마지막 입력 뒤 hours 시간 안이면 같은 대화를 보여 준다 */
export interface SkinResume { scope: 'tab' | 'browser'; hours: number }
export interface IntroMenu { icon: string; label: string; say: string }
/** 첫 화면 안내 카드(챗봇 페이지의 「처음이라면 이렇게 해 보세요」) — 없으면 챗봇 페이지가 기본 문구를 보이고, 비운 줄은 숨긴다 */
export interface IntroGuide { use: boolean; title: string; flow: string; ask: string; resume: string }
export interface Intro { use: boolean; greeting: string; highlight: string; sub: string; menus: IntroMenu[]; guide?: IntroGuide }
/** 스킨 · 인트로와 관리자가 등록한 API 도구(API 도구 화면에서 따로 저장) */
/** handoff.message — 상담사 연결 노드에 문구가 없을 때 쓰는 봇의 문구(엔진 E-7). 비면 일반 문구 */
export interface BotSettings { skin: Skin; intro: Intro; tools?: ApiTool[]; handoff?: { message: string } }

/* ── 대화 이어 보기(CH-1) — 서버 BotSettings::resumeErrors 와 같은 범위 · 문장 ── */
export const RESUME_HOURS = { min: 1, max: 24, def: 2 } as const;
export const resumeOf = (skin: Pick<Skin, 'resume'>): SkinResume => ({ scope: skin.resume?.scope === 'browser' ? 'browser' : 'tab', hours: skin.resume?.hours ?? RESUME_HOURS.def });
/** 시간 칸 검사 — 「이 브라우저에서 이어 보기」일 때만 본다 */
export const resumeHoursError = (r: SkinResume): string =>
  r.scope === 'browser' && !(Number.isInteger(r.hours) && r.hours >= RESUME_HOURS.min && r.hours <= RESUME_HOURS.max) ? `이어 보기 시간은 ${RESUME_HOURS.min}~${RESUME_HOURS.max} 사이의 정수로 넣어 주세요.` : '';
/** 도움말에 넣을 시간 — 범위 안 정수일 때만 숫자, 아니면 숫자 없이(틀린 값을 「25시간 안이면」처럼 보이지 않게) */
export const resumeHoursText = (r: SkinResume): string => (resumeHoursError({ ...r, scope: 'browser' }) ? '정한 시간' : `${r.hours}시간`);

/* ── 상담사 연결 문구(엔진 E-7) — 서버 BotSettings · 엔진 handoffText 와 같은 규칙 ── */
export const HANDOFF_MAX = 300;
/** 봇 문구도 비었을 때 엔진이 쓰는 일반 문구(runtime engine.ts HANDOFF_DEFAULT) */
export const HANDOFF_DEFAULT = '상담사에게 연결할게요. 잠시만 기다려 주세요.';
/** 고객에게 나갈 문구 — 노드 문구 → 봇 문구 → 일반 문구 차례 */
export const handoffText = (nodeMessage: string | undefined, botMessage: string | undefined): string => (nodeMessage ?? '').trim() || (botMessage ?? '').trim() || HANDOFF_DEFAULT;
/** 칸 검사 — 서버 문장과 같게 */
export const handoffError = (v: string): string => (v.trim().length > HANDOFF_MAX ? `상담사 연결 문구는 ${HANDOFF_MAX}자까지 넣을 수 있습니다.` : '');

export type ColorKey = 'brand' | 'headerBg' | 'headerFg' | 'sheetBg' | 'botBg' | 'botFg' | 'meBg' | 'meFg';

/** 색 칸 — [키, 이름, 어디에 쓰이는지] */
export const COLOR_FIELDS: [ColorKey, string, string][] = [
  ['brand', '대표색', '강조 글자 · 아이콘 · 입력창 테두리'],
  ['headerBg', '위쪽 띠 배경', '채팅창 맨 위'],
  ['headerFg', '위쪽 띠 글자', '채팅창 제목'],
  ['sheetBg', '대화 배경', '말이 쌓이는 바탕'],
  ['botBg', '봇 말풍선 배경', ''],
  ['botFg', '봇 말풍선 글자', ''],
  ['meBg', '고객 말풍선 배경', ''],
  ['meFg', '고객 말풍선 글자', ''],
];

type Colors = Pick<Skin, ColorKey>;
const BASE = { sheetBg: '#FFFFFF', botBg: '#F1F3F5', botFg: '#16191D', meFg: '#FFFFFF' };

/** 색 묶음. 고르면 색 여덟 개가 한 번에 바뀌고, 그 뒤에 하나씩 고칠 수 있다. `sky` 는 서버 기본값과 같다. */
export const PRESETS: { id: string; name: string; colors: Colors }[] = [
  { id: 'sky', name: '하늘', colors: { ...BASE, brand: '#0A78C2', headerBg: '#BCD7E4', headerFg: '#2F4A5A', meBg: '#0A78C2' } },
  { id: 'cobalt', name: '코발트', colors: { ...BASE, brand: '#2B5FD9', headerBg: '#CBD8F6', headerFg: '#22365F', meBg: '#2B5FD9' } },
  { id: 'forest', name: '숲', colors: { ...BASE, brand: '#18794F', headerBg: '#C6E3D5', headerFg: '#1F4A3A', meBg: '#18794F' } },
  { id: 'coral', name: '산호', colors: { ...BASE, brand: '#C2452B', headerBg: '#F5D3C9', headerFg: '#5F2A1E', meBg: '#C2452B' } },
  { id: 'charcoal', name: '먹색', colors: { ...BASE, brand: '#2F3542', headerBg: '#D6D9DF', headerFg: '#2A2F3A', meBg: '#2F3542' } },
];

/** 빠른 메뉴 아이콘 — 서버의 MENU_ICONS 와 같은 이름 */
export const MENU_ICONS: [string, string][] = [['calendar', '달력'], ['info', '안내'], ['receipt', '영수증'], ['price', '요금'], ['headset', '상담사'], ['clock', '시계'], ['user', '회원'], ['help', '물음표']];
export const MAX_MENUS = 8;
/** 안내 카드 기본 문구 — 챗봇 페이지(botstudio-chat lib/firstrun.ts GUIDE_DEFAULTS)와 같다 */
export const GUIDE_DEFAULTS: IntroGuide = {
  use: true,
  title: '처음이라면 이렇게 해 보세요',
  flow: '단계별로 물어보며 신청까지 도와드려요.',
  ask: '등록된 안내 문서에서 찾아 근거와 함께 답해요.',
  resume: '입력 중에 궁금한 걸 물어보면, 답한 뒤 하던 입력으로 돌아와요.',
};
/** 안내 카드 글자 수 상한(계약: 제목 30 · 줄마다 60) */
export const GUIDE_MAX = { title: 30, line: 60 } as const;
/** 안내 카드 세 줄 — [키, 굵은 머리(고정), 설명] */
export const GUIDE_LINES: ['flow' | 'ask' | 'resume', string, string][] = [
  ['flow', '메뉴로 시작하기', '빠른 메뉴 중 시나리오를 여는 메뉴가 버튼으로 붙습니다'],
  ['ask', '그냥 물어보기', '물음표로 끝나는 빠른 메뉴가 버튼으로 붙습니다'],
  ['resume', '입력하다가 딴 질문하기', ''],
];
export const FONT_SIZES: [Skin['fontSize'], string, number][] = [['sm', '작게', 14], ['md', '보통', 15], ['lg', '크게', 16.5]];

/** 사람에게 넘기는 메뉴 · 물음표로 끝나는 질문 메뉴 — 챗봇 페이지(firstrun.ts pickTryItems)와 같은 규칙 */
const isHandoff = (m: IntroMenu) => /상담사|상담원/.test(m.say + m.label);
const isQuestion = (m: IntroMenu) => /[?？]\s*$/.test(m.say);
/** 안내 카드 줄에 붙는 메뉴 — 시나리오를 여는 메뉴, 문서 답을 받는 질문 메뉴 */
export function pickTryItems(menus: IntroMenu[]): { flow?: IntroMenu; question?: IntroMenu } {
  const usable = menus.filter((m) => m.say.trim() && !isHandoff(m));
  return { flow: usable.find((m) => !isQuestion(m)), question: usable.find(isQuestion) };
}
/**
 * 안내 카드에 보일 문구 — 숨기면 null. 챗봇 페이지(firstrun.ts guideLines)와 같은 규칙:
 * guide 가 없거나 셋째 줄이 기본 문구면 앞에 시나리오 메뉴 이름을 붙이고, 있으면 적은 그대로 · 비운 줄은 숨김, 끄거나 세 줄이 비면 카드를 숨긴다
 */
export function guideLines(guide: Partial<IntroGuide> | null | undefined, flowLabel?: string): Omit<IntroGuide, 'use'> | null {
  if (!guide || typeof guide !== 'object') {
    const d = GUIDE_DEFAULTS;
    return { title: d.title, flow: d.flow, ask: d.ask, resume: flowLabel ? `「${flowLabel}」 ${d.resume}` : d.resume };
  }
  if (guide.use === false) return null;
  const s = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const out = { title: s(guide.title), flow: s(guide.flow), ask: s(guide.ask), resume: s(guide.resume) };
  // 서버는 guide 를 늘 채워 보낸다 — 셋째 줄이 기본 문구 그대로면 지금처럼 시나리오 메뉴 이름을 앞에 붙인다
  if (flowLabel && out.resume === GUIDE_DEFAULTS.resume) out.resume = `「${flowLabel}」 ${out.resume}`;
  return out.flow || out.ask || out.resume ? out : null;
}

export const isHex = (v: string) => /^#[0-9a-fA-F]{6}$/.test(v);

function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const lin = (c: number) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
}

/** 두 색의 대비(1~21). 색 모양이 틀리면 0. */
export function contrast(a: string, b: string): number {
  if (!isHex(a) || !isHex(b)) return 0;
  const la = luminance(a), lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** 고객 화면에서 글자가 잘 안 보일 조합. 본문 글자는 4.5:1, 굵고 큰 강조 글자는 3:1 을 기준으로 본다. */
/** 봇 말풍선 배경의 기본값 — 이 값 그대로면 챗봇은 봇 답을 말풍선 없이(문서형) 그린다(botstudio-chat ChatApp 과 같은 규칙) */
export const BOT_BG_DEFAULT = '#F1F3F5';
export const isDocStyle = (skin: Pick<Skin, 'botBg'>) => (skin.botBg || '').toUpperCase() === BOT_BG_DEFAULT;

export function contrastWarnings(skin: Skin): string[] {
  const pairs: [string, ColorKey, ColorKey, number][] = [
    // 문서형이면 봇 글자는 말풍선이 아니라 대화 배경 위에 놓인다
    isDocStyle(skin) ? ['봇 답 글자', 'botFg', 'sheetBg', 4.5] : ['봇 말풍선', 'botFg', 'botBg', 4.5],
    ['고객 말풍선', 'meFg', 'meBg', 4.5],
    ['위쪽 띠', 'headerFg', 'headerBg', 4.5],
    ['대표색 강조 글자', 'brand', 'sheetBg', 3],
  ];
  return pairs
    .map(([name, fg, bg, min]) => ({ name, min, ratio: contrast(skin[fg], skin[bg]) }))
    .filter((p) => p.ratio > 0 && p.ratio < p.min)
    .map((p) => `${p.name}: 글자와 배경의 대비가 ${p.ratio.toFixed(1)}:1 입니다. ${p.min}:1 이상이어야 읽기 편합니다.`);
}


/** 로고 파일 한도 — 서버(BotLogoController)와 같은 값. 크기(16~1024px)는 서버가 본다 */
export const LOGO_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
export const LOGO_MAX_BYTES = 256 * 1024;
/** 올리기 전에 화면에서 거르는 것 — 형식(SVG 포함 다른 형식 거절)과 용량 */
export function logoFileError(file: { type: string; size: number }): string {
  if (!LOGO_TYPES.includes(file.type)) return 'png · jpg · webp 그림만 올릴 수 있습니다.';
  if (file.size > LOGO_MAX_BYTES) return `256KB 이하만 올릴 수 있습니다(지금 ${Math.ceil(file.size / 1024)}KB).`;
  return '';
}
