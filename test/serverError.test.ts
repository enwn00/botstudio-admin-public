// 서버 원문 오류 감추기(QA 2026-12-07 B4) — 개발 설정의 예외 원문(SQLSTATE · 세션 id)이 화면에 나오지 않게.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SERVER_TROUBLE, plainServerError } from '@/lib/api';

test('서버 원문(SQLSTATE · 예외)은 일반 문장으로, 보통 문장은 그대로', () => {
  assert.equal(plainServerError('SQLSTATE[HY000] [2002] Connection refused (Host: mysql) select * from sessions where id = x'), SERVER_TROUBLE);
  assert.equal(plainServerError('아무 문장', true), SERVER_TROUBLE);
  assert.equal(plainServerError('이메일 또는 비밀번호가 맞지 않습니다.'), '이메일 또는 비밀번호가 맞지 않습니다.');
});
