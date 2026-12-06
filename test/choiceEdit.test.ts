// 버튼 선택 보기의 자유 발화 설정 — 요약 · 동의어 막기 · 겹침 · 엔터티 값 · 대답 표시 · 빈 칸 정리.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { answerTakenBy, entityTakenBy, linkableEntities, optionSummary, synAddError, synClashes, tidyOption, type ChoiceOption } from '@/lib/choiceEdit';
import type { Entity } from '@/lib/types';

const color: Entity = { id: 'e1', name: '색상', desc: '', type: 'list', values: [{ value: '빨강', synonyms: ['레드'] }, { value: '파랑', synonyms: [] }], pattern: '' };
const re: Entity = { id: 'e2', name: '주문번호', desc: '', type: 'regex', values: [], pattern: '\\d+' };

test('접힌 줄 요약은 동의어 수 · @엔터티=값 · 대답 표시', () => {
    assert.equal(optionSummary({ label: '빨강', syn: ['a', 'b', 'c'], entity: { id: 'e1', value: '빨강' } }, [color]), '동의어 3 · @색상=빨강');
    assert.equal(optionSummary({ label: '신청', answer: 'yes', desc: '바로 신청' }, []), '설명 · 「네」로 받기');
    assert.equal(optionSummary({ label: '그냥' }, []), '');
  });
test('동의어는 10개 · 30자, 같은 보기 안 중복(띄어쓰기 · 대소문자 무시)을 막는다', () => {
    const o: ChoiceOption = { label: '신용 카드', syn: ['Card'] };
    assert.equal(synAddError(o, ' '), '');
    assert.equal(synAddError(o, '신용카드'), '이미 있는 말입니다');
    assert.equal(synAddError(o, 'card'), '이미 있는 말입니다');
    assert.match(synAddError(o, 'ㄱ'.repeat(31)) ?? '', new RegExp('30자'));
    assert.match(synAddError({ label: 'x', syn: Array.from({ length: 10 }, (_, k) => 's' + k) }, '새말') ?? '', new RegExp('10개'));
    assert.equal(synAddError(o, '카드'), null);
  });
test('다른 보기 이름 · 동의어와 겹치는 동의어를 찾는다', () => {
    const opts: ChoiceOption[] = [{ label: '신용카드', syn: ['카드', '체크 카드'] }, { label: '체크카드', syn: ['카드'] }];
    assert.deepEqual([...synClashes(opts, 0)], ['카드', '체크 카드']);
    assert.deepEqual([...synClashes(opts, 1)], ['카드']);
  });
test('엔터티 값 · 대답 표시는 다른 보기가 쓰면 그 보기 이름', () => {
    const opts: ChoiceOption[] = [{ label: '빨강', entity: { id: 'e1', value: '빨강' }, answer: 'yes' }, { label: '기타' }];
    assert.equal(entityTakenBy(opts, 1, 'e1', '빨강'), '빨강');
    assert.equal(entityTakenBy(opts, 0, 'e1', '빨강'), null);
    assert.equal(answerTakenBy(opts, 1, 'yes'), '빨강');
    assert.equal(answerTakenBy(opts, 1, 'no'), null);
  });
test('목록 엔터티만 이을 수 있고, 빈 칸은 저장 모양에서 뺀다', () => {
    assert.deepEqual(linkableEntities([color, re]).map((e) => e.id), ['e1']);
    const o: ChoiceOption = { label: 'a', syn: [], entity: { id: '', value: '' }, desc: ' ', answer: undefined };
    tidyOption(o);
    assert.deepEqual(o, { label: 'a' });
  });

test('겹침 비교는 rules.ts choiceCfgErrors 와 같은 식(문장부호 무시)', async () => {
  const { choiceCfgErrors } = await import('@/lib/rules');
  const options: ChoiceOption[] = [{ label: '빨강' }, { label: '파랑', syn: ['빨강!'] }];
  assert.deepEqual([...synClashes(options, 1)], ['빨강!']);
  assert.ok(choiceCfgErrors({ options }, '「색」').some((t) => t.includes('같은 말')));
  assert.equal(synAddError({ label: '빨강', syn: [] }, '빨 강?'), '이미 있는 말입니다');
});
