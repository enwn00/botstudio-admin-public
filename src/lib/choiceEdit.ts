// 버튼 선택 보기의 「자유 발화」 설정 — 동의어 · 엔터티 값 · 설명 · 대답 표시(명세 자유발화_분기 2-1 · 9-2).
// 검사 문장(겹침 · 지운 엔터티 …)은 공유 사본 rules.ts 가 낸다. 여기는 화면이 막을 것(글자 수 · 개수 · 같은 칸 중복)과 요약만 맡는다.
import { CHOICE_LIMITS } from './rules';
import type { Entity } from './types';

export interface ChoiceOption { label: string; syn?: string[]; entity?: { id: string; value: string }; desc?: string; answer?: 'yes' | 'no' }

export { CHOICE_LIMITS };

/** 겹침 비교용 — 띄어쓰기 · 문장부호 · 대소문자 무시(rules.ts choiceCfgErrors 의 flat 과 같은 식) */
export const normWord = (s: string) => s.replace(/[\s.,!~…·"'「」()?？]+/g, '').toLowerCase();

/** 목록 엔터티만 이을 수 있다(기본 엔터티 · 정규식 엔터티는 뺌) */
export const linkableEntities = (entities: Entity[]) => entities.filter((e) => e.type === 'list' && e.values.length > 0);

/** 접힌 줄 요약 — 「동의어 3 · @색상=빨강 · 설명 · 「네」로 받기」 */
export function optionSummary(o: ChoiceOption, entities: Entity[]): string {
  const parts: string[] = [];
  if (o.syn?.length) parts.push(`동의어 ${o.syn.length}`);
  if (o.entity?.id) parts.push(`@${entities.find((e) => e.id === o.entity!.id)?.name || o.entity.id}=${o.entity.value}`);
  if (o.desc?.trim()) parts.push('설명');
  if (o.answer === 'yes') parts.push('「네」로 받기');
  if (o.answer === 'no') parts.push('「아니요」로 받기');
  return parts.join(' · ');
}

/**
 * 동의어 하나를 더할 수 있는지 — 안 되면 이유 문장. 다른 보기와 겹치는 것은 문장을 rules.ts 와 맞추기 위해
 * 여기서 막지 않고 더한 뒤 검사 목록에 오류로 뜨게 둔다(같은 보기 안 중복 · 개수 · 글자 수만 막음).
 */
export function synAddError(o: ChoiceOption, word: string): string | null {
  const w = word.trim();
  if (!w) return '';
  if (w.length > CHOICE_LIMITS.synText) return `동의어 「${w}」: 1~${CHOICE_LIMITS.synText}자로 적어 주세요`;
  if ((o.syn || []).length >= CHOICE_LIMITS.syn) return `동의어는 ${CHOICE_LIMITS.syn}개까지입니다`;
  if (normWord(w) === normWord(o.label) || (o.syn || []).some((s) => normWord(s) === normWord(w))) return '이미 있는 말입니다';
  return null;
}

/** 다른 보기와 겹치는 말 — 칩을 빨갛게 보이는 데만 쓴다(오류 문장은 rules.ts) */
export function synClashes(options: ChoiceOption[], i: number): Set<string> {
  const others = new Set(options.flatMap((o, j) => (j === i ? [] : [o.label, ...(o.syn || [])])).map(normWord));
  return new Set((options[i].syn || []).filter((s) => others.has(normWord(s))));
}

/** 엔터티 값을 이미 다른 보기가 잇고 있으면 그 보기 이름 */
export function entityTakenBy(options: ChoiceOption[], i: number, id: string, value: string): string | null {
  const j = options.findIndex((o, k) => k !== i && o.entity?.id === id && o.entity.value === value);
  return j < 0 ? null : options[j].label;
}

/** 대답 표시를 이미 다른 보기가 쓰고 있으면 그 보기 이름(노드마다 긍정 · 부정 하나씩) */
export function answerTakenBy(options: ChoiceOption[], i: number, ans: 'yes' | 'no'): string | null {
  const j = options.findIndex((o, k) => k !== i && o.answer === ans);
  return j < 0 ? null : options[j].label;
}

/** 빈 칸은 지워 저장 모양을 옛 설정과 같게 둔다 */
export function tidyOption(o: ChoiceOption) {
  if (o.syn && !o.syn.length) delete o.syn;
  if (o.entity && !o.entity.id) delete o.entity;
  if (o.desc !== undefined && !o.desc.trim()) delete o.desc;
  if (!o.answer) delete o.answer;
}
