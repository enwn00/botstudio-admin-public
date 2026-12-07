// 폼 목록 · 본인인증 항목의 저장 · 공개 검사 — 대화 실행 서비스(test/fixtures)와 설계 서비스(tests/Unit/Support)가 읽는 같은 사례 파일. 「T」는 노드 이름
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { formCfgErrors, formPublishErrors } from '@/lib/form';

test('저장 규칙: 폼 목록 · 본인인증 사례 파일과 같은 문장 · 차례', () => {
  const cases = JSON.parse(readFileSync(path.join(import.meta.dirname, 'fixtures', 'form-list-idv-rules.json'), 'utf8')) as Record<'save' | 'publish', { name: string; cfg: Record<string, unknown>; errors: string[] }[]>;
  for (const c of cases.save) assert.deepEqual(formCfgErrors(c.cfg, 'T'), c.errors, c.name);
  for (const c of cases.publish) assert.deepEqual(formPublishErrors(c.cfg, 'T'), c.errors, c.name);
});
