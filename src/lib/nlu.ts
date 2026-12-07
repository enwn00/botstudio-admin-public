// 발화에서 엔터티를 뽑고, 예시 문장과 얼마나 닮았는지로 인텐트를 고른다(낱말 단위).
// 언어 모델을 붙이기 전의 구현이다 — 같은 입력에 늘 같은 결과가 나오고, 어느 예시와 닮아서 골랐는지 보여 줄 수 있다.
// 엔터티 뽑기(「인텐트 고르기」 줄 앞까지)는 관리자 페이지(botstudio-admin/src/lib/nlu.ts)에도 같은 사본이 있다 — 화면에서 뽑은 값을 칠하는 데 쓴다.
// 고칠 때는 두 곳을 같이 고친다(botstudio-docker/scripts/check-shared-code.sh 가 견준다). 인텐트 고르기는 여기에만 있다.
import type { Entity } from './types';

/** 기본 엔터티 — 봇마다 만들지 않아도 쓸 수 있다. id 는 서버(BotNlu::SYSTEM_ENTITIES)와 같다. */
export interface SystemEntity { id: string; name: string; desc: string; example: string; mask?: boolean; re: RegExp; value?: (m: RegExpExecArray) => string }
/**
 * 기간 엔터티(sys.period)의 값 — 기본은 말한 그대로. 대화 실행 서비스는 읽은 표시 글(「12/1(화)~12/7(월)」)로 바꾸고,
 * 읽지 못한 기간(「7일~1일」 · 366일 넘음)은 빈 값으로 돌려 엔터티로 잡지 않는다(setPeriodValue). 관리자 화면은 칠하기만 하므로 그대로 둔다
 */
let periodValue = (text: string): string => text.trim();
export const setPeriodValue = (read: (text: string) => string) => { periodValue = read; };
export const SYSTEM_ENTITIES: SystemEntity[] = [
  // 기간은 날짜보다 먼저 — 「12월 1일~7일」이 날짜 둘로 갈라지지 않게
  { id: 'sys.period', name: '기간', desc: '어제 · 지난주 · 최근 7일 · 11월 · 12월 1일~7일 같은 조회 기간', example: '지난주, 최근 7일, 12월 1일~7일', re: /(?:(?:\d{1,2}월 ?)?\d{1,2}일|\d{1,2}\/\d{1,2}) ?(?:~|-|부터) ?(?:(?:\d{1,2}월 ?)?\d{1,2}일|\d{1,2}\/\d{1,2})(?: ?까지)?|(?:최근|지난) ?\d{1,3} ?(?:일|주|개월|달)|(?:이번|지난|지지난) ?주(?! ?[월화수목금토일]요일)|(?:이번|지난) ?달(?! ?\d)|(?<!\d)\d{1,2}월(?! ?\d)|올해|작년|지난해|(?:오늘|어제|그저께|그제)(?! ?[월화수목금토일]요일)/g, value: (m) => periodValue(m[0]) },
  { id: 'sys.date', name: '날짜', desc: '오늘 · 내일 · 요일 · 월일 같은 날짜 표현', example: '내일, 다음 주 금요일, 11월 20일', re: /(오늘|내일|모레|어제|이번 ?주|다음 ?주)?\s?(월|화|수|목|금|토|일)요일|오늘|내일|모레|글피|어제|\d{1,2}월 ?\d{1,2}일|(이번|다음) ?달 ?\d{1,2}일|\d{1,2}\/\d{1,2}/g },
  // 시각만 잡는다 — 「2시간」 · 「한 시간」은 걸리는 시간이라 「시」 뒤가 「간」이면 뺀다. 한글로 쓴 시(「열한시」 · 「두 시 반」)는 앞이 한글이면 뺀다(「가능한 시…」).
  { id: 'sys.time', name: '시간', desc: '시각과 시간대', example: '오후 2시, 14:00, 10시 반', re: /(오전|오후|아침|저녁|밤|새벽|낮)\s?(\d{1,2}시|(열두|열한|열|아홉|여덟|일곱|여섯|다섯|네|세|두|한) ?시)(?![간각])( ?\d{1,2}분| ?반)?|\d{1,2}시(?![간각])( ?\d{1,2}분| ?반)?|(?<![가-힣])(열두|열한|열|아홉|여덟|일곱|여섯|다섯|네|세|두|한) ?시(?![간각기점설])( ?\d{1,2}분| ?반)?|\d{1,2}:\d{2}|(?<![가-힣])(정오|자정)/g },
  // 값은 숫자만이지만 자리는 단위까지 차지한다 — 숫자만 지우면 「2시간」의 「시간」이 낱말로 남아, 인텐트를 고를 때 「예약한 시간을 바꾸고 싶어요」 같은 예시와 맞아 버린다.
  { id: 'sys.number', name: '숫자', desc: '수량 · 인원 같은 숫자', example: '3명, 20개, 2시간', re: /(\d+)\s?(명|개|시간|일|건|인|번)/g, value: (m) => m[1] },
  { id: 'sys.phone', name: '휴대폰 번호', desc: '010으로 시작하는 번호 — 변수에 넣을 때 가운데를 가립니다', example: '010-1234-5678', mask: true, re: /(?<!\d)01[016789][- ]?\d{3,4}[- ]?\d{4}(?!\d)/g },
  { id: 'sys.bizno', name: '사업자등록번호', desc: '숫자 10자리 — 변수에 넣을 때 가립니다', example: '123-45-67890', mask: true, re: /(?<!\d)\d{3}-?\d{2}-?\d{5}(?!\d)/g },
  { id: 'sys.email', name: '이메일', desc: '이메일 주소 — 변수에 넣을 때 가립니다', example: 'name@example.com', mask: true, re: /[\w.+-]+@[\w-]+\.[\w.]+/g },
];

export const entityName = (entities: Entity[], id: string) => entities.find((e) => e.id === id)?.name || SYSTEM_ENTITIES.find((e) => e.id === id)?.name || id;
export const isMasked = (id: string) => !!SYSTEM_ENTITIES.find((e) => e.id === id)?.mask;
/** 개인정보는 끝 네 자리만 남기고 가린다 */
export const maskValue = (value: string) => value.replace(/[\w](?=(?:[^\w]*[\w]){4})/g, '*');

/** 문장에서 찾은 엔터티 하나 — s·e 는 글자 위치, value 는 대표값(동의어로 말해도 대표값으로 맞춘다) */
export interface Found { s: number; e: number; entity: string; value: string; text: string }

function safeRegExp(pattern: string): RegExp | null {
  try { return new RegExp(pattern, 'g'); } catch { return null; }
}

/**
 * 문장에서 엔터티를 찾는다. 봇이 만든 엔터티가 기본 엔터티보다 먼저이고, 봇 엔터티끼리는 엔터티 순서와 상관없이 긴 낱말이 먼저이며, 겹치면 먼저 잡은 것이 이긴다.
 * (「11월」을 동의어로 가진 기간 엔터티가 앞에 있어도 다른 엔터티의 「11월분」이 이긴다)
 * 목록 엔터티는 띄어쓰기를 무시하고 견준다 — 「낮은 가격순」으로 등록해도 「낮은 가격 순」 · 「낮은가격순」을 잡는다(잡은 자리는 원문의 띄어쓰기 그대로).
 */
export function extractEntities(text: string, entities: Entity[]): Found[] {
  const t = String(text || ''), found: Found[] = [];
  // 띄어쓰기를 뺀 글과, 그 글자마다 원문에서의 자리
  const at: number[] = [];
  let flat = '';
  for (let i = 0; i < t.length; i++) if (!/\s/.test(t[i])) { at.push(i); flat += t[i]; }
  const take = (s: number, e: number, entity: string, value: string) => {
    // 기간과 날짜는 같은 자리(「어제」)를 함께 잡을 수 있다 — 슬롯이 받는 엔터티에 따라 날짜로도 기간으로도 쓴다
    const both = (f: Found) => f.s === s && f.e === e && ((f.entity === 'sys.period' && entity === 'sys.date') || (f.entity === 'sys.date' && entity === 'sys.period'));
    if (e <= s || !value || found.some((f) => s < f.e && e > f.s && !both(f))) return;
    found.push({ s, e, entity, value, text: t.slice(s, e) });
  };
  const scan = (re: RegExp, entity: string, value?: (m: RegExpExecArray) => string) => {
    let m: RegExpExecArray | null;
    while ((m = re.exec(t))) { if (!m[0]) { re.lastIndex++; continue; } take(m.index, m.index + m[0].length, entity, value ? value(m) : m[0].trim()); }
  };
  // 기본 날짜 · 기간이 잡는 자리(값을 읽지 못해도 자리는 날짜 말이다)
  let spans: [number, number][] | null = null;
  const dateSpans = () => spans ??= SYSTEM_ENTITIES.filter((x) => x.id === 'sys.date' || x.id === 'sys.period')
    .flatMap((x) => [...t.matchAll(new RegExp(x.re.source, 'g'))].filter((m) => m[0]).map((m): [number, number] => [m.index, m.index + m[0].length]));
  // 봇 엔터티의 후보를 모두 모아 긴 것부터 — 같은 길이면 엔터티 순서, 그다음 앞자리
  const cands: { s: number; e: number; len: number; k: number; entity: string; value: string }[] = [];
  entities.forEach((en, k) => {
    if (en.type === 'regex') {
      const re = safeRegExp(en.pattern);
      let m: RegExpExecArray | null;
      while (re && (m = re.exec(t))) {
        if (!m[0]) { re.lastIndex++; continue; }
        const s = m.index, e = s + m[0].length;
        // 숫자만 잡는 정규식(「휴대폰 뒤 4자리」 같은)이 연도 · 날짜 자리를 잡지 않게 한다 — 슬롯 · 가림 · 실행 기록이 같은 결과(고칠목록 E-6b)
        if (/^\d+$/.test(m[0].trim()) && (yearAt(t, s, e) || dateSpans().some(([a, b]) => s < b && e > a))) continue;
        cands.push({ s, e, len: m[0].length, k, entity: en.id, value: m[0].trim() });
      }
      return;
    }
    const words = en.values.flatMap((v) => [v.value, ...v.synonyms].map((w) => ({ w: w.replace(/\s+/g, ''), value: v.value }))).filter((x) => x.w);
    words.forEach(({ w, value }) => { let i = -1; while ((i = flat.indexOf(w, i + 1)) >= 0) cands.push({ s: at[i], e: at[i + w.length - 1] + 1, len: w.length, k, entity: en.id, value }); });
  });
  cands.sort((a, b) => b.len - a.len || a.k - b.k || a.s - b.s).forEach((c) => take(c.s, c.e, c.entity, c.value));
  SYSTEM_ENTITIES.forEach((en) => scan(new RegExp(en.re.source, 'g'), en.id, en.value));
  return found.sort((a, b) => a.s - b.s);
}

/** text[s..e] 가 연도 자리인가 — 19xx · 20xx 바로 뒤에 「년」이 오거나 「-12-01 · .12.1 · /12」처럼 월(일)이 이어진다 */
export function yearAt(text: string, s: number, e: number): boolean {
  if (!/^(19|20)\d{2}$/.test(text.slice(s, e))) return false;
  const after = text.slice(e);
  return /^\s?년/.test(after) || /^[-./](0?[1-9]|1[0-2])(?![0-9])/.test(after);
}

/* ── 거절 · 범위 밖 인텐트(엔진 E-2) — 켜면 확인 질문 없이 간편 답변(거절 답)을 바로 준다 ── */
/** 서버(BotNlu)와 같은 검사 — 거절로 표시한 인텐트는 간편 답변이 있어야 한다. 문제가 없으면 '' */
export const refuseError = (name: string, answer: string, refuse: boolean): string =>
  refuse && !answer.trim() ? `「${name}」: 거절로 표시한 인텐트에는 간편 답변(거절할 때 할 말)을 넣어 주세요.` : '';
/** 저장할 모양 — 켤 때만 refuse: true, 끄면 칸을 뺀다(서버도 true 만 남긴다) */
export function withRefuse<T extends { refuse?: boolean }>(it: T, on: boolean): T {
  if (on) it.refuse = true; else delete it.refuse;
  return it;
}
