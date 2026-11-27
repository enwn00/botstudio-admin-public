// 발화에서 엔터티를 뽑고, 예시 문장과 얼마나 닮았는지로 인텐트를 고른다(낱말 단위).
// 언어 모델을 붙이기 전의 구현이다 — 같은 입력에 늘 같은 결과가 나오고, 어느 예시와 닮아서 골랐는지 보여 줄 수 있다.
// 엔터티 뽑기(「인텐트 고르기」 줄 앞까지)는 관리자 페이지(botstudio-admin/src/lib/nlu.ts)에도 같은 사본이 있다 — 화면에서 뽑은 값을 칠하는 데 쓴다.
// 고칠 때는 두 곳을 같이 고친다(botstudio-docker/scripts/check-shared-code.sh 가 견준다). 인텐트 고르기는 여기에만 있다.
import type { Entity } from './types';

/** 기본 엔터티 — 봇마다 만들지 않아도 쓸 수 있다. id 는 서버(BotNlu::SYSTEM_ENTITIES)와 같다. */
export interface SystemEntity { id: string; name: string; desc: string; example: string; mask?: boolean; re: RegExp }
export const SYSTEM_ENTITIES: SystemEntity[] = [
  { id: 'sys.date', name: '날짜', desc: '오늘 · 내일 · 요일 · 월일 같은 날짜 표현', example: '내일, 다음 주 금요일, 11월 20일', re: /(오늘|내일|모레|어제|이번 ?주|다음 ?주)?\s?(월|화|수|목|금|토|일)요일|오늘|내일|모레|\d{1,2}월 ?\d{1,2}일|\d{1,2}\/\d{1,2}/g },
  { id: 'sys.time', name: '시간', desc: '시각과 시간대', example: '오후 2시, 14:00, 10시 반', re: /(오전|오후|저녁|아침)\s?\d{1,2}시( ?\d{1,2}분| ?반)?|\d{1,2}시( ?\d{1,2}분| ?반)?|\d{1,2}:\d{2}/g },
  { id: 'sys.number', name: '숫자', desc: '수량 · 인원 같은 숫자', example: '3명, 20개, 2시간', re: /\d+(?=\s?(명|개|시간|일|건|인|번))/g },
  { id: 'sys.phone', name: '휴대폰 번호', desc: '010으로 시작하는 번호 — 변수에 넣을 때 가운데를 가립니다', example: '010-1234-5678', mask: true, re: /01[016789][- ]?\d{3,4}[- ]?\d{4}/g },
  { id: 'sys.bizno', name: '사업자등록번호', desc: '숫자 10자리 — 변수에 넣을 때 가립니다', example: '123-45-67890', mask: true, re: /\d{3}-?\d{2}-?\d{5}/g },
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

/** 문장에서 엔터티를 찾는다. 봇이 만든 엔터티가 기본 엔터티보다 먼저이고, 긴 낱말이 먼저이며, 겹치면 먼저 잡은 것이 이긴다. */
export function extractEntities(text: string, entities: Entity[]): Found[] {
  const t = String(text || ''), found: Found[] = [];
  const take = (s: number, e: number, entity: string, value: string) => {
    if (e <= s || found.some((f) => s < f.e && e > f.s)) return;
    found.push({ s, e, entity, value, text: t.slice(s, e) });
  };
  const scan = (re: RegExp, entity: string) => {
    let m: RegExpExecArray | null;
    while ((m = re.exec(t))) { if (!m[0]) { re.lastIndex++; continue; } take(m.index, m.index + m[0].length, entity, m[0].trim()); }
  };
  entities.forEach((en) => {
    if (en.type === 'regex') { const re = safeRegExp(en.pattern); if (re) scan(re, en.id); return; }
    const words = en.values.flatMap((v) => [v.value, ...v.synonyms].map((w) => ({ w, value: v.value }))).filter((x) => x.w).sort((a, b) => b.w.length - a.w.length);
    words.forEach(({ w, value }) => { let i = -1; while ((i = t.indexOf(w, i + 1)) >= 0) take(i, i + w.length, en.id, value); });
  });
  SYSTEM_ENTITIES.forEach((en) => scan(new RegExp(en.re.source, 'g'), en.id));
  return found.sort((a, b) => a.s - b.s);
}
