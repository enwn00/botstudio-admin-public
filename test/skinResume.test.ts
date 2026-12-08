// 대화 이어 보기 설정(CH-1 · ADM-SKN-11) — 값이 없으면 탭마다 새 대화, 시간은 1~24 정수(서버 BotSettings::resumeErrors 와 같은 문장).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { RESUME_HOURS, resumeHoursError, resumeHoursText, resumeOf } from '@/lib/settings';

test('값이 없으면 탭마다 새 대화 · 기본 2시간', () => {
  assert.deepEqual(resumeOf({}), { scope: 'tab', hours: 2 });
  assert.deepEqual(resumeOf({ resume: { scope: 'browser', hours: 5 } }), { scope: 'browser', hours: 5 });
  assert.deepEqual(RESUME_HOURS, { min: 1, max: 24, def: 2 });
});

test('시간 검사 — 이 브라우저에서 이어 보기일 때만, 1~24 정수', () => {
  const err = '이어 보기 시간은 1~24 사이의 정수로 넣어 주세요.';
  for (const h of [1, 2, 24]) assert.equal(resumeHoursError({ scope: 'browser', hours: h }), '', String(h));
  for (const h of [0, 25, 1.5, NaN]) assert.equal(resumeHoursError({ scope: 'browser', hours: h }), err, String(h));
  assert.equal(resumeHoursError({ scope: 'tab', hours: NaN }), '', '탭마다 새 대화면 시간을 보지 않는다');
});

test('스킨 화면 — 라디오 두 개 · 시간 칸 · 공용 기기 도움말, 오류가 있으면 저장 막힘', () => {
  const src = readFileSync(new URL('../src/components/SkinPage.tsx', import.meta.url), 'utf8');
  assert.equal(src.match(/name="resume-scope"/g)?.length, 2);
  assert.match(src, /aria-label="이어 보기 시간"/);
  assert.match(src, /같은 컴퓨터를 여러 사람이 쓰는 곳\(매장 기기 등\)에는 권하지 않습니다/);
  assert.match(src, /다시 인증해야 보입니다/);
  assert.match(src, /canSave = [^;]*!resumeError/);
});

test('도움말의 시간 — 범위 밖 · 소수 · 빈 값이면 숫자를 넣지 않는다(QA 흠 4)', () => {
  for (const h of [1, 2, 24]) assert.equal(resumeHoursText({ scope: 'browser', hours: h }), `${h}시간`);
  for (const h of [25, 0, 1.5, NaN]) assert.equal(resumeHoursText({ scope: 'browser', hours: h }), '정한 시간', String(h));
  const src = readFileSync(new URL('../src/components/SkinPage.tsx', import.meta.url), 'utf8');
  assert.match(src, /마지막 입력에서 \{resumeHoursText\(resume\)\} 안이면/);
});
