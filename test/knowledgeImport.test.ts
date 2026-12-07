// 지식 문서 넣기 — 웹 주소 칸 검사, 출처 한 줄, 잘림 안내
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { IMPORT_LIMITS, sourceLabel, truncatedNote, urlProblem } from '@/lib/knowledgeImport';

test('웹 주소 칸 — http · https 만, 길이 상한, 빈 칸', () => {
  assert.equal(urlProblem(' https://example.com/guide '), '');
  assert.equal(urlProblem('http://example.com'), '');
  assert.equal(urlProblem(''), '가져올 웹 주소를 넣어 주세요.');
  assert.match(urlProblem('ftp://example.com'), /http:\/\/ 또는 https:\/\//);
  assert.match(urlProblem('example.com'), /http:\/\/ 또는 https:\/\//);
  assert.match(urlProblem('https://' + 'a'.repeat(IMPORT_LIMITS.urlChars)), /2000자까지/);
});

test('출처 한 줄 — 웹은 주소와 가져온 때, PDF 는 파일 이름, 직접 쓴 문서는 없음', () => {
  assert.deepEqual(sourceLabel({ source: { kind: 'url', url: 'https://example.com/a', name: null, at: '12/08 10:00' } }), { chip: '웹', text: 'https://example.com/a · 12/08 10:00 가져옴' });
  assert.deepEqual(sourceLabel({ source: { kind: 'pdf', url: null, name: '안내서.pdf', at: '' } }), { chip: 'PDF', text: '안내서.pdf' });
  assert.equal(sourceLabel({ source: null }), null);
  assert.equal(sourceLabel({}), null);
});

test('본문이 상한에 닿으면 잘렸다고 알린다', () => {
  assert.equal(truncatedNote('짧은 본문'), '');
  assert.match(truncatedNote('가'.repeat(IMPORT_LIMITS.bodyChars)), /앞 100,000자만/);
});
