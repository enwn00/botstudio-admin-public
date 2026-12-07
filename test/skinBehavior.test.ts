// v3 동작 되돌림 대조(docs/팀/v3_동작되돌림_2026-12-07.md 12~16번) — 스킨 화면 · 미리보기 · 봇 테스트 창이 v3 전(a0e702f)과 같은 것을 보이는지.
// 화면을 그리려면 서버 · 로그인이 있어야 해서, 그리는 코드에 그 칸 · 줄이 있는지 / 없는지로 대조한다.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const skin = readFileSync(new URL('../src/components/SkinPage.tsx', import.meta.url), 'utf8');
const botTest = readFileSync(new URL('../src/components/BotTest.tsx', import.meta.url), 'utf8');
const preview = skin.slice(skin.indexOf('function Preview('));

test('12. 안내 카드 설정(켜고 끄기 · 제목 · 세 줄 · 기본 문구로 되돌리기)', () => {
  assert.match(skin, /aria-label="안내 카드 보이기"/);
  assert.match(skin, /aria-label="안내 카드 제목"/);
  assert.match(skin, /기본 문구로 되돌리기/);
});

test('13. 말풍선 둥글기 슬라이더', () => assert.match(skin, /type="range"[\s\S]{0,200}aria-label="말풍선 둥글기"/));

test('14. 색 8칸이 접히지 않고 보이며 미리보기 · 봇 테스트 창에 적용된다', () => {
  assert.doesNotMatch(skin, /<details/);
  assert.match(skin, /COLOR_FIELDS\.filter\(\(\[key\]\) => key !== 'brand'\)\.map/);
  assert.match(skin, /contrastWarnings\(skin\)/);
  assert.match(preview, /skinVars\(skin\)/);
  assert.match(botTest, /skinVars\(skin\)/);
});

test('15. 바로가기 설명 · 예시 문장 칸은 없고, 로고 올리기는 남는다', () => {
  assert.doesNotMatch(skin, /m(enu)?\.desc|intro\.example|MENU_DESC_MAX|EXAMPLE_MAX|예시 문장</);
  assert.match(skin, /<LogoRow skin=\{skin\} \/>/);
  assert.match(skin, /value=\{skin\.placeholder\}/, '입력창 안내 글은 저장한 글 그대로');
});

test('16. 미리보기 · 봇 테스트 창 — 문서형 / 말풍선 규칙, 답마다 이름, AI 배지 · 새 줄 없음', () => {
  for (const src of [preview, botTest]) {
    assert.match(src, /isBubbled\(skin\.botBg\)/);
    assert.doesNotMatch(src, /className="ai"/);
  }
  assert.doesNotMatch(botTest, /first=|' cont'/);
  assert.match(preview, /className="datechip"/);
  assert.match(preview, /className="tryguide"/);
  assert.match(preview, /상담사 연결<\/span><span className="qbtn">.*처음으로<\/span>/);
  assert.match(preview, /<span>메뉴<\/span>/);
  assert.doesNotMatch(preview, /대화하고 있어요|틀릴 수 있어요|에게 물어보세요|className="foot"/);
});
